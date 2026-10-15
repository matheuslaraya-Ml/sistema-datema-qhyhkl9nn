// SPEC-F1-003 task 935234f1 — upload/vínculo de documento (CA-1-10 + recortes CA-1-11/12).
// Hook de REQUISIÇÃO em documents (lógica toda inline): valida papel, sanitiza o nome
// (RN-14 — caminho/control chars nunca vira caminho interno), valida extensão permitida
// e coerência com o tipo detectado pela assinatura no cliente, valida checksum (SHA-256
// hex) e URL de referência http/https (RN-14A). Deduplica por checksum (RN-11): cópia
// idêntica vira estado Duplicado SEM armazenar segunda cópia. Retificação (supersedes)
// marca o anterior como Superado e põe itens do inventário do mesmo tipo em Validar
// (CA-1-12/RN-12) — nada é apagado. Preenche uploaded_by/name/at do auth.
// Limite de 50 MiB é enforcement do campo file (maxSize na migração).
onRecordCreateRequest((e) => {
  const auth = e.auth
  if (!auth) {
    throw new UnauthorizedError('Autenticação obrigatória.')
  }
  const role = String(auth.get('role') || '')
  if (role !== 'comercial_licitacoes' && role !== 'engenharia') {
    throw new ForbiddenError('Somente Comercial/Licitações e Engenharia gerenciam documentos.')
  }

  const body = e.requestInfo().body || {}
  const record = e.record

  const opportunityId = String(body.opportunity_id ?? record.get('opportunity_id') ?? '')
  if (!opportunityId) {
    throw new BadRequestError('Oportunidade é obrigatória.')
  }
  try {
    $app.findRecordById('opportunities', opportunityId)
  } catch (_) {
    throw new BadRequestError('Oportunidade não encontrada.')
  }

  const types = [
    'aviso',
    'edital',
    'termo de referência/projeto básico',
    'planilha',
    'especificação técnica',
    'cronograma',
    'minuta',
    'matriz de riscos',
    'retificação',
    'esclarecimento',
    'ata',
    'anexo',
    'outro',
  ]
  const documentType = String(body.document_type ?? record.get('document_type') ?? '')
  if (types.indexOf(documentType) === -1) {
    throw new BadRequestError('Tipo de documento inválido.')
  }

  let originalName = String(body.original_name ?? '').replace(/\\/g, '/')
  originalName = (originalName.split('/').pop() || '').replace(/[\u0000-\u001f\u007f]/g, '').trim()

  const referenceUrl = String(body.reference_url ?? '').trim()
  if (referenceUrl) {
    let okUrl = false
    try {
      const parsed = new URL(referenceUrl)
      okUrl = parsed.protocol === 'http:' || parsed.protocol === 'https:'
    } catch (_) {
      okUrl = false
    }
    if (!okUrl) {
      throw new BadRequestError('URL de referência deve ser http/https.')
    }
  }

  const checksum = String(body.checksum ?? '')
    .trim()
    .toLowerCase()
  if (checksum && !/^[0-9a-f]{64}$/.test(checksum)) {
    throw new BadRequestError('Checksum inválido.')
  }

  const dot = originalName.toLowerCase().lastIndexOf('.')
  const ext = dot <= 0 ? '' : originalName.slice(dot)
  const binExt = { '.pdf': 'pdf', '.docx': 'zip', '.xlsx': 'zip' }
  const textExt = ['.csv', '.txt']
  const detected = String(body.detected_type ?? '')

  if (originalName) {
    if (!binExt[ext] && textExt.indexOf(ext) === -1) {
      throw new BadRequestError('Tipo de arquivo não permitido. Use PDF, DOCX, XLSX, CSV ou TXT.')
    }
    if (binExt[ext] && detected && detected !== binExt[ext]) {
      throw new BadRequestError('Extensão não corresponde ao conteúdo real do arquivo.')
    }
  } else if (!referenceUrl) {
    throw new BadRequestError('Informe o arquivo ou a URL de referência.')
  }

  let state = 'Localizado'
  let errorCode = ''
  if (checksum) {
    const existing = $app.findRecordsByFilter(
      'documents',
      'opportunity_id = "' +
        opportunityId +
        '" && checksum = "' +
        checksum +
        '" && state != "Duplicado"',
      '',
      1,
      0,
    )
    if (existing.length > 0) {
      state = 'Duplicado'
      errorCode = 'duplicate_checksum'
      record.set('file', null)
    }
  }
  if (
    state === 'Localizado' &&
    originalName &&
    textExt.indexOf(ext) !== -1 &&
    detected === 'desconhecido'
  ) {
    state = 'Ilegível'
    errorCode = 'unknown_signature'
  }

  const supersedesId = String(body.supersedes ?? '').trim()
  if (supersedesId) {
    let previous = null
    try {
      previous = $app.findRecordById('documents', supersedesId)
    } catch (_) {
      throw new BadRequestError('Documento anterior (supersedes) não encontrado.')
    }
    if (String(previous.get('opportunity_id')) !== opportunityId) {
      throw new BadRequestError('Retificação deve pertencer à mesma oportunidade.')
    }
    previous.set('state', 'Superado')
    $app.save(previous)
    const items = $app.findRecordsByFilter(
      'document_inventory',
      'opportunity_id = "' +
        opportunityId +
        '" && document_type = "' +
        String(previous.get('document_type')).replace(/"/g, '') +
        '"',
      '',
      50,
      0,
    )
    for (const item of items) {
      if (String(item.get('state')) === 'Localizado') {
        item.set('state', 'Validar')
        item.set('note', 'Retificação registrada; reconferência necessária (CA-1-12).')
        $app.save(item)
      }
    }
    // RN-18 no checklist: itens baseados no documento anterior ficam desatualizados
    // (aviso visível na ficha; decisão humana preservada — nada é rebaixado ou apagado).
    const previousChecksum = String(previous.get('checksum') || '')
    if (previousChecksum) {
      const staleItems = $app.findRecordsByFilter(
        'checklist_items',
        'opportunity_id = "' +
          opportunityId +
          '" && document_checksum = "' +
          previousChecksum +
          '"',
        '',
        250,
        0,
      )
      const staleAt = new Date().toISOString()
      for (const staleItem of staleItems) {
        staleItem.set('stale_at', staleAt)
        $app.save(staleItem)
      }
    }
    record.set('supersedes', supersedesId)
  }

  record.set('document_type', documentType)
  record.set('original_name', originalName)
  record.set('reference_url', referenceUrl)
  record.set('checksum', checksum)
  record.set('state', state)
  record.set('error_code', errorCode)
  record.set('version_label', String(body.version_label ?? '').trim())
  record.set('uploaded_by', auth.id)
  record.set('uploaded_name', String(auth.get('name') || auth.email || ''))
  record.set('uploaded_at', new Date().toISOString().replace('Z', ''))

  return e.next()
}, 'documents')
