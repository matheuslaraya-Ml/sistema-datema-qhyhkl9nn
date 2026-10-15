// Motor puro do resumo rastreável — espelho do arquivo local (TDD 16/16).
// RN-15: afirmação sem fonte/localizador é rejeitada; pendência explícita com confidence 0.
// RN-16/17/18/19/19B conforme SPEC-F1-004 task 24bf2a2d.
export const CATEGORIES = [
  'identificação',
  'datas',
  'técnica',
  'financeira',
  'operacional_logística',
  'equipamentos',
  'habilitação_participação',
  'riscos',
  'documentos_ausentes',
  'próxima_ação',
] as const

export type Category = (typeof CATEGORIES)[number]

export const CHECKLIST_STATUSES = [
  'Conforme',
  'Alerta de ajuste',
  'Impeditivo potencial',
  'Não aplicável',
  'Aguardando evidência',
  'Validar',
] as const

export type ChecklistStatus = (typeof CHECKLIST_STATUSES)[number]

const CONCLUSIVE_STATUSES: string[] = ['Conforme', 'Não aplicável', 'Impeditivo potencial']
const SUMMARY_STATES = ['sugerido', 'validar', 'não localizado'] as const
const MAX_STRING = 2000
const MAX_ITEMS = 100

export interface SummaryItem {
  category: string
  statement: string
  source_document_id: string | null
  locator: string | null
  state: string
  confidence: number
}

export interface ChecklistItem {
  category: string
  description: string
  criticality: string
  status: string
  source_document_id: string | null
  locator: string | null
  confidence: number
  justification: string
}

export interface PreReadingOutput {
  document_checksum: string
  prompt_version: string
  summary_items: SummaryItem[]
  checklist_items: ChecklistItem[]
}

export type ValidationResult = { ok: true; value: PreReadingOutput } | { ok: false; error: string }

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function checkKeys(obj: Record<string, unknown>, allowed: string[]): string | null {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) return `campo extra: ${key}`
  }
  return null
}

function checkString(value: unknown, label: string, max = MAX_STRING): string | null {
  if (typeof value !== 'string') return `${label} deve ser texto`
  if (value.length > max) return `${label} excede ${max} caracteres`
  return null
}

export function validateLocator(
  locator: string | null,
  docId: string | null,
  docs: { id: string }[],
  locatorMap: Record<string, string[]> | null,
): boolean {
  if (!docId) return locator === null
  const doc = docs.find((d) => d.id === docId)
  if (!doc) return false
  if (!locator) return false
  if (!locatorMap) return true
  const allowed = locatorMap[docId]
  if (!allowed) return false
  return allowed.some((candidate) => locator.includes(candidate))
}

