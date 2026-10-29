// Gestão de usuários reais (pós-Fase 1, decisão do owner 2026-10-29).
// Rota: POST /backend/v1/users/manage { action: 'create'|'delete', email, password,
// name, role, id } — cria conta com papel do enum fechado ou remove conta.
// Papéis autorizados a gerenciar: diretoria e engenharia (comercial NÃO).
// NÃO fecha o auto-registro: isso é mudança de regra (createRule), feita em migração
// própria quando o owner confirmar a lista final da equipe.
routerAdd(
  'POST',
  '/backend/v1/users/manage',
  (e) => {
    const auth = e.auth
    if (!auth) throw new UnauthorizedError('Autenticação obrigatória.')
    const role = String(auth.get('role') || '')
    if (role !== 'diretoria' && role !== 'engenharia') {
      throw new ForbiddenError('Somente Diretoria e Engenharia gerenciam usuários.')
    }
    const body = e.requestInfo().body || {}
    const action = String(body.action || '')
    const ROLES = ['comercial_licitacoes', 'engenharia', 'diretoria']
    if (action === 'create') {
      const email = String(body.email || '')
        .trim()
        .toLowerCase()
      const password = String(body.password || '')
      const name = String(body.name || '').trim()
      const newRole = String(body.role || '')
      if (!email || email.indexOf('@') < 0) throw new BadRequestError('E-mail inválido.')
      if (!name) throw new BadRequestError('Informe o nome da pessoa.')
      if (!ROLES.includes(newRole)) {
        throw new BadRequestError(
          'Papel inválido: use comercial_licitacoes, engenharia ou diretoria.',
        )
      }
      if (password.length < 10) throw new BadRequestError('Senha deve ter ao menos 10 caracteres.')
      const usersCol = $app.findCollectionByNameOrId('_pb_users_auth_')
      const record = new Record(usersCol)
      record.set('email', email)
      record.set('password', password)
      record.set('name', name)
      record.set('role', newRole)
      record.set('verified', true)
      $app.save(record)
      return e.json(200, { created: true, user_id: record.get('id'), email: email, role: newRole })
    }
    if (action === 'delete') {
      const id = String(body.id || '')
      if (!id) throw new BadRequestError('Informe o id do usuário a remover.')
      const record = $app.findRecordById('_pb_users_auth_', id)
      if (String(record.get('id')) === auth.id) {
        throw new BadRequestError('Você não pode remover a própria conta.')
      }
      $app.delete(record)
      return e.json(200, { deleted: true, user_id: id })
    }
    throw new BadRequestError('Ação inválida: use create ou delete.')
  },
  $apis.requireAuth(),
)
