// Correção de segurança: "qualquer pessoa pode se cadastrar e virar diretoria".
// - createRule = null: ninguém cria usuários pela API pública (criação de contas passa
//   pelo hook POST /backend/v1/users/manage, que usa $app e respeita o papel do chamador).
// - updateRule: o usuário altera apenas o próprio registro e NÃO pode alterar o próprio papel.
//   Usa @request.body (não @request.data) e :changed, para que o update sem o campo role
//   (ou com o role reenviado sem mudança) continue funcionando.
// O login (authWithPassword) não depende de createRule, então usuários existentes seguem entrando.
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.createRule = null
    users.updateRule = '@request.auth.id = id && @request.body.role:changed = false'
    app.save(users)
  },
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.createRule = "@request.auth.id != ''"
    users.updateRule = 'id = @request.auth.id'
    app.save(users)
  },
)
