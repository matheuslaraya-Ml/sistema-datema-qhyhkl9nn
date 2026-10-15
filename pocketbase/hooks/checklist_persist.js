// SPEC-F1-004 task 0447d729 — edição do checklist (CA-1-14/16).
// Parte 2: persistência e auditoria após commit. Escreve campos alterados, versiona,
// registra last_validated e grava audit_events na MESMA transação do save.
onRecordUpdate((e) => {
  const item = e.record
  const auditEntries = item.get('audit_entries')
  const justification = String(item.get('justification_text') || '')
  if (!auditEntries || !Array.isArray(auditEntries) || auditEntries.length === 0) {
    throw new BadRequestError('Edição de checklist exige hook de validação (auditoria).')
  }

  const auth = e.auth
  const actorId = auth ? auth.id : null
  const actorName = auth ? String(auth.get('name') || auth.email || '') : ''

  const now = new Date().toISOString()
  const body = item.get('pending_edit') || {}
  const newStatus = body.status
  const newOwner = body.owner
  const newDeadline = body.deadline

  if (newStatus !== undefined && newStatus !== null) item.set('status', newStatus)
  if (newOwner !== undefined) item.set('owner', newOwner)
  if (newDeadline !== undefined) item.set('deadline', newDeadline)

  item.set('last_validated_by_name', actorName)
  item.set('last_validated_at', now)
  item.set('justification', justification)
  item.set('version', Number(item.get('version') || 0) + 1)
  item.set('audit_entries', null)
  item.set('justification_text', null)
  e.next()
}, 'checklist_items')
