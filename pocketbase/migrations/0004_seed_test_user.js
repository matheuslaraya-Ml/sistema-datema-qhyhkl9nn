// SPEC-F1-001 (emenda Skip) — usuário de teste por papel (idempotente).
// Senha de fixture apenas para ambiente de desenvolvimento; trocar na implantação.
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    try {
      app.findAuthRecordByEmail('_pb_users_auth_', 'comercial@datema.dev')
      return // já semeado
    } catch (_) {}
    const record = new Record(users)
    record.setEmail('comercial@datema.dev')
    record.setPassword('Datema#2026')
    record.setVerified(true)
    record.set('name', 'Comercial Licitações (teste)')
    record.set('role', 'comercial_licitacoes')
    app.save(record)
  },
  (app) => {
    try {
      app.delete(app.findAuthRecordByEmail('_pb_users_auth_', 'comercial@datema.dev'))
    } catch (_) {}
  },
)
