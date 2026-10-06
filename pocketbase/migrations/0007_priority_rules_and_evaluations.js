// SPEC-F1-002 task a263a4a1 — regra versionada em rascunho + avaliações por eixo.
// CL-004 ainda pendente: a regra nasce RASCUNHO e nunca produz prioridade operacional.
// O limite 0.8 abaixo é apenas valor de teste/rascunho da SPEC, não é limiar aprovado.
migrate(
  (app) => {
    const priorityRules = new Collection({
      name: 'priority_rules',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != '' && @request.auth.role = 'diretoria'",
      updateRule: "@request.auth.id != '' && @request.auth.role = 'diretoria'",
      deleteRule: null,
      fields: [
        { name: 'version', type: 'number', required: true, min: 1, onlyInt: true },
        { name: 'essential_axes', type: 'json', required: true, maxSize: 2000 },
        { name: 'min_confidence', type: 'number', required: true, min: 0, max: 1 },
        {
          name: 'state',
          type: 'select',
          required: true,
          values: ['rascunho', 'aprovada', 'inativa'],
          maxSelect: 1,
        },
        { name: 'approved_by', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'approved_at', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_priority_rules_version ON priority_rules (version)'],
    })
    app.save(priorityRules)

    const evaluations = new Collection({
      name: 'priority_evaluations',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule:
        "@request.auth.id != '' && (@request.auth.role = 'comercial_licitacoes' || @request.auth.role = 'engenharia')",
      updateRule:
        "@request.auth.id != '' && (@request.auth.role = 'comercial_licitacoes' || @request.auth.role = 'engenharia')",
      deleteRule: null,
      fields: [
        {
          name: 'opportunity_id',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('opportunities').id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'axis',
          type: 'select',
          required: true,
          values: [
            'technical',
            'financial',
            'operational_logistics',
            'equipment',
            'expected_return',
          ],
          maxSelect: 1,
        },
        {
          name: 'state',
          type: 'select',
          required: true,
          values: ['atende', 'não atende', 'desconhecido', 'validar'],
          maxSelect: 1,
        },
        { name: 'source', type: 'text', max: 500 },
        { name: 'confidence', type: 'number', min: 0, max: 1 },
        { name: 'note', type: 'text', required: true, max: 2000 },
        { name: 'rule_version', type: 'number', min: 1, onlyInt: true },
        { name: 'updated_by', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'evaluated_at', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_priority_evaluation_axis ON priority_evaluations (opportunity_id, axis)',
        'CREATE INDEX idx_priority_evaluation_opportunity ON priority_evaluations (opportunity_id)',
      ],
    })
    app.save(evaluations)

    // CL-004 ainda não ocorreu: versão 1 é rascunho; aprovada_by/at ficam vazios.
    const draft = new Record(priorityRules)
    draft.set('version', 1)
    draft.set(
      'essential_axes',
      JSON.stringify([
        'technical',
        'financial',
        'operational_logistics',
        'equipment',
        'expected_return',
      ]),
    )
    draft.set('min_confidence', 0.8)
    draft.set('state', 'rascunho')
    app.save(draft)

    // Backfill das fichas existentes sem inventar capacidade, retorno ou confiança.
    const opportunities = app.findRecordsByFilter('opportunities', '', 'created', 5000, 0)
    const axes = ['technical', 'financial', 'operational_logistics', 'equipment', 'expected_return']
    for (const opportunity of opportunities) {
      for (const axis of axes) {
        const existing = app.findRecordsByFilter(
          'priority_evaluations',
          `opportunity_id = "${opportunity.id}" && axis = "${axis}"`,
          '',
          1,
          0,
        )
        if (existing.length > 0) continue
        const evaluation = new Record(evaluations)
        evaluation.set('opportunity_id', opportunity.id)
        evaluation.set('axis', axis)
        evaluation.set('state', 'desconhecido')
        evaluation.set('source', `ficha:${opportunity.id}`)
        evaluation.set('confidence', null)
        evaluation.set(
          'note',
          `Ficha consultada (${opportunity.id}); ainda não há evidência revisada para este eixo. Requer validação humana.`,
        )
        evaluation.set('rule_version', 1)
        evaluation.set('evaluated_at', new Date().toISOString().replace('Z', ''))
        app.save(evaluation)
      }
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('priority_evaluations'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('priority_rules'))
    } catch (_) {}
  },
)
