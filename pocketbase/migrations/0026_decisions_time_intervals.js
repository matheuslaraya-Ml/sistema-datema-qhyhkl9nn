// SPEC-F1-005 task 881009bc — decisão da Diretoria e tempo da triagem (CA-1-20 a CA-1-23).
// decisions: versão imutável (nova decisão cria versão, nunca apaga — RN-22);
// escrita NULA pela API — só o hook grava. time_intervals: intervalos explícitos
// (início/fim são ações humanas; servidor valida e deduplica — RN-23/24).
migrate(
  (app) => {
    const opportunitiesId = app.findCollectionByNameOrId('opportunities').id
    const usersId = app.findCollectionByNameOrId('_pb_users_auth_').id
    const decisions = new Collection({
      name: 'decisions',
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
        { name: 'version', type: 'number', required: true },
        {
          name: 'decision',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['Prosseguir', 'Aguardar', 'Não priorizar', 'Impugnar'],
        },
        { name: 'justification', type: 'text', required: true, max: 4000 },
        { name: 'considered_data_json', type: 'json', maxSize: 100000 },
        { name: 'accepted_pending_json', type: 'json', maxSize: 100000 },
        { name: 'decided_by', type: 'relation', collectionId: usersId, maxSelect: 1 },
        { name: 'decided_name', type: 'text', max: 200 },
        { name: 'decided_at', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'status_applied', type: 'text', max: 100 },
      ],
      indexes: [
        'CREATE INDEX idx_decisions_opportunity ON decisions (opportunity_id)',
        'CREATE UNIQUE INDEX idx_decisions_version ON decisions (opportunity_id, version)',
      ],
    })
    app.save(decisions)

    const intervals = new Collection({
      name: 'time_intervals',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule:
        "@request.auth.id != '' && @request.body.opportunity_id != '' && @request.body.type != '' && @request.body.started_at != ''",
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
        { name: 'type', type: 'select', required: true, maxSelect: 1, values: ['ativo', 'espera'] },
        { name: 'started_at', type: 'date', required: true },
        { name: 'ended_at', type: 'date' },
        { name: 'reason', type: 'text', max: 500 },
        { name: 'author', type: 'relation', collectionId: usersId, maxSelect: 1 },
        { name: 'author_name', type: 'text', max: 200 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      ],
      indexes: [
        'CREATE INDEX idx_time_intervals_opportunity ON time_intervals (opportunity_id)',
        'CREATE UNIQUE INDEX idx_time_intervals_start ON time_intervals (opportunity_id, type, started_at)',
      ],
    })
    app.save(intervals)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('decisions'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('time_intervals'))
    } catch (_) {}
  },
)
