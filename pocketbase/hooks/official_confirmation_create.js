// SPEC-F1-003 task 17a7c529 — registro de conferência oficial (CA-1-09/CA-1-11).
// Redeploy 2026-10-08: garante carregamento do hook no runtime (lição da 0010).
// Hook de REQUISIÇÃO em official_confirmations (lógica toda inline; um hook por arquivo):
// valida papel (401/403), estado canônico, URL http/https APENAS como referência
// (nenhum download/fetch server-side — RN-14A), status observado obrigatório e motivo
// obrigatório quando o portal está indisponível (pendência recuperável). Preenche
// checked_by/checked_name/checked_at a partir do usuário autenticado — nunca do corpo.
// CA-1-09: portal, status, conferente e data/hora registrados. CA-1-11: indisponibilidade
// vira pendência recuperável; a oportunidade nunca é excluída.
onRecordCreateRequest((e) => {
  const auth = e.auth
  if (!auth) {
    throw new UnauthorizedError('Autenticação obrigatória.')
  }
  const role = String(auth.get('role') || '')
  if (role !== 'comercial_licitacoes' && role !== 'engenharia') {
    throw new ForbiddenError('Somente Comercial/Licitações e Engenharia registram conferência.')
  }

  const body = e.requestInfo().body || {}
  const record = e.record

  const states = ['Em conferência', 'Confirmada', 'Incompleta', 'Portal indisponível']
  const state = String(body.state ?? '')
  if (!states.includes(state)) {
    throw new BadRequestError(
      'Estado inválido. Use: Em conferência, Confirmada, Incompleta ou Portal indisponível.',
    )
  }

  const rawUrl = String(body.portal_url ?? '').trim()
  if (rawUrl) {
    let valid = false
    try {
      const parsed = new URL(rawUrl)
      valid = parsed.protocol === 'http:' || parsed.protocol === 'https:'
    } catch (_) {
      valid = false
    }
    if (!valid) {
      throw new BadRequestError('URL oficial deve ser http/https (apenas referência).')
    }
  }

  const statusObserved = String(body.status_observed ?? '').trim()
  if (!statusObserved) {
    throw new BadRequestError('Status observado é obrigatório.')
  }
  if (state === 'Portal indisponível' && !statusObserved) {
    throw new BadRequestError(
      'Descreva o motivo da indisponibilidade no status observado (pendência recuperável).',
    )
  }

  const opportunityId = String(body.opportunity_id ?? record.get('opportunity_id') ?? '')
  if (!opportunityId) {
    throw new BadRequestError('Oportunidade é obrigatória.')
  }
  try {
    $app.findRecordById('opportunities', opportunityId)
  } catch (_) {
    throw new BadRequestError('Oportunidade não encontrada.')
  }

  record.set('portal_url', rawUrl || '')
  record.set('status_observed', statusObserved)
  record.set('state', state)
  record.set('opportunity_id', opportunityId)
  record.set('checked_by', auth.id)
  record.set('checked_name', String(auth.get('name') || auth.email || ''))
  record.set('checked_at', new Date().toISOString().replace('Z', ''))

  return e.next()
}, 'official_confirmations')
