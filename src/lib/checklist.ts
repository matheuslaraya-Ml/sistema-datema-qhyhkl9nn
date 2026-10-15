// SPEC-F1-004 task 0447d729 — motor puro do checklist revisável (client-side).
// Catálogos, validação de edição (CA-1-14), promoção do rascunho (dedupe, RN-18/19).
export const CHECKLIST_STATUSES = [
  'Conforme',
  'Alerta de ajuste',
  'Impeditivo potencial',
  'Não aplicável',
  'Aguardando evidência',
  'Validar',
] as const

export const CONCLUSIVE_STATUSES = ['Conforme', 'Não aplicável', 'Impeditivo potencial'] as const

export interface DraftChecklistItem {
  category: string
  description: string
  criticality: string
  status: string
  source_document_id: string | null
  locator: string | null
  confidence: number
  justification: string
}

export function promoteDraftItems(
  draft: { opportunity_id: string; document_checksum: string; state: string; items_json: unknown },
  existingDescriptions: string[],
): { ok: boolean; items?: DraftChecklistItem[]; error?: string } {
  if (draft.state === 'desatualizado')
    return { ok: false, error: 'Rascunho desatualizado — gere novamente (RN-18).' }
  let parsed: { checklist_items?: unknown } | null = null
  try {
    parsed =
      typeof draft.items_json === 'string'
        ? JSON.parse(draft.items_json || '{}')
        : (draft.items_json as { checklist_items?: unknown }) || null
  } catch {
    return { ok: false, error: 'Rascunho ilegível.' }
  }
  const rawList = parsed && parsed.checklist_items
  const list: unknown[] =
    rawList && typeof (rawList as { length?: unknown }).length === 'number'
      ? (rawList as unknown[])
      : []
  const existingKeys = new Set(existingDescriptions.map((d) => d.trim().toLowerCase()))
  const items: DraftChecklistItem[] = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const description = String(item.description || '').trim()
    if (!description) continue
    const key = description.toLowerCase()
    if (existingKeys.has(key)) continue
    existingKeys.add(key)
    let status = String(item.status || 'Validar')
    if (!(CHECKLIST_STATUSES as readonly string[]).includes(status)) status = 'Validar'
    if ((CONCLUSIVE_STATUSES as readonly string[]).includes(status)) status = 'Validar' // RN-19
    items.push({
      category: String(item.category || ''),
      description,
      criticality: String(item.criticality || 'normal') === 'crítica' ? 'crítica' : 'normal',
      status,
      source_document_id: item.source_document_id ? String(item.source_document_id) : '',
      locator: item.locator ? String(item.locator) : '',
      confidence: Number(item.confidence || 0),
      justification: String(item.justification || 'Promovido do rascunho de IA'),
    })
  }
  return { ok: true, items }
}
