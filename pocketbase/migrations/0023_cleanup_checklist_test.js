// SPEC-F1-004 task 0447d729 — limpeza pós-aceite: remove a oportunidade de teste
// do checklist (fseuszc1ehsfllh). checklist_items, documents e pre_reading_drafts
// caem por cascadeDelete. Global correto em migrações: app (não $app — lição da 0019).
migrate(
  (app) => {
    try {
      const opp = app.findRecordById('opportunities', 'fseuszc1ehsfllh')
      app.delete(opp)
    } catch (_) {
      // já removida — idempotente
    }
  },
  (app) => {},
)