export function validatePreReadingOutput(
  output: unknown,
  docs: { id: string }[],
  locatorMap?: Record<string, string[]> | null,
): ValidationResult {
  if (!isPlainObject(output)) return { ok: false, error: 'saída deve ser objeto' }
  const root = output as Record<string, unknown>
  const rootKeys = ['document_checksum', 'prompt_version', 'summary_items', 'checklist_items']
  const extraRoot = checkKeys(root, rootKeys)
  if (extraRoot) return { ok: false, error: extraRoot }

  const checksum = root.document_checksum
  const promptVersion = root.prompt_version
  if (typeof checksum !== 'string' || !checksum)
    return { ok: false, error: 'document_checksum obrigatório' }
  const pvErr = checkString(promptVersion, 'prompt_version', 100)
  if (pvErr) return { ok: false, error: pvErr }

  const summaryRaw = root.summary_items
  const checklistRaw = root.checklist_items
  if (!Array.isArray(summaryRaw) || !Array.isArray(checklistRaw)) {
    return { ok: false, error: 'summary_items e checklist_items obrigatórios' }
  }
  if (summaryRaw.length > MAX_ITEMS) return { ok: false, error: 'summary_items excede 100 itens' }
  if (checklistRaw.length > MAX_ITEMS)
    return { ok: false, error: 'checklist_items excede 100 itens' }

  const summaryItems: SummaryItem[] = []
  for (const raw of summaryRaw) {
    if (!isPlainObject(raw)) return { ok: false, error: 'summary_item deve ser objeto' }
    const item = raw as Record<string, unknown>
    const allowed = [
      'category',
      'statement',
      'source_document_id',
      'locator',
      'state',
      'confidence',
    ]
    const extra = checkKeys(item, allowed)
    if (extra) return { ok: false, error: extra }
    if (!CATEGORIES.includes(item.category as Category)) {
      return { ok: false, error: `categoria inválida: ${String(item.category)}` }
    }
    const stErr = checkString(item.statement, 'statement')
    if (stErr) return { ok: false, error: stErr }
    const state = String(item.state ?? '')
    if (!(SUMMARY_STATES as readonly string[]).includes(state)) {
      return { ok: false, error: `state inválido: ${state}` }
    }
    const confidence = Number(item.confidence)
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      return { ok: false, error: 'confidence deve estar entre 0 e 1' }
    }
    const docId = item.source_document_id === null ? null : String(item.source_document_id ?? '')
    const locator = item.locator === null ? null : String(item.locator ?? '')
    const isPending = state === 'não localizado'
    if (isPending) {
      if (confidence !== 0) return { ok: false, error: 'pendência exige confidence 0' }
      if (docId !== null || locator !== null)
        return { ok: false, error: 'pendência não leva fonte' }
    } else {
      if (!docId || !locator) {
        return {
          ok: false,
          error: 'afirmação com estado ' + state + ' exige fonte e localizador (RN-15)',
        }
      }
      if (!validateLocator(locator, docId, docs, locatorMap ?? null)) {
        return { ok: false, error: 'citação não resolve (RN-19B)' }
      }
    }
    summaryItems.push({
      category: String(item.category),
      statement: String(item.statement),
      source_document_id: docId,
      locator,
      state,
      confidence,
    })
  }

  const checklistItems: ChecklistItem[] = []
  for (const raw of checklistRaw) {
    if (!isPlainObject(raw)) return { ok: false, error: 'checklist_item deve ser objeto' }
    const item = raw as Record<string, unknown>
    const allowed = [
      'category',
      'description',
      'criticality',
      'status',
      'source_document_id',
      'locator',
      'confidence',
      'justification',
    ]
    const extra = checkKeys(item, allowed)
    if (extra) return { ok: false, error: extra }
    if (!CATEGORIES.includes(item.category as Category)) {
      return { ok: false, error: `categoria inválida: ${String(item.category)}` }
    }
    const descErr = checkString(item.description, 'description')
    if (descErr) return { ok: false, error: descErr }
    const justErr = checkString(item.justification, 'justification')
    if (justErr) return { ok: false, error: justErr }
    const criticality = String(item.criticality ?? '')
    if (!['normal', 'crítica'].includes(criticality))
      return { ok: false, error: 'criticality inválida' }
    let status = String(item.status ?? '')
    if (!(CHECKLIST_STATUSES as readonly string[]).includes(status)) {
      return { ok: false, error: `status inválido: ${status}` }
    }
    if (CONCLUSIVE_STATUSES.includes(status)) status = 'Validar'
    const confidence = Number(item.confidence)
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      return { ok: false, error: 'confidence deve estar entre 0 e 1' }
    }
    const docId = item.source_document_id === null ? null : String(item.source_document_id ?? '')
    const locator = item.locator === null ? null : String(item.locator ?? '')
    if (status === 'Aguardando evidência' || status === 'Validar') {
      if (!docId && !locator && !String(item.justification ?? '').trim()) {
        return { ok: false, error: 'item sem fonte exige justificativa explícita' }
      }
    }
    if (docId && !validateLocator(locator, docId, docs, locatorMap ?? null)) {
      return { ok: false, error: 'citação não resolve (RN-19B)' }
    }
    checklistItems.push({
      category: String(item.category),
      description: String(item.description),
      criticality,
      status,
      source_document_id: docId,
      locator,
      confidence,
      justification: String(item.justification ?? ''),
    })
  }

  return {
    ok: true,
    value: {
      document_checksum: checksum,
      prompt_version: String(promptVersion),
      summary_items: summaryItems,
      checklist_items: checklistItems,
    },
  }
}

export function isConclusive(status: string): boolean {
  return CONCLUSIVE_STATUSES.includes(status)
}
