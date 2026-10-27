// SPEC-F1-005 task 881009bc — tempo da triagem (CA-1-23, RN-23/24).
// Rotas: POST /backend/v1/time/start { opportunity_id, type, reason }
//        POST /backend/v1/time/end   { opportunity_id, type, interval_id }
// Início/fim são ações humanas explícitas; servidor valida fim >= início,
// deduplica por (opportunity, type, started_at) e nunca infere por status.
routerAdd(
  'POST',
  '/backend/v1/time/start',
  (e) => {
    const auth = e.auth
    if (!auth) throw new UnauthorizedError('Autenticação obrigatória.')
    const role = String(auth.get('role') || '')
    if (role !== 'comercial_licitacoes' && role !== 'engenharia') {
      throw new ForbiddenError('Somente Comercial/Licitações e Engenharia registram tempo.')
    }
    const body = e.requestInfo().body || {}
    const opportunityId = String(body.opportunity_id || '')
    const type = String(body.type || '')
    const reason = String(body.reason || '')
    if (!opportunityId) throw new BadRequestError('Informe opportunity_id.')
    if (!['ativo', 'espera'].includes(type)) {
      throw new BadRequestError('Tipo inválido: use ativo ou espera.')
    }
    let opp = null
    try {
      opp = $app.findRecordById('opportunities', opportunityId)
    } catch (_) {
      throw new BadRequestError('Oportunidade não encontrada.')
    }
    // Deduplica: não abre intervalo do mesmo tipo se já existe aberto.
    const open = $app.findRecordsByFilter(
      'time_intervals',
      'opportunity_id = "' + opportunityId + '" && type = "' + type + '" && ended_at = ""',
      '-created',
      1,
      0,
    )
    if (open.length > 0) {
      return e.json(200, { interval_id: open[0].get('id'), already_open: true })
    }
    const collection = $app.findCollectionByNameOrId('time_intervals')
    const record = new Record(collection)
    record.set('opportunity_id', opportunityId)
    record.set('type', type)
    record.set('started_at', new Date().toISOString())
    record.set('reason', reason)
    record.set('author', auth.id)
    record.set('author_name', String(auth.get('name') || auth.email || ''))
    $app.save(record)
    return e.json(200, { interval_id: record.get('id'), started_at: record.get('started_at') })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/time/end',
  (e) => {
    const auth = e.auth
    if (!auth) throw new UnauthorizedError('Autenticação obrigatória.')
    const role = String(auth.get('role') || '')
    if (role !== 'comercial_licitacoes' && role !== 'engenharia' && role !== 'diretoria') {
      throw new ForbiddenError('Papel sem permissão para encerrar intervalo.')
    }
    const body = e.requestInfo().body || {}
    const intervalId = String(body.interval_id || '')
    if (!intervalId) throw new BadRequestError('Informe interval_id.')
    let iv = null
    try {
      iv = $app.findRecordById('time_intervals', intervalId)
    } catch (_) {
      throw new BadRequestError('Intervalo não encontrado.')
    }
    // date vazio no goja pode chegar como '' ou como zero-value (0001-01-01…).
    const endedStr = String(iv.get('ended_at') || '')
    if (endedStr !== '' && endedStr.indexOf('0001-01-01') !== 0) {
      throw new BadRequestError('Intervalo já encerrado.')
    }
    const now = new Date()
    const startedAt = new Date(String(iv.get('started_at')))
    if (now < startedAt) {
      throw new BadRequestError('Fim não pode ser anterior ao início.')
    }
    iv.set('ended_at', now.toISOString())
    $app.save(iv)
    return e.json(200, { interval_id: iv.get('id'), ended_at: iv.get('ended_at') })
  },
  $apis.requireAuth(),
)
