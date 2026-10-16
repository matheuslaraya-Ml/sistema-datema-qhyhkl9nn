// SPEC-F1-004 task 0447d729 — edição do checklist (CA-1-14/16). Hook único.
// PATCH /api/collections/checklist_items/records/{id} com
// { status?, owner?, deadline?, justification, expected_version }.
// Valida papel/justificativa(>=10)/catálogo/mudança real/concorrência(409),
// grava audit_events por campo alterado e versiona (last_validated + version+1).
// Old values lidos de uma cópia fresca do banco (o form pode já ter aplicado o body).
onRecordUpdateRequest((e) => {
  const auth = e.auth
  if (!auth) throw new UnauthorizedError('Autenticação obrigatória.')
  const role = String(auth.get('role') || '')
  if (role !== 'comercial_licitacoes' && role !== 'engenharia') {
    throw new ForbiddenError('Somente Comercial/Licitações e Engenharia editam o checklist.')
  }

  const item = e.record
  let original = null
  try {
    original = $app.findRecordById('checklist_items', item.get('id'))
  } catch (_) {
    original = item
  }

  const body = e.requestInfo().body || {}
  const justification = String(body.justification || '').trim()
  if (justification.length < 10) {
    throw new BadRequestError('Justificativa obrigatória (mínimo 10 caracteres).')
  }

  // Concorrência otimista: expected_version deve bater com a versão no banco (409).
  if (
    body.expected_version !== undefined &&
    body.expected_version !== null &&
    Number(body.expected_version) !== Number(original.get('version'))
  ) {
    throw new ApiError(
      409,
      'Conflito de edição: o item mudou desde que você abriu — recarregue e revise.',
    )
  }

  const newStatus = body.status === undefined ? null : String(body.status)
  if (
    newStatus !== null &&
    ![
      'Conforme',
      'Alerta de ajuste',
      'Impeditivo potencial',
      'Não aplicável',
      'Aguardando evidência',
      'Validar',
    ].includes(newStatus)
  ) {
    throw new BadRequestError('Status fora do catálogo: ' + newStatus)
  }

  const oldStatus = String(original.get('status') || '')
  const oldOwner = original.get('owner') ? String(original.get('owner')) : null
  const oldDeadline = original.get('deadline') ? String(original.get('deadline')) : null
  const newOwner =
    body.owner === undefined
      ? oldOwner
      : body.owner === null || body.owner === ''
        ? null
        : String(body.owner)
  const newDeadline =
    body.deadline === undefined
      ? oldDeadline
      : body.deadline === null || body.deadline === ''
        ? null
        : String(body.deadline)

  const statusChanged = newStatus !== null && newStatus !== oldStatus
  const ownerChanged = (newOwner ?? null) !== (oldOwner ?? null)
  const deadlineChanged = (newDeadline ?? null) !== (oldDeadline ?? null)
  // CA-1-14: anotar um item (justificativa sem mudança de campo) é uma revisão
  // legítima — registra observação no histórico sem alterar status/responsável/prazo.
  const annotationOnly = !statusChanged && !ownerChanged && !deadlineChanged
  if (!statusChanged && !ownerChanged && !deadlineChanged && !annotationOnly) {
    throw new BadRequestError('Nenhuma mudança real para registrar.')
  }

  // Aplica os campos alterados explicitamente (independe de onde o form aplicou o body).
  if (statusChanged) item.set('status', newStatus)
  if (ownerChanged) item.set('owner', newOwner)
  if (deadlineChanged) item.set('deadline', newDeadline)

  // Auditoria por campo alterado (CA-1-14: autor/data/justificativa imutáveis).
  const actorId = auth.id
  const actorName = String(auth.get('name') || auth.email || '')
  const auditCollection = $app.findCollectionByNameOrId('audit_events')
  const pushAudit = (fieldName, oldValue, newValue) => {
    const audit = new Record(auditCollection)
    audit.set('entity', 'checklist_item')
    audit.set('entity_id', item.get('id'))
    audit.set('action', 'update')
    audit.set('field_name', fieldName)
    audit.set('old_value', oldValue === null || oldValue === undefined ? '' : String(oldValue))
    audit.set('new_value', newValue === null || newValue === undefined ? '' : String(newValue))
    audit.set('justification', justification)
    audit.set('actor_id', actorId)
    audit.set('actor_name', actorName)
    $app.save(audit)
  }
  if (statusChanged) pushAudit('status', oldStatus, newStatus)
  if (ownerChanged) pushAudit('owner', oldOwner, newOwner)
  if (deadlineChanged) pushAudit('deadline', oldDeadline, newDeadline)
  if (annotationOnly) pushAudit('observacao', '', justification)

  // A anotação fica no item também (última observação visível na ficha).
  item.set('justification', justification)
  item.set('last_validated_by_name', actorName)
  item.set('last_validated_at', new Date().toISOString())
  item.set('version', Number(original.get('version') || 0) + 1)
  e.next()
}, 'checklist_items')
