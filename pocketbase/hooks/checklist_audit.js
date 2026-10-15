// SPEC-F1-004 task 0447d729 — auditoria do checklist após commit (CA-1-14).
// Parte 2 do par de hooks: grava audit_events por campo alterado, na MESMA transação
// do save do item; grava também last_validated (autor/data da revisão).
onRecordUpdate((e) => {
  const item = e.record
  const entries = item.get('audit_entries')
  const justification = String(item.get('justification_text') || '')
  if (!entries || !Array.isArray(entries) || entries.length === 0) {
    throw new BadRequestError('Edição de checklist exige auditoria (use a rota da ficha).')
  }

  const auth = e.auth
  const actorId = auth ? auth.id : null
  const actorName = auth ? String(auth.get('name') || auth.email || '') : ''
  const now = new Date().toISOString()
  const auditCollection = $app.findCollectionByNameOrId('audit_events')

  for (const entry of entries) {
    const audit = new Record(auditCollection)
    audit.set('entity', 'checklist_item')
    audit.set('entity_id', item.get('id'))
    audit.set('action', 'update')
    audit.set('field_name', String(entry.field_name || ''))
    audit.set(
      'old_value',
      entry.old_value === null || entry.old_value === undefined ? '' : String(entry.old_value),
    )
    audit.set(
      'new_value',
      entry.new_value === null || entry.new_value === undefined ? '' : String(entry.new_value),
    )
    audit.set('justification', justification)
    audit.set('actor_id', actorId)
    audit.set('actor_name', actorName)
    $app.save(audit)
  }

  item.set('last_validated_by_name', actorName)
  item.set('last_validated_at', now)
  item.set('justification', justification)
  item.set('version', Number(item.get('version') || 0) + 1)
  item.set('audit_entries', null)
  item.set('justification_text', null)
  e.next()
}, 'checklist_items')
