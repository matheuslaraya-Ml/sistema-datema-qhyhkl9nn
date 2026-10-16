// SPEC-F1-005 task c9ebb65e — parecer rastreável versionado (CA-1-17 a CA-1-19).
// opinions: versão imutável por hash das entradas; nada é apagado (histórico).
migrate(
  (app) => {
    const opportunitiesId = app.findCollectionByNameOrId('opportunities').id
    const usersId = app.findCollectionByNameOrId('_pb_users_auth_').id
    const opinions = new Collection({
      name: 'opinions',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: null,
      updateRule: null,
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
        { name: 'input_hash', type: 'text', required: true, max: 64 },
        { name: 'version', type: 'number', required: true },
        { name: 'content_json', type: 'json', maxSize: 2000000 },
        {
          name: 'recommendation',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['Prosseguir', 'Aguardar'],
        },
        { name: 'pendencies_json', type: 'json', maxSize: 100000 },
        { name: 'generated_by', type: 'relation', collectionId: usersId, maxSelect: 1 },
        { name: 'generated_name', type: 'text', max: 200 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      ],
      indexes: [
        'CREATE INDEX idx_opinions_opportunity ON opinions (opportunity_id)',
        'CREATE UNIQUE INDEX idx_opinions_hash ON opinions (opportunity_id, input_hash)',
      ],
    })
    app.save(opinions)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('opinions'))
    } catch (_) {}
  },
)
