// SPEC-F1-002 task a263a4a1 — inicializa as avaliações após a criação de uma oportunidade.
// Hook estreito (apenas opportunities). Não infere capacidade nem altera owner/status.
onRecordAfterCreateSuccess((e) => {
  const opportunity = e.record
  const axisNames = [
    'technical',
    'financial',
    'operational_logistics',
    'equipment',
    'expected_return',
  ]
  const evaluationCollection = $app.findCollectionByNameOrId('priority_evaluations')
  let ruleVersion = 1
  try {
    const rule = $app.findFirstRecordByData('priority_rules', 'version', 1)
    ruleVersion = rule.getInt('version') || 1
  } catch (_) {}

  for (const axis of axisNames) {
    let found = null
    try {
      found =
        $app.findRecordsByFilter(
          'priority_evaluations',
          `opportunity_id = "${opportunity.id}" && axis = "${axis}"`,
          '',
          1,
          0,
        )[0] || null
    } catch (_) {}
    if (found) continue

    const evaluation = new Record(evaluationCollection)
    evaluation.set('opportunity_id', opportunity.id)
    evaluation.set('axis', axis)
    evaluation.set('state', 'desconhecido')
    evaluation.set('source', `ficha:${opportunity.id}`)
    evaluation.set('confidence_json', null)
    evaluation.set(
      'note',
      'Ainda não há evidência revisada para este eixo; requer validação humana.',
    )
    evaluation.set('rule_version', ruleVersion)
    evaluation.set('evaluated_at', new Date().toISOString().replace('Z', ''))
    $app.save(evaluation)
  }
  return e.next()
}, 'opportunities')
