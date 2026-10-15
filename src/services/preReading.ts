// SPEC-F1-004 task 24bf2a2d — serviço do resumo rastreável (client-side).
import pb from '@/lib/pocketbase/client'

export interface DraftRecord {
  id: string
  opportunity_id: string
  document_checksum: string
  prompt_version: string
  state: string
  items_json: string
  generation_error: string
  created_name: string
  created: string
  updated: string
}

export interface DraftItems {
  summary_items: Array<{
    category: string
    statement: string
    source_document_id: string | null
    locator: string | null
    state: string
    confidence: number
  }>
  checklist_items: Array<{
    category: string
    description: string
    criticality: string
    status: string
    source_document_id: string | null
    locator: string | null
    confidence: number
    justification: string
  }>
}

export async function loadDrafts(opportunityId: string): Promise<DraftRecord[]> {
  if (!opportunityId) return []
  const safeFilter = pb.filter('opportunity_id = {:id}', { id: opportunityId })
  return (await pb
    .collection('pre_reading_drafts')
    .getFullList({ filter: safeFilter, sort: '-created' })) as unknown as DraftRecord[]
}

export function parseItems(draft: DraftRecord): DraftItems | null {
  try {
    // O SDK do PocketBase pode devolver o campo JSON como string (para parsear)
    // ou já como objeto — aceitar os dois formatos.
    const raw = draft.items_json
    const parsed =
      typeof raw === 'string' ? JSON.parse(raw || '{}') : raw && typeof raw === 'object' ? raw : {}
    if (!parsed || !Array.isArray(parsed.summary_items) || !Array.isArray(parsed.checklist_items))
      return null
    return parsed as DraftItems
  } catch {
    return null
  }
}

export async function generateDraft(
  opportunityId: string,
  documentId: string,
): Promise<{ draft_id: string; cached: boolean }> {
  return (await pb.send('/backend/v1/pre-reading/generate', {
    method: 'POST',
    body: { opportunity_id: opportunityId, document_id: documentId },
  })) as unknown as { draft_id: string; cached: boolean }
}
