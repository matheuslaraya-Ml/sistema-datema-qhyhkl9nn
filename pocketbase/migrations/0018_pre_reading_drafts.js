// SPEC-F1-004 task 24bf2a2d — rascunhos de pré-leitura (resumo rastreável, CA-1-13/15).
// pre_reading_drafts: um rascunho por geração; state: rascunho | revisado | desatualizado.
// items_json carrega summary_items + checklist_items validados pelo schema fechado.
// Escrita por papel (comercial/engenharia) via hook; diretoria lê.
migrate(
  (app) => {
    const opportunitiesId = app.findCollectionByNameOrId('opportunities').id
    const drafts = new Collection({
      name: 'pre_reading_drafts',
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
          collectionId: opportunitiesId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'document_checksum', type: 'text', required: true, max: 64 },
        { name: 'prompt_version', type: 'text', required: true, max: 100 },
        {
          name: 'state',
          type: 'select',
          required: true,
          values: ['rascunho', 'revisado', 'desatualizado'],
          maxSelect: 1,
        },
        { name: 'items_json', type: 'json', maxSize: 2000000 },
        { name: 'generation_error', type: 'text', max: 500 },
        { name: 'created_by', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'created_name', type: 'text', max: 200 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_drafts_opportunity ON pre_reading_drafts (opportunity_id)'],
    })
    app.save(drafts)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('pre_reading_drafts'))
    } catch (_) {}
  },
)
