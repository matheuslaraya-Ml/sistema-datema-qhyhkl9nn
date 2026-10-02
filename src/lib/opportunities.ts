// SPEC-F1-001 — contrato da ficha de oportunidade (espelha a coleção PocketBase).
// Campos nulos = desconhecidos e DEVEM ser exibidos como pendência, nunca como confirmação.

export type SourceType = 'PNCP' | 'MANUAL'

export interface Opportunity {
  id: string
  pncp_control_number: string | null
  source_type: SourceType
  source_url: string
  process_number: string | null
  public_identifier: string | null
  agency_name: string
  object: string
  modality: string | null
  municipality: string | null
  state: string | null
  published_at: string | null
  opening_at: string | null
  last_source_update_at: string | null
  question_deadline_at: string | null
  challenge_deadline_at: string | null
  visit_deadline_at: string | null
  execution_regime: string | null
  execution_term: string | null
  reference_value: number | null
  source_confidence: number | null
  priority_reason: string | null
  last_official_check_at: string | null
  owner: string | null
  status: 'Nova'
  created: string
  updated: string
}

// Campos cuja ausência aparece como pendência na ficha (RN-02 / CA-1-04).
export const PENDING_FIELDS: { key: keyof Opportunity; label: string }[] = [
  { key: 'process_number', label: 'Número do processo' },
  { key: 'public_identifier', label: 'Identificador público (UASG)' },
  { key: 'modality', label: 'Modalidade' },
  { key: 'municipality', label: 'Município' },
  { key: 'state', label: 'UF' },
  { key: 'published_at', label: 'Data de publicação' },
  { key: 'opening_at', label: 'Data de abertura' },
  { key: 'question_deadline_at', label: 'Prazo de esclarecimentos' },
  { key: 'challenge_deadline_at', label: 'Prazo de impugnação/protocolo' },
  { key: 'visit_deadline_at', label: 'Prazo de visita' },
  { key: 'execution_regime', label: 'Regime de execução' },
  { key: 'execution_term', label: 'Prazo de execução' },
  { key: 'reference_value', label: 'Valor de referência' },
  { key: 'owner', label: 'Responsável' },
]

export function pendingFields(op: Opportunity): string[] {
  return PENDING_FIELDS.filter(
    ({ key }) => op[key] === null || op[key] === undefined || op[key] === '',
  ).map(({ label }) => label)
}

// RN-04A: link clicável somente para http/https; qualquer outro esquema vira texto inerte.
export function safeHref(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.toString()
    return null
  } catch {
    return null
  }
}
