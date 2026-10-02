// SPEC-F1-001 (emenda Skip) — campo `role` na coleção users para autorização por papel.
// Papéis previstos na SPEC: comercial_licitacoes (cria/corrige ficha), engenharia, diretoria (leitura).
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    if (!users.fields.getByName('role')) {
      users.fields.add(
        new SelectField({
          name: 'role',
          values: ['comercial_licitacoes', 'engenharia', 'diretoria'],
          maxSelect: 1,
          required: true,
        }),
      )
    }
    app.save(users)
  },
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.fields.removeByName('role')
    app.save(users)
  },
)
