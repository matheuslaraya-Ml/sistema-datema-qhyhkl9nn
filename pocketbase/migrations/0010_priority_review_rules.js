// SPEC-F1-002 task e804fdce — revisão humana da prioridade (CA-1-07 e CA-1-08).
// Migração 0010: (1) reintroduz UPDATE por papel em priority_evaluations (comercial_licitacoes
// ou engenharia; create/delete permanecem fechados — avaliações nascem por hook e histórico
// nunca é apagado); (2) select entity de audit_events passa a aceitar 'priority_evaluation'
// e ganha actor_name (cópia de exibição; actor_id continua sendo a fonte da verdade — o expand
// de usuários entre papéis é bloqueado pela viewRule); (3) usuários de teste por papel
// (fixtures, idempotentes, senha Datema#2026). A justificativa da revisão vive em
// audit_events, não na avaliação (o conteúdo completo da auditoria fica no histórico).
migrate(
  (app) => {
    const evaluations = app.findCollectionByNameOrId('priority_evaluations')
    evaluations.updateRule =
      "@request.auth.id != '' && (@request.auth.role = 'comercial_licitacoes' || @request.auth.role = 'engenharia')"
    app.save(evaluations)

    const audit = app.findCollectionByNameOrId('audit_events')
    const entityField = audit.fields.getByName('entity')
    if (entityField && !entityField.values.includes('priority_evaluation')) {
      entityField.values.push('priority_evaluation')
    }
    if (!audit.fields.getByName('actor_name')) {
      audit.fields.add(new TextField({ name: 'actor_name', max: 200 }))
    }
    app.save(audit)

    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    const fixtures = [
      { email: 'engenharia@datema.dev', name: 'Engenharia (teste)', role: 'engenharia' },
      { email: 'diretoria@datema.dev', name: 'Diretoria (teste)', role: 'diretoria' },
    ]
    for (const fixture of fixtures) {
      try {
        app.findAuthRecordByEmail('_pb_users_auth_', fixture.email)
        continue // já semeado
      } catch (_) {}
      const record = new Record(users)
      record.setEmail(fixture.email)
      record.setPassword('Datema#2026')
      record.setVerified(true)
      record.set('name', fixture.name)
      record.set('role', fixture.role)
      app.save(record)
    }
  },
  (app) => {
    const evaluations = app.findCollectionByNameOrId('priority_evaluations')
    evaluations.updateRule = null
    app.save(evaluations)

    const audit = app.findCollectionByNameOrId('audit_events')
    try {
      audit.fields.removeByName('actor_name')
    } catch (_) {}
    app.save(audit)

    try {
      app.delete(app.findAuthRecordByEmail('_pb_users_auth_', 'engenharia@datema.dev'))
    } catch (_) {}
    try {
      app.delete(app.findAuthRecordByEmail('_pb_users_auth_', 'diretoria@datema.dev'))
    } catch (_) {}

    // O valor 'priority_evaluation' permanece no select do audit_events: removê-lo no down
    // exigaria reescrever registros de auditoria criados enquanto o valor existiu.
  },
)
