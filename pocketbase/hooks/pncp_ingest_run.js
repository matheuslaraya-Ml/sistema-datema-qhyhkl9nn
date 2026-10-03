// SPEC-F1-001 (task 876eca25) — rota manual de ingestão PNCP (disparo imediato para
// teste/reprocesso). Autenticada; papel comercial_licitacoes ou superuser.
// Mesmas regras do cron: sem config ativa/modalidades, responde que não inicia.
// Runtime goja: toda a lógica inline no callback.
routerAdd(
  'POST',
  '/backend/v1/pncp-ingest/run',
  (e) => {
    const auth = e.auth
    if (!auth) return e.json(403, { error: 'autenticação obrigatória' })
    const role = auth.get('role') || ''
    if (role !== 'comercial_licitacoes') {
      return e.json(403, { error: 'papel insuficiente' })
    }

    const config = (() => {
      try {
        return $app.findFirstRecordByData('ingestion_config', 'enabled', true)
      } catch (_) {
        return null
      }
    })()
    if (!config) {
      return e.json(409, { error: 'ingestão inativa: nenhuma configuração ativa', started: false })
    }
    let modalities
    try {
      modalities = JSON.parse(config.getString('modalities') || '[]')
    } catch (_) {
      modalities = []
    }
    if (!Array.isArray(modalities) || modalities.length === 0) {
      return e.json(409, {
        error: 'ingestão inativa: nenhuma modalidade configurada',
        started: false,
      })
    }

    const maxPages = config.getInt('max_pages_per_modality') || 200
    const lastComplete = config.getDateTime('last_complete_capture_at')?.string() || null
    const initialStart = config.getDateTime('initial_period_start')?.string() || null

    const fmt = (d) => {
      const y = d.getUTCFullYear()
      const m = String(d.getUTCMonth() + 1).padStart(2, '0')
      const day = String(d.getUTCDate()).padStart(2, '0')
      return `${y}${m}${day}`
    }
    const now = new Date()
    let start
    if (lastComplete) {
      start = new Date(lastComplete)
      start.setUTCDate(start.getUTCDate() - 2)
    } else if (initialStart) {
      start = new Date(initialStart)
    } else {
      return e.json(409, {
        error: 'ingestão inativa: período inicial não configurado',
        started: false,
      })
    }
    const dataInicial = fmt(start)
    const dataFinal = fmt(now)

    const summary = []
    for (const modalityCode of modalities) {
      let page = 1
      let totalPages = null
      let complete = true
      let created = 0
      let updated = 0

      while (totalPages === null || page <= totalPages) {
        if (page > maxPages) {
          complete = false
          break
        }
        const url =
          `https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao` +
          `?dataInicial=${dataInicial}&dataFinal=${dataFinal}` +
          `&codigoModalidadeContratacao=${modalityCode}&pagina=${page}&tamanhoPagina=50`

        let res = null
        let parsed = null
        let attempt = 0
        while (attempt < 3) {
          try {
            res = $http.send({ url, method: 'GET', timeout: 30 })
          } catch (err) {
            res = null
          }
          const st = res ? res.statusCode : undefined
          if (res && st >= 200 && st < 300) {
            try {
              parsed = res.json
            } catch (_) {
              parsed = null
            }
            break
          }
          const kind = (() => {
            if (!res) return 'retry'
            if (st >= 500) return 'retry'
            if (st >= 400) return 'permanent'
            return 'retry'
          })()
          if (kind === 'permanent') break
          attempt++
          if (attempt < 3) {
            const sleepMs = attempt === 1 ? 1000 : 2000
            const t0 = Date.now()
            while (Date.now() - t0 < sleepMs) {}
          }
        }

        const status = res ? res.statusCode : undefined
        if (!res || status < 200 || status >= 300 || !parsed || !Array.isArray(parsed.data)) {
          const fail = new Record($app.findCollectionByNameOrId('source_events'))
          fail.set('event_type', 'PNCP_FAIL')
          fail.set('source_url', url)
          fail.set(
            'detail',
            `status=${status ?? 'transport'};page=${page};window=${dataInicial}-${dataFinal};modality=${modalityCode}`,
          )
          $app.save(fail)
          complete = false
          break
        }

        totalPages = parsed.totalPaginas || 1
        for (const item of parsed.data) {
          if (!item || !item.numeroControlePNCP) continue
          const isoOrNull = (v) => {
            if (!v || typeof v !== 'string') return null
            const d = new Date(v)
            return isNaN(d.getTime()) ? null : d.toISOString().replace('Z', '')
          }
          const numOrNull = (v) => {
            const n = Number(v)
            return v === null || v === undefined || v === '' || isNaN(n) ? null : n
          }
          const strOrNull = (v, max) => {
            if (v === null || v === undefined) return null
            const s = String(v).trim()
            if (!s) return null
            return max ? s.slice(0, max) : s
          }
          const orgao = item.orgaoEntidade || {}
          const unidade = item.unidadeOrgao || {}
          const cnpj = strOrNull(orgao.cnpj, 20)
          const mapped = {
            pncp_control_number: strOrNull(item.numeroControlePNCP, 100),
            source_type: 'PNCP',
            source_url:
              cnpj && item.anoCompra && item.sequencialCompra
                ? `https://pncp.gov.br/app/editais/${cnpj}/${item.anoCompra}/${item.sequencialCompra}`
                : strOrNull(item.linkSistemaOrigem, 2000) || 'https://pncp.gov.br/app/editais',
            process_number: strOrNull(item.processo, 200),
            public_identifier: strOrNull(item.numeroCompra, 200),
            agency_name: strOrNull(orgao.razaoSocial, 500) || '',
            object: strOrNull(item.objetoCompra, 5000) || '',
            modality: strOrNull(item.modalidadeNome, 200),
            municipality: strOrNull(unidade.municipioNome, 200),
            state: strOrNull(unidade.ufSigla, 2),
            published_at: isoOrNull(item.dataPublicacaoPncp),
            opening_at: isoOrNull(item.dataAberturaProposta),
            last_source_update_at: isoOrNull(item.dataAtualizacaoGlobal || item.dataAtualizacao),
            reference_value: numOrNull(item.valorTotalEstimado),
          }

          let existing = null
          try {
            existing = $app.findFirstRecordByData(
              'opportunities',
              'pncp_control_number',
              mapped.pncp_control_number,
            )
          } catch (_) {}
          if (existing) {
            let changed = false
            for (const f of [
              'source_url',
              'process_number',
              'public_identifier',
              'agency_name',
              'object',
              'modality',
              'municipality',
              'state',
              'published_at',
              'opening_at',
              'last_source_update_at',
              'reference_value',
            ]) {
              const nv = mapped[f] ?? null
              const ov = existing.get(f)
              const ovNorm = ov === undefined || ov === '' ? null : ov
              if (nv !== null && String(nv) !== String(ovNorm)) {
                existing.set(f, nv)
                changed = true
              }
            }
            if (changed) {
              $app.save(existing)
              updated++
            }
            const ev = new Record($app.findCollectionByNameOrId('source_events'))
            ev.set('opportunity_id', existing.id)
            ev.set('event_type', 'PNCP_UPSERT')
            ev.set('source_url', mapped.source_url)
            ev.set(
              'detail',
              `upsert;control=${mapped.pncp_control_number};changed=${changed ? 1 : 0}`,
            )
            $app.save(ev)
          } else {
            const opp = new Record($app.findCollectionByNameOrId('opportunities'))
            for (const f of Object.keys(mapped)) {
              opp.set(f, mapped[f] ?? null)
            }
            opp.set('status', 'Nova')
            $app.save(opp)
            created++
            const ev = new Record($app.findCollectionByNameOrId('source_events'))
            ev.set('opportunity_id', opp.id)
            ev.set('event_type', 'PNCP_UPSERT')
            ev.set('source_url', mapped.source_url)
            ev.set('detail', `create;control=${mapped.pncp_control_number}`)
            $app.save(ev)
          }
        }
        page++
      }

      if (complete) {
        config.set('last_complete_capture_at', new Date().toISOString().replace('Z', ''))
        $app.save(config)
        const log = new Record($app.findCollectionByNameOrId('source_events'))
        log.set('event_type', 'PNCP_UPSERT')
        log.set('source_url', `pncp://modality/${modalityCode}`)
        log.set(
          'detail',
          `window-complete;window=${dataInicial}-${dataFinal};created=${created};updated=${updated};pages=${page - 1}`,
        )
        $app.save(log)
      }
      summary.push({ modality: modalityCode, complete, created, updated, pages: page - 1 })
    }

    return e.json(200, { started: true, window: { dataInicial, dataFinal }, summary })
  },
  $apis.requireAuth(),
)
