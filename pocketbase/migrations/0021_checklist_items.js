// SPEC-F1-004 task 0447d729 — checklist revisável (CA-1-14/16). Parte 1: coleção.
// Itens editáveis por papel (comercial/engenharia); diretoria lê; delete fechado.
migrate(
  (app) => {
    const opportunitiesId = app.findCollectionByNameOrId('opportunities').id
    const usersId = app.findCollectionByNameOrId('_pb_users_auth_').id
    const items = new Collection({
      name: 'checklist_items',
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
        { name: 'category', type: 'text', required: true, max: 100 },
        { name: 'description', type: 'text', required: true, max: 2000 },
        {
          name: 'criticality',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['normal', 'crítica'],
        },
        {
          name: 'status',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: [
            'Conforme',
            'Alerta de ajuste',
            'Impeditivo potencial',
            'Não aplicável',
            'Aguardando evidência',
            'Validar',
          ],
        },
        { name: 'source_document_id', type: 'text', max: 15 },
        { name: 'locator', type: 'text', max: 500 },
        { name: 'document_checksum', type: 'text', required: true, max: 64 },
        { name: 'confidence_json', type: 'json', maxSize: 2000 },
        { name: 'owner', type: 'text', max: 200 },
        { name: 'deadline', type: 'date', required: false },
        { name: 'justification', type: 'text', max: 2000 },
        { name: 'last_validated_by_name', type: 'text', max: 200 },
        { name: 'last_validated_at', type: 'date', required: false },
        { name: 'version', type: 'number', required: true },
        { name: 'stale_at', type: 'date', required: false },
        { name: 'created_by', type: 'relation', collectionId: usersId, maxSelect: 1 },
        { name: 'created_name', type: 'text', max: 200 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_checklist_opportunity ON checklist_items (opportunity_id)',
        'CREATE UNIQUE INDEX idx_checklist_dedupe ON checklist_items (opportunity_id, description)',
      ],
    })
    app.save(items)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('checklist_items'))
    } catch (_) {}
  },
)
