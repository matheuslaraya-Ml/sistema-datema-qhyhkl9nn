// SPEC-F1-002 task e804fdce — revisão humana da prioridade (CA-1-07/08).
// Redeploy 2026-10-08: garante boot do backend com a migração 0010 pendente.
// Hook de REQUISIÇÃO único em priority_evaluations (lógica toda inline; sem hooks
// aninhados — o JSVM não permite registrar hook dentro de callback): valida papel
// (401/403), justificativa obrigatória (400), estados e confiança (400) ANTES de salvar;
// grava um registro em audit_events por campo alterado (autor, data, valor anterior/novo,
// justificativa — RN-08/CA-1-08) na MESMA transação da atualização: se o save falhar,
// a auditoria reverte junto. CA-1-07: estados aceitos são apenas os quatro canônicos;
// nenhuma transição automática para "Não priorizada". Escrita por papel: migração 0010.
onRecordUpdateRequest((e) => {
  const auth = e.auth
  if (!auth) {
    throw new UnauthorizedError('Autenticação obrigatória.')
  }
  const role = String(auth.get('role') || '')
  if (role !== 'comercial_licitacoes' && role !== 'engenharia') {
    throw new ForbiddenError('Somente Comercial/Licitações e Engenharia podem revisar avaliações.')
  }

  const body = e.requestInfo().body || {}
  const justification = String(body.justification ?? '').trim()
  if (justification.length < 10) {
    throw new BadRequestError('Justificativa é obrigatória (mínimo 10 caracteres).')
  }

  const record = e.record
  const evaluationId = record.id
  const beforeRecord = $app.findRecordById('priority_evaluations', evaluationId)
  const before = {
    state: beforeRecord.get('state'),
    source: beforeRecord.get('source'),
    confidence_json: beforeRecord.get('confidence_json'),
    note: beforeRecord.get('note'),
  }

  const states = ['atende', 'não atende', 'desconhecido', 'validar']
  const state = String(body.state ?? before.state)
  if (!states.includes(state)) {
    throw new BadRequestError('Estado inválido. Use: atende, não atende, desconhecido ou validar.')
  }

  let confidence = before.confidence_json
  if (body.confidence_json !== undefined) {
    const raw = body.confidence_json
    if (raw === null) {
      confidence = null
    } else if (typeof raw === 'boolean') {
      throw new BadRequestError('Confiança deve ser vazia (desconhecida) ou número entre 0 e 1.')
    } else {
      // Números do corpo da requisição chegam como valores wrapped do Go (typeof != 'number');
      // Number() normaliza antes de validar o intervalo 0..1.
      const n = Number(raw)
      if (Number.isFinite(n) && n >= 0 && n <= 1) {
        confidence = n
      } else {
        throw new BadRequestError('Confiança deve ser vazia (desconhecida) ou número entre 0 e 1.')
      }
    }
  }

  const source = String(body.source ?? before.source ?? '').trim()
  if (!source) {
    throw new BadRequestError('Fonte é obrigatória na revisão.')
  }
  const note = String(body.note ?? before.note ?? '').trim()
  if (!note) {
    throw new BadRequestError('Nota é obrigatória na revisão.')
  }

  const after = { state: state, source: source, confidence_json: confidence, note: note }
  const axis = String(beforeRecord.get('axis') || '')
  const actorId = auth.id
  const changedFields = []
  for (const field of ['state', 'source', 'confidence_json', 'note']) {
    if (String(before[field] ?? '') !== String(after[field] ?? '')) {
      changedFields.push(field)
    }
  }

  if (changedFields.length > 0) {
    const auditCollection = $app.findCollectionByNameOrId('audit_events')
    for (const field of changedFields) {
      const entry = new Record(auditCollection)
      entry.set('entity', 'priority_evaluation')
      entry.set('entity_id', evaluationId)
      entry.set('action', 'update')
      entry.set('field_name', axis + '.' + field)
      entry.set('old_value', String(before[field] ?? ''))
      entry.set('new_value', String(after[field] ?? ''))
      entry.set('justification', justification)
      entry.set('actor_id', actorId)
      entry.set('actor_name', String(auth.get('name') || auth.email || ''))
      $app.save(entry)
    }
  }

  record.set('state', state)
  record.set('source', source)
  record.set('confidence_json', confidence)
  record.set('note', note)
  record.set('updated_by', actorId)
  record.set('evaluated_at', new Date().toISOString().replace('Z', ''))

  return e.next()
}, 'priority_evaluations')
