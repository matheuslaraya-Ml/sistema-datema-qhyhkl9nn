// SPEC-F1-004 task 0447d729 — promoção do rascunho ao checklist (CA-1-14).
// Rota manual: POST /backend/v1/checklist/promote { opportunity_id, draft_id }.
// Humano (comercial/engenharia) promove checklist_items do rascunho; dedupe por
// descrição; rascunho desatualizado é rejeitado (RN-18); IA nunca escreve aqui.
routerAdd(
  'POST',
  '/backend/v1/checklist/promote',
  (e) => {
    const auth = e.auth
    if (!auth) throw new UnauthorizedError('Autenticação obrigatória.')
    const role = String(auth.get('role') || '')
    if (role !== 'comercial_licitacoes' && role !== 'engenharia') {
      throw new ForbiddenError('Somente Comercial/Licitações e Engenharia promovem rascunhos.')
    }

    const body = e.requestInfo().body || {}
    const opportunityId = String(body.opportunity_id || '')
    const draftId = String(body.draft_id || '')
    if (!opportunityId || !draftId) throw new BadRequestError('Informe opportunity_id e draft_id.')

    let draft = null
    try {
      draft = $app.findRecordById('pre_reading_drafts', draftId)
    } catch (_) {
      throw new BadRequestError('Rascunho não encontrado.')
    }
    if (String(draft.get('opportunity_id')) !== opportunityId) {
      throw new BadRequestError('Rascunho não pertence à oportunidade.')
    }
    if (String(draft.get('state')) === 'desatualizado') {
      throw new BadRequestError('Rascunho desatualizado — gere novamente (RN-18).')
    }

    // items_json via SQL cru: o campo JSON decodificado pelo record vem de outro
    // realm no goja (JSON.stringify falha nele) — do SQLite sai o TEXTO JSON.
    const rows = $app
      .db()
      .newQuery('SELECT items_json FROM pre_reading_drafts WHERE id = {:id}')
      .bind({ id: draftId })
      .all()
    const rawJson = rows && rows.length > 0 ? String(rows[0].items_json || '') : ''
    let items = null
    try {
      items = JSON.parse(rawJson || '{}')
    } catch (_) {
      throw new BadRequestError('Rascunho ilegível.')
    }
    const checklistRaw = items && items.checklist_items
    if (!checklistRaw || typeof checklistRaw.length !== 'number') {
      throw new BadRequestError('Rascunho sem checklist_items.')
    }

    const existing = $app.findRecordsByFilter(
      'checklist_items',
      'opportunity_id = "' + opportunityId + '"',
      '',
      250,
      0,
    )
    const existingKeys = new Set(
      existing.map((r) =>
        String(r.get('description') || '')
          .trim()
          .toLowerCase(),
      ),
    )

    const collection = $app.findCollectionByNameOrId('checklist_items')
    const created = []
    for (let i = 0; i < checklistRaw.length; i++) {
      const raw = checklistRaw[i]
      if (!raw || typeof raw !== 'object') continue
      const description = String(raw.description || '').trim()
      if (!description) continue
      const key = description.toLowerCase()
      if (existingKeys.has(key)) continue
      existingKeys.add(key)
      const CHECKLIST_STATUSES = [
        'Conforme',
        'Alerta de ajuste',
        'Impeditivo potencial',
        'Não aplicável',
        'Aguardando evidência',
        'Validar',
      ]
      let status = String(raw.status || 'Validar')
      if (!CHECKLIST_STATUSES.includes(status)) status = 'Validar'
      if (['Conforme', 'Não aplicável', 'Impeditivo potencial'].includes(status)) status = 'Validar'
      const record = new Record(collection)
      record.set('opportunity_id', opportunityId)
      record.set('category', String(raw.category || ''))
      record.set('description', description)
      record.set(
        'criticality',
        String(raw.criticality || 'normal') === 'crítica' ? 'crítica' : 'normal',
      )
      record.set('status', status)
      record.set('source_document_id', raw.source_document_id ? String(raw.source_document_id) : '')
      record.set('locator', raw.locator ? String(raw.locator) : '')
      record.set('document_checksum', String(draft.get('document_checksum') || ''))
      record.set('confidence_json', Number(raw.confidence || 0))
      record.set('owner', '')
      record.set('justification', String(raw.justification || 'Promovido do rascunho de IA'))
      record.set('last_validated_by_name', String(auth.get('name') || auth.email || ''))
      record.set('last_validated_at', new Date().toISOString())
      record.set('version', 1)
      record.set('created_by', auth.id)
      record.set('created_name', String(auth.get('name') || auth.email || ''))
      $app.save(record)
      created.push(record.get('id'))
    }

    return e.json(200, { created: created.length, ids: created })
  },
  $apis.requireAuth(),
)
