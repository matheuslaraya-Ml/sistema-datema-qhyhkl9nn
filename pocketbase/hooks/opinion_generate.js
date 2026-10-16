// SPEC-F1-005 task c9ebb65e — geração do parecer rastreável (CA-1-17 a CA-1-19).
// Rota manual: POST /backend/v1/opinion/generate { opportunity_id }.
// Consolida POR REFERÊNCIA as versões vigentes de F1-001..F1-004; idempotente por
// hash canônico das entradas; recomendação não vinculante (Aguardar se pendência
// crítica); versão imutável; falha nunca publica parecer parcial.
routerAdd(
  'POST',
  '/backend/v1/opinion/generate',
  (e) => {
    const auth = e.auth
    if (!auth) throw new UnauthorizedError('Autenticação obrigatória.')
    const role = String(auth.get('role') || '')
    if (role !== 'comercial_licitacoes' && role !== 'engenharia') {
      throw new ForbiddenError('Somente Comercial/Licitações e Engenharia geram pareceres.')
    }
    const body = e.requestInfo().body || {}
    const opportunityId = String(body.opportunity_id || '')
    if (!opportunityId) throw new BadRequestError('Informe opportunity_id.')

    let opp = null
    try {
      opp = $app.findRecordById('opportunities', opportunityId)
    } catch (_) {
      throw new BadRequestError('Oportunidade não encontrada.')
    }

    // --- Entradas por referência (F1-001..F1-004) ---
    let priority = null
    try {
      const evals = $app.findRecordsByFilter(
        'priority_evaluations',
        'opportunity_id = "' + opportunityId + '"',
        '-created',
        1,
        0,
      )
      if (evals.length > 0) {
        const ev = evals[0]
        let axes = []
        try {
          axes = ev.get('axes_json') || []
          if (typeof axes === 'string') axes = JSON.parse(axes || '[]')
        } catch (_) {
          axes = []
        }
        priority = {
          evaluation_id: ev.get('id'),
          created: String(ev.get('updated') || ev.get('created') || ''),
          suggestion: String(ev.get('suggestion') || ''),
          confidence:
            ev.get('confidence_json') === null ||
            ev.get('confidence_json') === undefined ||
            ev.get('confidence_json') === ''
              ? null
              : Number(ev.get('confidence_json')),
          axes: axes,
        }
      }
    } catch (_) {
      priority = null
    }

    let confirmations = []
    try {
      const cfs = $app.findRecordsByFilter(
        'official_confirmations',
        'opportunity_id = "' + opportunityId + '"',
        '-checked_at',
        10,
        0,
      )
      for (const cf of cfs) {
        confirmations.push({
          id: cf.get('id'),
          state: String(cf.get('status') || ''),
          checked_at: String(cf.get('checked_at') || cf.get('created') || ''),
          conferente: String(cf.get('conferente_name') || ''),
        })
      }
    } catch (_) {
      confirmations = []
    }

    let documents = []
    try {
      const docs = $app.findRecordsByFilter(
        'documents',
        'opportunity_id = "' + opportunityId + '"',
        '-created',
        100,
        0,
      )
      for (const d of docs) {
        documents.push({
          id: d.get('id'),
          document_type: String(d.get('document_type') || ''),
          state: String(d.get('state') || ''),
          checksum: String(d.get('checksum') || ''),
          version_label: String(d.get('version_label') || ''),
        })
      }
    } catch (_) {
      documents = []
    }

    let draft = null
    try {
      const drs = $app.findRecordsByFilter(
        'pre_reading_drafts',
        'opportunity_id = "' + opportunityId + '" && state != "desatualizado"',
        '-created',
        1,
        0,
      )
      if (drs.length > 0) {
        const dr = drs[0]
        let counts = { summary: 0, checklist: 0 }
        try {
          const rows = $app
            .db()
            .newQuery('SELECT items_json FROM pre_reading_drafts WHERE id = {:id}')
            .bind({ id: dr.get('id') })
            .all()
          const ij = rows && rows.length > 0 ? JSON.parse(String(rows[0].items_json || '{}')) : {}
          counts = {
            summary: (ij.summary_items || []).length,
            checklist: (ij.checklist_items || []).length,
          }
        } catch (_) {}
        draft = {
          id: dr.get('id'),
          state: String(dr.get('state') || ''),
          checksum: String(dr.get('document_checksum') || ''),
          prompt_version: String(dr.get('prompt_version') || ''),
          summary_count: counts.summary,
          checklist_count: counts.checklist,
        }
      }
    } catch (_) {
      draft = null
    }

    let checklist = []
    try {
      const cis = $app.findRecordsByFilter(
        'checklist_items',
        'opportunity_id = "' + opportunityId + '"',
        'description',
        250,
        0,
      )
      for (const ci of cis) {
        checklist.push({
          id: ci.get('id'),
          description: String(ci.get('description') || ''),
          criticality: String(ci.get('criticality') || 'normal'),
          status: String(ci.get('status') || ''),
          stale_at: ci.get('stale_at') ? String(ci.get('stale_at')) : null,
        })
      }
    } catch (_) {
      checklist = []
    }

    e.set('opinion_inputs', {
      opportunity: {
        id: opportunityId,
        object: String(opp.get('object') || ''),
        agency_name: String(opp.get('agency_name') || ''),
        source_url: String(opp.get('source_url') || ''),
        modality: String(opp.get('modality') || ''),
        created: String(opp.get('created') || ''),
      },
      priority: priority,
      confirmations: confirmations,
      documents: documents,
      draft: draft,
      checklist: checklist,
    })
    e.next()
  },
  $apis.requireAuth(),
)
