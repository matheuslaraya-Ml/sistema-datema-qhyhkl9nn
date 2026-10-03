// SPEC-F1-001 (task 876eca25) — configuração da ingestão PNCP.
// Sem modalidades autorizadas, a ingestão NÃO inicia (regra da SPEC).
// enabled=false até o owner decidir as modalidades (decisão de negócio pendente).
// Coleção superuser-only: ninguém além do operador altera a configuração.
migrate(
  (app) => {
    const ingestionConfig = new Collection({
      name: 'ingestion_config',
      type: 'base',
      // Superuser-only: todas as regras nulas = negação total para usuários comuns.
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'enabled',
          type: 'bool',
          required: true,
        },
        {
          name: 'modalities',
          type: 'json',
          maxSize: 2000,
        },
        { name: 'initial_period_start', type: 'date' },
        { name: 'last_complete_capture_at', type: 'date' },
        { name: 'max_pages_per_modality', type: 'number', min: 1, onlyInt: true },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
    })
    app.save(ingestionConfig)

    // Registro único de configuração — inativo por padrão (decisão do owner: inativa até decidir).
    const record = new Record(ingestionConfig)
    record.set('enabled', false)
    record.set('modalities', JSON.stringify([]))
    record.set('max_pages_per_modality', 200)
    app.save(record)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('ingestion_config'))
    } catch (_) {}
  },
)
