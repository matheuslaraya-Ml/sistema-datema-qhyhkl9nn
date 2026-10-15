// SPEC-F1-004 task 0447d729 — serviço do checklist revisável (client-side).
import pb from '@/lib/pocketbase/client'

export interface ChecklistRecord {
  id: string
  opportunity_id: string
  category: string
  description: string
  criticality: string
  status: string
  source_document_id: string
  locator: string
  document_checksum: string
  confidence_json: unknown
  owner: string
  deadline: string
  justification: string
  last_validated_by_name: string
  last_validated_at: string
  version: number
  stale_at: string
  created_name: string
  updated: string
}

export async function loadChecklist(opportunityId: string): Promise<ChecklistRecord[]> {
  if (!opportunityId) return []
  const safeFilter = pb.filter('opportunity_id = {:id}', { id: opportunityId })
  return (await pb.collection('checklist_items').getFullList({
    filter: safeFilter,
    sort: 'criticality,category,description',
  })) as unknown as ChecklistRecord[]
}

export async function loadAudit(entityId: string): Promise<unknown[]> {
  if (!entityId) return []
  const safeFilter = pb.filter("entity = 'checklist_item' && entity_id = {:id}", { id: entityId })
  return (await pb
    .collection('audit_events')
    .getFullList({ filter: safeFilter, sort: '-created' })) as unknown[]
}

export async function editChecklistItem(
  itemId: string,
  payload: {
    status?: string
    owner?: string | null
    deadline?: string | null
    justification: string
    version: number
  },
): Promise<ChecklistRecord> {
  return (await pb
    .collection('checklist_items')
    .update(itemId, payload)) as unknown as ChecklistRecord
}

export async function createChecklistItem(data: Record<string, unknown>): Promise<ChecklistRecord> {
  const record = pb.authStore.record as { name?: string; email?: string } | undefined
  const name = record?.name || record?.email || ''
  return (await pb.collection('checklist_items').create({
    ...data,
    created_name: name,
    last_validated_by_name: name,
  })) as unknown as ChecklistRecord
}
