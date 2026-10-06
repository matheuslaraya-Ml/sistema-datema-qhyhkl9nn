// SPEC-F1-002 — bloqueia edição direta de regra e avaliações pela API comum.
// A regra e o cálculo continuam visíveis aos usuários autenticados; escrita é superuser-only
// até a task e804fdce fornecer revisão humana com justificativa e auditoria.
migrate(
  (app) => {
    const rules = app.findCollectionByNameOrId('priority_rules')
    rules.createRule = null
    rules.updateRule = null
    rules.deleteRule = null
    app.save(rules)

    const evaluations = app.findCollectionByNameOrId('priority_evaluations')
    evaluations.createRule = null
    evaluations.updateRule = null
    evaluations.deleteRule = null
    app.save(evaluations)
  },
  (app) => {
    const rules = app.findCollectionByNameOrId('priority_rules')
    rules.createRule = "@request.auth.id != '' && @request.auth.role = 'diretoria'"
    rules.updateRule = "@request.auth.id != '' && @request.auth.role = 'diretoria'"
    rules.deleteRule = null
    app.save(rules)

    const evaluations = app.findCollectionByNameOrId('priority_evaluations')
    evaluations.createRule =
      "@request.auth.id != '' && (@request.auth.role = 'comercial_licitacoes' || @request.auth.role = 'engenharia')"
    evaluations.updateRule =
      "@request.auth.id != '' && (@request.auth.role = 'comercial_licitacoes' || @request.auth.role = 'engenharia')"
    evaluations.deleteRule = null
    app.save(evaluations)
  },
)
