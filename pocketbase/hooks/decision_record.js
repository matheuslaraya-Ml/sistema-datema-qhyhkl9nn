// SPEC-F1-005 task 881009bc — decisão da Diretoria (CA-1-20 a CA-1-23).
// Rota manual: POST /backend/v1/decision/record { opportunity_id, decision,
// justification, considered_data, accepted_pending_items, expected_version }.
// Somente papel diretoria; decisão a partir de Aguardar decisão/Aguardar;
// versão imutável (nova decisão cria versão); aplica status mapeado; auditoria.
routerAdd(
  'POST',
  '/backend/v1/decision/record',
  (e) => {
    const auth = e.auth
    if (!auth) throw new UnauthorizedError('Autenticação obrigatória.')
    const role = String(auth.get('role') || '')
    if (role !== 'diretoria') {
      throw new ForbiddenError('Somente a Diretoria registra decisão.')
    }
    const body = e.requestInfo().body || {}
    const opportunityId = String(body.opportunity_id || '')
    const decision = String(body.decision || '')
    const justification = String(body.justification || '')
    if (!opportunityId) throw new BadRequestError('Informe opportunity_id.')
    if (!['Prosseguir', 'Aguardar', 'Não priorizar', 'Impugnar'].includes(decision)) {
      throw new BadRequestError(
        'Decisão inválida: use Prosseguir, Aguardar, Não priorizar ou Impugnar.',
      )
    }
    if (justification.trim().length < 10) {
      throw new BadRequestError('Justificativa obrigatória (mínimo 10 caracteres).')
    }
    let considered = body.considered_data
    if (typeof considered === 'string') {
      try {
        considered = JSON.parse(considered || '[]')
      } catch (_) {
        considered = []
      }
    }
    if (!Array.isArray(considered) || considered.length === 0) {
      throw new BadRequestError('Informe os dados considerados (lista de IDs/versões consultados).')
    }
    let pending = body.accepted_pending_items
    if (typeof pending === 'string') {
      try {
        pending = JSON.parse(pending || '[]')
      } catch (_) {
        pending = []
      }
    }
    if (!Array.isArray(pending)) {
      throw new BadRequestError('accepted_pending_items deve ser uma lista (pode ser vazia).')
    }
    for (const p of pending) {
      if (!p || typeof p !== 'object' || !p.item || !p.accepted_by) {
        throw new BadRequestError('Cada pendência aceita exige item e accepted_by.')
      }
    }
    const expectedVersion = Number(body.expected_version || 0)

    let opp = null
    try {
      opp = $app.findRecordById('opportunities', opportunityId)
    } catch (_) {
      throw new BadRequestError('Oportunidade não encontrada.')
    }
    const status = String(opp.get('status') || '')
    if (status !== 'Aguardar decisão' && status !== 'Aguardar') {
      throw new BadRequestError(
        'Decisão só é permitida a partir de "Aguardar decisão" ou "Aguardar" (status atual: ' +
          status +
          ').',
      )
    }

    // RN-20: em Prosseguir, pendência crítica exige aceite nominal — a lista de
    // pendências críticas vigentes vem do parecer mais recente.
    if (decision === 'Prosseguir') {
      const criticalPending = []
      try {
        const drs = $app.findRecordsByFilter(
          'pre_reading_drafts',
          'opportunity_id = "' + opportunityId + '" && state != "desatualizado"',
          '-created',
          1,
          0,
        )
        const checklist = $app.findRecordsByFilter(
          'checklist_items',
          'opportunity_id = "' + opportunityId + '"',
          'description',
          250,
          0,
        )
        for (const ci of checklist) {
          const crit = String(ci.get('criticality') || '')
          const st = String(ci.get('status') || '')
          if (crit === 'crítica' && (st === 'Aguardando evidência' || st === 'Validar')) {
            criticalPending.push(String(ci.get('description') || ''))
          }
          if (ci.get('stale_at')) {
            criticalPending.push(String(ci.get('description') || '') + ' (desatualizado)')
          }
        }
        if (drs.length > 0 && String(drs[0].get('state') || '') === 'rascunho') {
          criticalPending.push('Resumo da IA não revisado por humano')
        }
      } catch (_) {}
      const acceptedItems = pending.map(function (p) {
        return String(p.item || '')
      })
      for (const cp of criticalPending) {
        if (acceptedItems.indexOf(cp) < 0) {
          throw new BadRequestError(
            'Prosseguir exige aceite nominal da pendência crítica: "' + cp + '".',
          )
        }
      }
    }

    e.set('decision_validated', {
      opportunity_id: opportunityId,
      decision: decision,
      justification: justification,
      considered: considered,
      pending: pending,
      expected_version: expectedVersion,
      status: status,
    })
    e.next()
  },
  $apis.requireAuth(),
)
