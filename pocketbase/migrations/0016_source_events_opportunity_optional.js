// SPEC-F1-001 — correção do cron PNCP (falhas 11-12/10: "opportunity_id: cannot be blank").
// Eventos PNCP_FAIL e window-complete não têm oportunidade vinculada; o campo
// opportunity_id de source_events passa a aceitar vazio para que a falha seja
// registrada em vez de derrubar o cron inteiro.
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('source_events')
    const field = collection.fields.getByName('opportunity_id')
    field.required = false
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('source_events')
    const field = collection.fields.getByName('opportunity_id')
    field.required = true
    app.save(collection)
  },
)
