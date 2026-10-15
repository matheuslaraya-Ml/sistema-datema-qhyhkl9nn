// SPEC-F1-003 task 935234f1 — limpeza após aceite humano do owner (2026-10-15).
// Remove a oportunidade de teste OPPORTUNITY-TESTE-DOCS-935234f1 (4pi9t5eex6u2w9h);
// documents e document_inventory têm cascadeDelete para opportunities — os registros
// de teste somem juntos. Fila real (105) permanece intacta.
migrate(
  (app) => {
    try {
      const record = app.findRecordById('opportunities', '4pi9t5eex6u2w9h')
      app.delete(record)
    } catch (_) {
      // já removida: migração idempotente
    }
  },
  (app) => {
    // reversão: nada a restaurar — a ficha era fixture de teste descartável
  },
)
