// SPEC-F1-004 task 0447d729 — auditoria do checklist.
// audit_events.entity passa a aceitar 'checklist_item' (mesma decisão da 0010: o valor
// permanece no down, pois registros podem ter sido criados enquanto existia).
migrate(
  (app) => {
    const audit = app.findCollectionByNameOrId('audit_events')
    const entityField = audit.fields.getByName('entity')
    if (entityField && !entityField.values.includes('checklist_item')) {
      entityField.values.push('checklist_item')
    }
    app.save(audit)
  },
  (app) => {},
)
