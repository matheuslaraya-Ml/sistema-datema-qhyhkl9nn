// SPEC-F1-001 (task 876eca25) — ativação da ingestão conforme decisão do owner
// ("Pregão Eletrônico. Últimos 30 dias", 2026-10-02).
// modalities=[6] (Pregão Eletrônico); initial_period_start = 2026-09-02 (30 dias).
// max_pages_per_modality=2 para a primeira execução controlada (janela permanece
// incompleta e reprocessável até o owner autorizar volume total — 35k registros/30 dias).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('ingestion_config')
    let record
    try {
      record = app.findFirstRecordByData('ingestion_config', 'enabled', false)
    } catch (_) {
      record = app.findFirstRecordByData('ingestion_config', 'enabled', true)
    }
    record.set('enabled', true)
    record.set('modalities', JSON.stringify([6]))
    record.set('initial_period_start', '2026-09-02 00:00:00.000Z')
    record.set('max_pages_per_modality', 2)
    app.save(record)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('ingestion_config')
    try {
      const record = app.findFirstRecordByData('ingestion_config', 'enabled', true)
      record.set('enabled', false)
      record.set('modalities', JSON.stringify([]))
      record.set('initial_period_start', null)
      app.save(record)
    } catch (_) {}
  },
)
