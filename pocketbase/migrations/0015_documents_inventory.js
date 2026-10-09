// SPEC-F1-003 task 935234f1 — documentos e inventário (CA-1-10 + recortes CA-1-11/12).
// documents: arquivos vinculados à oportunidade (tipo, versão, checksum, estado, origem);
// document_inventory: itens esperados vs recebidos (um por tipo/oportunidade).
// Escrita por papel (comercial/engenharia); update/delete de documentos fechados —
// estado muda só via hook (Superado pela retificação, RN-12); histórico nunca é apagado.
migrate(
  (app) => {
    const opportunitiesId = app.findCollectionByNameOrId('opportunities').id
    const documents = new Collection({
      name: 'documents',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule:
        "@request.auth.id != '' && (@request.auth.role = 'comercial_licitacoes' || @request.auth.role = 'engenharia')",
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
        {
          name: 'document_type',
          type: 'select',
          required: true,
          values: [
            'aviso',
            'edital',
            'termo de referência/projeto básico',
            'planilha',
            'especificação técnica',
            'cronograma',
            'minuta',
            'matriz de riscos',
            'retificação',
            'esclarecimento',
            'ata',
            'anexo',
            'outro',
          ],
          maxSelect: 1,
        },
        { name: 'original_name', type: 'text', max: 255 },
        {
          name: 'file',
          type: 'file',
          maxSelect: 1,
          maxSize: 52428800,
          protected: true,
          mimeTypes: [
            'application/pdf',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'text/csv',
            'text/plain',
            'application/csv',
          ],
        },
        { name: 'reference_url', type: 'url' },
        { name: 'version_label', type: 'text', max: 50 },
        {
          name: 'state',
          type: 'select',
          required: true,
          values: [
            'Localizado',
            'Não localizado',
            'Ilegível',
            'Duplicado',
            'Superado',
            'Conflitante',
            'Validar',
          ],
          maxSelect: 1,
        },
        { name: 'error_code', type: 'text', max: 100 },
        { name: 'checksum', type: 'text', max: 64 },
        { name: 'uploaded_by', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'uploaded_name', type: 'text', max: 200 },
        { name: 'uploaded_at', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_documents_opportunity ON documents (opportunity_id)',
        'CREATE INDEX idx_documents_checksum ON documents (opportunity_id, checksum)',
      ],
    })
    app.save(documents)
    // relação com a própria coleção (id só existe após o primeiro save)
    documents.fields.add(
      new RelationField({ name: 'supersedes', collectionId: documents.id, maxSelect: 1 }),
    )
    app.save(documents)

    const inventory = new Collection({
      name: 'document_inventory',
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
        {
          name: 'document_type',
          type: 'select',
          required: true,
          values: [
            'aviso',
            'edital',
            'termo de referência/projeto básico',
            'planilha',
            'especificação técnica',
            'cronograma',
            'minuta',
            'matriz de riscos',
            'retificação',
            'esclarecimento',
            'ata',
            'anexo',
            'outro',
          ],
          maxSelect: 1,
        },
        { name: 'required', type: 'bool' },
        {
          name: 'state',
          type: 'select',
          required: true,
          values: [
            'Localizado',
            'Não localizado',
            'Ilegível',
            'Duplicado',
            'Superado',
            'Conflitante',
            'Validar',
          ],
          maxSelect: 1,
        },
        { name: 'document_id', type: 'relation', collectionId: documents.id, maxSelect: 1 },
        { name: 'checked_by', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'checked_name', type: 'text', max: 200 },
        { name: 'checked_at', type: 'date' },
        { name: 'note', type: 'text', max: 2000 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_inventory_unique ON document_inventory (opportunity_id, document_type)',
      ],
    })
    app.save(inventory)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('document_inventory'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('documents'))
    } catch (_) {}
  },
)
