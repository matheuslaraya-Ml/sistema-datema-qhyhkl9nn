// SPEC-F1-005 — limpeza pós-teste (padrão migrations 0011/0014/0017/0019/0023/0025).
// Owner aprovou o teste da SPEC ("Testei e funcionou", 2026-10-29): remove as fichas
// de teste das tasks 881009bc (pizc1u5g0wu5hds) e 4a8daf25 (3narlbube3r8y69) e o
// documento de teste fhp9v7ghzrbiuc4 (1º upload sem checksum, delete 403 por regra)
// da ficha REAL de demonstração. A ficha REAL pwn32s0u8xx4uff (SAAE Extremoz/RN)
// permanece íntegra. Rollback não recria dados de teste (nada a restaurar).
migrate(
  (app) => {
    const remove = (collection, id) => {
      try {
        const record = app.findRecordById(collection, id)
        app.delete(record)
        return true
      } catch (_) {
        return false
      }
    }
    remove('opportunities', 'pizc1u5g0wu5hds')
    remove('opportunities', '3narlbube3r8y69')
    remove('documents', 'fhp9v7ghzrbiuc4')
  },
  (app) => {
    // rollback intencionalmente vazio: dados de teste não são restaurados.
  },
)
