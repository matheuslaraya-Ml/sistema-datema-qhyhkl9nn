// SPEC-F1-001 (emenda Skip) — coleções da base: opportunities, source_events, audit_events
// e papel em users. Autorização server-side: negação por padrão (regras nulas = só superuser);
// leitura exige autenticação; escrita exige papel comercial_licitacoes.
migrate(
  (app) => {
    // ---- opportunities ----
    const opportunities = new Collection({
      name: 'opportunities',
      type: 'base',
      // Negação por padrão: leitura só para autenticados; escrita só para o papel comercial.
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != '' && @request.auth.role = 'comercial_licitacoes'",
      updateRule: "@request.auth.id != '' && @request.auth.role = 'comercial_licitacoes'",
      deleteRule: null,
      fields: [
        { name: 'pncp_control_number', type: 'text', max: 100 },
        {
          name: 'source_type',
          type: 'select',
          required: true,
          values: ['PNCP', 'MANUAL'],
          maxSelect: 1,
        },
        { name: 'source_url', type: 'text', required: true, max: 2000 },
        { name: 'process_number', type: 'text', max: 200 },
        { name: 'public_identifier', type: 'text', max: 200 },
        { name: 'agency_name', type: 'text', required: true, max: 500 },
        { name: 'object', type: 'text', required: true, max: 5000 },
        { name: 'modality', type: 'text', max: 200 },
        { name: 'municipality', type: 'text', max: 200 },
        { name: 'state', type: 'text', max: 2 },
        { name: 'published_at', type: 'date' },
        { name: 'opening_at', type: 'date' },
        { name: 'last_source_update_at', type: 'date' },
        { name: 'question_deadline_at', type: 'date' },
        { name: 'challenge_deadline_at', type: 'date' },
        { name: 'visit_deadline_at', type: 'date' },
        { name: 'execution_regime', type: 'text', max: 200 },
        { name: 'execution_term', type: 'text', max: 500 },
        { name: 'reference_value', type: 'number', min: 0, onlyInt: false },
        // Campos reservados para SPEC-F1-002 / F1-003 (desconhecidos até preenchimento rastreável)
        { name: 'source_confidence', type: 'number', min: 0, max: 1 },
        { name: 'priority_reason', type: 'text', max: 2000 },
        { name: 'last_official_check_at', type: 'date' },
        { name: 'owner', type: 'text', max: 200 },
        {
          name: 'status',
          type: 'select',
          required: true,
          values: ['Nova'],
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_opportunities_pncp_control ON opportunities (pncp_control_number) WHERE pncp_control_number IS NOT NULL AND pncp_control_number != ""',
      ],
    })
    app.save(opportunities)

    // ---- source_events ----
    const sourceEvents = new Collection({
      name: 'source_events',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != '' && @request.auth.role = 'comercial_licitacoes'",
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'opportunity_id',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('opportunities').id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'event_type',
          type: 'select',
          required: true,
          values: ['MANUAL_CREATE', 'MANUAL_UPDATE', 'PNCP_UPSERT', 'PNCP_FAIL'],
          maxSelect: 1,
        },
        { name: 'source_url', type: 'text', max: 2000 },
        { name: 'detail', type: 'text', max: 2000 },
        { name: 'created_by', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_source_events_opportunity ON source_events (opportunity_id)'],
    })
    app.save(sourceEvents)

    // ---- audit_events ----
    const auditEvents = new Collection({
      name: 'audit_events',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != '' && @request.auth.role = 'comercial_licitacoes'",
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'entity',
          type: 'select',
          required: true,
          values: ['opportunity'],
          maxSelect: 1,
        },
        { name: 'entity_id', type: 'text', required: true, max: 50 },
        {
          name: 'action',
          type: 'select',
          required: true,
          values: ['create', 'update'],
          maxSelect: 1,
        },
        { name: 'field_name', type: 'text', max: 100 },
        { name: 'old_value', type: 'text', max: 5000 },
        { name: 'new_value', type: 'text', max: 5000 },
        { name: 'justification', type: 'text', max: 2000 },
        { name: 'actor_id', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_audit_events_entity ON audit_events (entity, entity_id)'],
    })
    app.save(auditEvents)
  },
  (app) => {
    // Rollback na ordem inversa de criação.
    try {
      app.delete(app.findCollectionByNameOrId('audit_events'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('source_events'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('opportunities'))
    } catch (_) {}
  },
)
