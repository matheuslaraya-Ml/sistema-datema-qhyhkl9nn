// SPEC-F1-005 task c9ebb65e — limpeza da ficha de teste do parecer.
// Ficha nev64c16h70z0yf (OPPORTUNITY-TESTE-PARECER-c9ebb65e) e suas relações
// (documents, pre_reading_drafts, checklist_items, opinions) têm cascadeDelete;
// apagar a oportunidade remove tudo. Em migrações o global é `app` (lição 0019/0020).
migrate(
  (app) => {
    try {
      const opp = app.findRecordById('opportunities', 'nev64c16h70z0yf')
      app.delete(opp)
    } catch (_) {}
  },
  (app) => {},
)
