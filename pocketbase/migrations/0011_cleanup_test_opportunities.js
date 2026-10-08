// SPEC-F1-002 task e804fdce — limpeza dos dados de teste após aceite humano (2026-10-08).
// Remove as oportunidades de verificação criadas para o E2E da revisão humana
// (objetos começando com "OPPORTUNITY-TESTE-REVISAO-e804fdce"), as avaliações
// correspondentes (cascade pela relação opportunity_id) e os registros de auditoria
// de teste (entity_id é texto, sem cascade — removidos antes do cascade).
// Down: no-op — dados de teste não são restauráveis; a imutabilidade da auditoria
// vale para decisões reais, não para fixtures de verificação.
migrate(
  (app) => {
    const testOpportunities = app.findRecordsByFilter(
      'opportunities',
      'object ~ "OPPORTUNITY-TESTE-REVISAO-e804fdce%"',
      '',
      10,
      0,
    )
    for (const opportunity of testOpportunities) {
      const evaluations = app.findRecordsByFilter(
        'priority_evaluations',
        `opportunity_id = "${opportunity.id}"`,
        '',
        100,
        0,
      )
      for (const evaluation of evaluations) {
        const audits = app.findRecordsByFilter(
          'audit_events',
          `entity = "priority_evaluation" && entity_id = "${evaluation.id}"`,
          '',
          100,
          0,
        )
        for (const audit of audits) {
          app.delete(audit)
        }
      }
      app.delete(opportunity)
    }
  },
  (app) => {
    // no-op: limpeza de dados de teste
  },
)
