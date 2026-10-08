// SPEC-F1-003 task 17a7c529 — conferência no portal oficial (CA-1-09 e recorte CA-1-11).
// Coleção official_confirmations: um registro por conferência de uma oportunidade.
// Campos: opportunity_id (relação), portal_url (URL de referência http/https, opcional),
// status_observed (obrigatório), state (4 estados canônicos), checked_by (relação users),
// checked_name (cópia de exibição), checked_at (date). Regras: leitura autenticada;
// escrita NULA pela API comum — criação só pelo hook (papel + validação server-side),
// edição/exclusão nunca (histórico de conferência é imutável, RN-13).
// A URL é apenas referência: nenhum download/fetch server-side nesta fase (RN-14A).
migrate(
  (app) => {
    const opportunitiesId = app.findCollectionByNameOrId('opportunities').id
    const collection = new Collection({
      name: 'official_confirmations',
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
        { name: 'portal_url', type: 'url' },
        { name: 'status_observed', type: 'text', required: true, max: 2000 },
        {
          name: 'state',
          type: 'select',
          required: true,
          values: ['Em conferência', 'Confirmada', 'Incompleta', 'Portal indisponível'],
          maxSelect: 1,
        },
        { name: 'checked_by', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'checked_name', type: 'text', max: 200 },
        { name: 'checked_at', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_official_confirmations_opportunity ON official_confirmations (opportunity_id)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('official_confirmations'))
    } catch (_) {}
  },
)
