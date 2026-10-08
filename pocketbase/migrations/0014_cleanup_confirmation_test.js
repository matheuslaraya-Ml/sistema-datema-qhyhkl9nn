// SPEC-F1-003 task 17a7c529 — limpeza dos dados de teste após aceite humano (2026-10-08).
// Remove a oportunidade de verificação criada para o E2E da conferência no portal
// (objetos começando com "OPPORTUNITY-TESTE-CONFERENCIA-17a7c529"). As conferências
// oficiais vinculadas são removidas pelo cascade da relação opportunity_id (0012).
// Down: no-op — dados de teste não são restauráveis.
migrate(
  (app) => {
    const testOpportunities = app.findRecordsByFilter(
      'opportunities',
      'object ~ "OPPORTUNITY-TESTE-CONFERENCIA-17a7c529%"',
      '',
      10,
      0,
    )
    for (const opportunity of testOpportunities) {
      app.delete(opportunity)
    }
  },
  (app) => {
    // no-op: limpeza de dados de teste
  },
)
