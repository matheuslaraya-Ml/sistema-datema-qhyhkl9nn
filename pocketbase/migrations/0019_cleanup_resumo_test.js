// SPEC-F1-004 task 24bf2a2d — limpeza pós-aceite: remove as oportunidades de teste
// do resumo rastreável. Documents e pre_reading_drafts caem por cascadeDelete.
// Reversível: sem recriar dados de teste (basta recriar manualmente).
migrate(
  (app) => {
    for (const id of ['3h7t6lzfi2i8yor', 'y49pui655zdggve']) {
      try {
        const opp = $app.findRecordById('opportunities', id)
        $app.delete(opp)
      } catch (_) {
        // já removida — idempotente
      }
    }
  },
  (app) => {},
)
