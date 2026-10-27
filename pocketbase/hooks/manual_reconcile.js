// SPEC-F1-005 task 4a8daf25 — fallback manual e reconciliação (CA-1-25).
// Rota: POST /backend/v1/manual/reconcile { object, agency_name, source_url,
// pncp_control_number? } — registro manual idempotente por chave de negócio
// (pncp_control_number quando existir; senão object+agency_name+source_url).
// Registro repetido NUNCA cria duplicata: devolve a oportunidade existente.
// Rota: POST /backend/v1/backup/verify — conta órfãos/referências quebradas
// sem alterar nada (leitura apenas; restauração bloqueada se houver órfão).
routerAdd(
  'POST',
  '/backend/v1/manual/reconcile',
  (e) => {
    const auth = e.auth
    if (!auth) throw new UnauthorizedError('Autenticação obrigatória.')
    const role = String(auth.get('role') || '')
    if (role !== 'comercial_licitacoes' && role !== 'engenharia') {
      throw new ForbiddenError('Somente Comercial/Licitações e Engenharia registram manualmente.')
    }
    const body = e.requestInfo().body || {}
    const object = String(body.object || '').trim()
    const agencyName = String(body.agency_name || '').trim()
    const sourceUrl = String(body.source_url || '').trim()
    const pncp = String(body.pncp_control_number || '').trim()
    if (!object) throw new BadRequestError('Informe o objeto.')
    if (!agencyName) throw new BadRequestError('Informe o órgão.')
    if (!/^https?:\/\//i.test(sourceUrl))
      throw new BadRequestError('URL de origem inválida (use http/https).')

    // Chave de negócio: PNCP quando existir; senão object+agency+url.
    let filter
    if (pncp) {
      filter = 'pncp_control_number = "' + pncp + '"'
    } else {
      filter =
        'object = "' +
        object.replace(/"/g, '\\"') +
        '" && agency_name = "' +
        agencyName.replace(/"/g, '\\"') +
        '" && source_url = "' +
        sourceUrl.replace(/"/g, '\\"') +
        '"'
    }
    const existing = $app.findRecordsByFilter('opportunities', filter, '-created', 1, 0)
    if (existing.length > 0) {
      return e.json(200, {
        created: false,
        opportunity_id: existing[0].get('id'),
        reconciled: true,
        message: 'Registro já existia — reconciliado sem duplicar.',
      })
    }

    const collection = $app.findCollectionByNameOrId('opportunities')
    const record = new Record(collection)
    record.set('source_type', 'MANUAL')
    record.set('source_url', sourceUrl)
    record.set('agency_name', agencyName)
    record.set('object', object)
    if (pncp) record.set('pncp_control_number', pncp)
    record.set('status', 'Nova')
    $app.save(record)
    return e.json(200, { created: true, opportunity_id: record.get('id'), reconciled: true })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/backup/verify',
  (e) => {
    const auth = e.auth
    if (!auth) throw new UnauthorizedError('Autenticação obrigatória.')
    const role = String(auth.get('role') || '')
    if (role !== 'engenharia') {
      throw new ForbiddenError('Somente Engenharia verifica backup/restauração.')
    }
    // Leitura apenas: conta órfãos (decisions/opinions/documents sem oportunidade).
    const opps = $app.findRecordsByFilter('opportunities', 'id != ""', '-created', 100000, 0)
    const oppIds = {}
    for (const o of opps) oppIds[String(o.get('id'))] = true
    let orphans = 0
    const check = function (name) {
      try {
        const rows = $app.findRecordsByFilter(name, 'id != ""', '-created', 100000, 0)
        for (const r of rows) {
          if (!oppIds[String(r.get('opportunity_id'))]) orphans++
        }
      } catch (_) {}
    }
    check('decisions')
    check('opinions')
    check('documents')
    check('checklist_items')
    check('pre_reading_drafts')
    check('time_intervals')
    return e.json(200, { orphans: orphans, restorable: orphans === 0 })
  },
  $apis.requireAuth(),
)
