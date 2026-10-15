// SPEC-F1-004 task 0447d729 — edição do checklist (CA-1-14/16).
// Parte 1: validação e auditoria. Toda edição exige justificativa (>=10); auditoria
// por campo alterado (status/owner/deadline + validação); concorrência por version.
onRecordUpdateRequest((e) => {
  const auth = e.auth
  if (!auth) throw new UnauthorizedError('Autenticação obrigatória.')
  const role = String(auth.get('role') || '')
  if (role !== 'comercial_licitacoes' && role !== 'engenharia') {
    throw new ForbiddenError('Somente Comercial/Licitações e Engenharia editam o checklist.')
  }

  const item = e.record
  const body = e.requestInfo().body || {}
  const justification = String(body.justification || '').trim()
  if (justification.length < 10) {
    throw new BadRequestError('Justificativa obrigatória (mínimo 10 caracteres).')
  }

  const CHECKLIST_STATUSES = [
    'Conforme',
    'Alerta de ajuste',
    'Impeditivo potencial',
    'Não aplicável',
    'Aguardando evidência',
    'Validar',
  ]
  const newStatus = body.status === undefined ? null : String(body.status)
  if (newStatus !== null && !CHECKLIST_STATUSES.includes(newStatus)) {
    throw new BadRequestError('Status fora do catálogo: ' + newStatus)
  }

  const oldStatus = String(item.get('status') || '')
  const oldOwner = item.get('owner') ? String(item.get('owner')) : null
  const oldDeadline = item.get('deadline') ? String(item.get('deadline')) : null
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
  if (!statusChanged && !ownerChanged && !deadlineChanged) {
    throw new BadRequestError('Nenhuma mudança real para registrar.')
  }

  const auditEntries = []
  const pushAudit = (fieldName, oldValue, newValue) => {
    auditEntries.push({ field_name: fieldName, old_value: oldValue, new_value: newValue })
  }
  if (statusChanged) pushAudit('status', oldStatus, newStatus)
  if (ownerChanged) pushAudit('owner', oldOwner, newOwner)
  if (deadlineChanged) pushAudit('deadline', oldDeadline, newDeadline)

  e.set('audit_entries', auditEntries)
  e.set('justification_text', justification)
  e.next()
}, 'checklist_items')
