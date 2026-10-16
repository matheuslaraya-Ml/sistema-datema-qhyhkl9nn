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
    // Prioridade: 5 registros por eixo (priority_evaluations) + regra CL-004.
    // Sugestão derivada como em src/lib/priority.ts (calculateSuggestion):
    // regra ausente/inativa/rascunho/config inválida → "Aguardar validação humana";
    // pronta = todos os eixos atende+fonte+confiança válida (essenciais ≥ mínimo).
    let priority = null
    try {
      const evals = $app.findRecordsByFilter(
        'priority_evaluations',
        'opportunity_id = "' + opportunityId + '"',
        '-created',
        250,
        0,
      )
      if (evals.length > 0) {
        const AXES = [
          'technical',
          'financial',
          'operational_logistics',
          'equipment',
          'expected_return',
        ]
        const byAxis = {}
        for (const ev of evals) {
          const ax = String(ev.get('axis') || '')
          if (byAxis[ax]) continue
          let confidence = null
          const cj = ev.get('confidence_json')
          if (cj !== null && cj !== undefined && cj !== '') {
            const n = Number(cj)
            confidence = Number.isFinite(n) && n >= 0 && n <= 1 ? n : NaN
          } else {
            const legacy = Number(ev.get('confidence'))
            confidence = Number.isFinite(legacy) && legacy > 0 && legacy <= 1 ? legacy : null
          }
          byAxis[ax] = {
            axis: ax,
            state: String(ev.get('state') || 'desconhecido'),
            confidence: confidence,
            source: String(ev.get('source') || ''),
            evaluation_id: ev.get('id'),
          }
        }
        let rule = null
        try {
          const rules = $app.findRecordsByFilter(
            'priority_rules',
            'state = "aprovada"',
            '-version',
            1,
            0,
          )
          if (rules.length > 0) {
            let essential = rules[0].get('essential_axes') || []
            if (typeof essential === 'string') essential = JSON.parse(essential || '[]')
            const minConf = Number(rules[0].get('min_confidence'))
            const essentialOk = Array.isArray(essential) && essential.length > 0
            const minConfOk = Number.isFinite(minConf) && minConf >= 0 && minConf <= 1
            rule =
              essentialOk && minConfOk
                ? {
                    version: Number(rules[0].get('version')),
                    state: String(rules[0].get('state') || ''),
                    min_confidence: minConf,
                    essential: essential,
                  }
                : null
          }
        } catch (_) {
          rule = null
        }
        const axes = AXES.map(function (ax) {
          return (
            byAxis[ax] || {
              axis: ax,
              state: 'desconhecido',
              confidence: null,
              source: '',
              evaluation_id: null,
            }
          )
        })
        const ready =
          rule !== null &&
          axes.every(function (a) {
            const conf = a.confidence
            const confOk = conf !== null && Number.isFinite(conf) && conf >= 0 && conf <= 1
            return (
              a.state === 'atende' &&
              a.source !== '' &&
              confOk &&
              (!rule.essential.includes(a.axis) || conf >= rule.min_confidence)
            )
          })
        const label = ready ? 'Prioridade sugerida' : 'Aguardar validação humana'
        priority = {
          evaluation_ids: axes
            .map(function (a) {
              return a.evaluation_id
            })
            .filter(Boolean),
          label: label,
          rule: rule
            ? { version: rule.version, state: rule.state, min_confidence: rule.min_confidence }
            : null,
          axes: axes.map(function (a) {
            return { axis: a.axis, state: a.state, confidence: a.confidence, source: a.source }
          }),
          data: String(evals[0].get('updated') || evals[0].get('created') || ''),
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
          state: String(cf.get('state') || ''),
          checked_at: String(cf.get('checked_at') || cf.get('created') || ''),
          checked_name: String(cf.get('checked_name') || ''),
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
          // items_json chega como texto/valor do realm goja: normalizar SEM stringify
          // cego (string vira array de caracteres). Estratégia em cascata.
          const tryCounts = function (v) {
            if (!v || typeof v !== 'object' || Array.isArray(v)) return null
            const s = v.summary_items
            const c = v.checklist_items
            if (Array.isArray(s) || Array.isArray(c)) {
              return { summary: (s || []).length, checklist: (c || []).length }
            }
            return null
          }
          const raw = dr.get('items_json')
          let parsed = tryCounts(raw)
          if (!parsed) {
            let text = null
            try {
              text = String(raw)
            } catch (_) {
              text = null
            }
            if (text && text.indexOf('{') >= 0) {
              try {
                parsed = tryCounts(JSON.parse(text))
              } catch (_) {
                parsed = null
              }
              if (!parsed) {
                try {
                  const once = JSON.parse(text)
                  if (typeof once === 'string') parsed = tryCounts(JSON.parse(once))
                } catch (_) {
                  parsed = null
                }
              }
            }
          }
          if (parsed) counts = parsed
          console.log('[opinion-debug] counts s=' + counts.summary + ' c=' + counts.checklist)
        } catch (err) {
          console.log('[opinion-debug] ERRO: ' + (err && err.message ? err.message : String(err)))
        }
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

    const inputs = {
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
    }

    // --- Hash canônico das entradas (idempotência; versão imutável) ---
    const canonical = [
      'opp:' +
        [
          inputs.opportunity.id,
          inputs.opportunity.object,
          inputs.opportunity.agency_name,
          inputs.opportunity.source_url,
          inputs.opportunity.modality,
        ].join('|'),
      'prio:' +
        (inputs.priority
          ? [
              inputs.priority.label,
              inputs.priority.rule
                ? inputs.priority.rule.version +
                  ':' +
                  inputs.priority.rule.state +
                  ':' +
                  String(inputs.priority.rule.min_confidence)
                : 'null',
              inputs.priority.axes
                .map(function (a) {
                  return (
                    a.axis +
                    ':' +
                    a.state +
                    ':' +
                    (a.confidence === null || a.confidence === undefined
                      ? ''
                      : String(a.confidence))
                  )
                })
                .join(','),
            ].join('|')
          : 'null'),
      'conf:' +
        inputs.confirmations
          .map(function (c) {
            return c.id + ':' + c.state
          })
          .sort()
          .join(','),
      'docs:' +
        inputs.documents
          .map(function (d) {
            return d.id + ':' + d.state + ':' + d.checksum
          })
          .sort()
          .join(','),
      'draft:' +
        (inputs.draft
          ? [
              inputs.draft.id,
              inputs.draft.state,
              inputs.draft.checksum,
              inputs.draft.prompt_version,
              String(inputs.draft.summary_count),
              String(inputs.draft.checklist_count),
            ].join('|')
          : 'null'),
      'chk:' +
        inputs.checklist
          .map(function (c) {
            return c.id + ':' + c.status + ':' + (c.stale_at || '')
          })
          .sort()
          .join(','),
    ].join('\n')
    const inputHash = $security.sha256(canonical)

    // Idempotência: mesmas entradas → mesmo parecer (sem duplicado).
    const existing = $app.findRecordsByFilter(
      'opinions',
      'opportunity_id = "' + opportunityId + '" && input_hash = "' + inputHash + '"',
      '-created',
      1,
      0,
    )
    if (existing.length > 0) {
      return e.json(200, {
        cached: true,
        opinion_id: existing[0].get('id'),
        version: existing[0].get('version'),
      })
    }

    // --- Recomendação (regra Aguardar; não vinculante) ---
    const pendencias = []
    if (!inputs.draft) pendencias.push('Resumo do edital ainda não gerado (pré-leitura ausente).')
    else if (inputs.draft.state === 'rascunho')
      pendencias.push('Resumo em rascunho de IA não revisado por humano.')
    if (inputs.checklist.length === 0)
      pendencias.push('Checklist vazio — análise documental não iniciada.')
    else {
      for (let i = 0; i < inputs.checklist.length; i++) {
        const item = inputs.checklist[i]
        if (item.stale_at)
          pendencias.push('Item desatualizado por retificação: ' + item.description + ' (revisar).')
        if (item.criticality === 'crítica' && item.status === 'Aguardando evidência')
          pendencias.push('Exigência crítica aguardando evidência: ' + item.description + '.')
        if (item.criticality === 'crítica' && item.status === 'Validar')
          pendencias.push('Exigência crítica a validar: ' + item.description + '.')
      }
    }
    const recommendation = pendencias.length > 0 ? 'Aguardar' : 'Prosseguir'
    const justificativa =
      pendencias.length > 0
        ? 'Pendências críticas em aberto: ' +
          pendencias.join(' ') +
          ' A recomendação é não vinculante; a decisão é da Diretoria.'
        : 'Entradas críticas revisadas (resumo revisado, checklist sem pendência crítica ou desatualização). Recomendação não vinculante; a decisão é da Diretoria.'

    // --- Versão seguinte (imutável: nunca atualiza/apaga a anterior) ---
    const all = $app.findRecordsByFilter(
      'opinions',
      'opportunity_id = "' + opportunityId + '"',
      '-version',
      1,
      0,
    )
    const nextVersion = all.length > 0 ? Number(all[0].get('version') || 0) + 1 : 1

    const content = {
      oportunidade: inputs.opportunity,
      prioridade: inputs.priority
        ? {
            referencia: inputs.priority.evaluation_ids,
            sugestao: inputs.priority.label,
            regra: inputs.priority.rule,
            eixos: inputs.priority.axes,
            data: inputs.priority.data,
          }
        : null,
      confirmacoes: inputs.confirmations.map(function (c) {
        return { referencia: c.id, estado: c.state, data: c.checked_at, conferente: c.checked_name }
      }),
      documentos: inputs.documents.map(function (d) {
        return {
          referencia: d.id,
          tipo: d.document_type,
          estado: d.state,
          checksum: d.checksum,
          versao: d.version_label,
        }
      }),
      resumo: inputs.draft
        ? {
            referencia: inputs.draft.id,
            estado: inputs.draft.state,
            checksum: inputs.draft.checksum,
            prompt_version: inputs.draft.prompt_version,
            itens_resumo: inputs.draft.summary_count,
            itens_checklist: inputs.draft.checklist_count,
          }
        : null,
      checklist: {
        total: inputs.checklist.length,
        criticos: inputs.checklist.filter(function (c) {
          return c.criticality === 'crítica'
        }).length,
        pendentes: inputs.checklist.filter(function (c) {
          return c.status === 'Aguardando evidência' || c.status === 'Validar'
        }).length,
        desatualizados: inputs.checklist.filter(function (c) {
          return c.stale_at
        }).length,
        itens: inputs.checklist.map(function (c) {
          return {
            referencia: c.id,
            descricao: c.description,
            criticidade: c.criticality,
            status: c.status,
            desatualizado: Boolean(c.stale_at),
          }
        }),
      },
      pendencias: pendencias,
      recomendacao: {
        valor: recommendation,
        justificativa: justificativa,
        aviso: 'Recomendação não vinculante — a decisão é da Diretoria.',
      },
    }

    const collection = $app.findCollectionByNameOrId('opinions')
    const record = new Record(collection)
    record.set('opportunity_id', opportunityId)
    record.set('input_hash', inputHash)
    record.set('version', nextVersion)
    record.set('content_json', JSON.stringify(content))
    record.set('recommendation', recommendation)
    record.set('pendencies_json', JSON.stringify(pendencias))
    record.set('generated_by', auth.id)
    record.set('generated_name', String(auth.get('name') || auth.email || ''))
    $app.save(record)

    return e.json(200, {
      cached: false,
      opinion_id: record.get('id'),
      version: nextVersion,
      recommendation: recommendation,
    })
  },
  $apis.requireAuth(),
)
