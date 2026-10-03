// SPEC-F1-001 (task 876eca25) — ingestão PNCP: lógica pura testável (mapeamento,
// idempotência por fingerprint, classificação de falhas, cálculo de janela).
// Os hooks server-side (cron + rota manual) usam estas mesmas regras, reimplementadas
// inline no hook (runtime goja não compartilha módulos).

// Mapeia um item do PNCP para o contrato local (SPEC-F1-001).
// Campo ausente/inválido → null (nunca valor padrão enganoso — RN-02).
export function mapPncpItem(item) {
  if (!item || !item.numeroControlePNCP) return null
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
  const ano = item.anoCompra
  const sequencial = item.sequencialCompra
  let sourceUrl = null
  if (cnpj && ano && sequencial) {
    sourceUrl = `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${sequencial}`
  }
  return {
    pncp_control_number: strOrNull(item.numeroControlePNCP, 100),
    source_type: 'PNCP',
    source_url:
      sourceUrl || strOrNull(item.linkSistemaOrigem, 2000) || 'https://pncp.gov.br/app/editais',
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
    status: 'Nova',
  }
}

// Campos que a fonte pode atualizar no upsert (nunca owner/status — correção humana).
export const SOURCE_FIELDS = [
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
]

// Fingerprint do item para detectar atualização real (evita upsert idêntico).
export function sourceFingerprint(mapped) {
  return JSON.stringify(SOURCE_FIELDS.map((f) => mapped[f] ?? null))
}

// Classificação de falha: 'retry' (backoff 1s/2s) | 'permanent' (sem retry) | 'incomplete'.
export function classifyFailure(statusCode, parseOk) {
  if (!parseOk) return 'incomplete' // JSON inválido / página parcial
  if (statusCode === undefined || statusCode === null) return 'retry' // transport error
  if (statusCode >= 500) return 'retry'
  if (statusCode >= 400) return 'permanent' // 4xx não se repete
  return null
}

// Janela de captura: última captura completa − 2 dias até hoje (America/Sao_Paulo = UTC-3).
// Formato yyyyMMdd exigido pela API.
export function captureWindow(lastCompleteAt, initialPeriodStart, todayUtc) {
  const today = todayUtc ? new Date(todayUtc) : new Date()
  const fmt = (d) => {
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    const day = String(d.getUTCDate()).padStart(2, '0')
    return `${y}${m}${day}`
  }
  let start
  if (lastCompleteAt) {
    start = new Date(lastCompleteAt)
    start.setUTCDate(start.getUTCDate() - 2) // sobreposição de dois dias
  } else if (initialPeriodStart) {
    start = new Date(initialPeriodStart)
  } else {
    return null // sem configuração de período, não inicia
  }
  return { dataInicial: fmt(start), dataFinal: fmt(today) }
}
