// SPEC-F1-002 task e804fdce — histórico auditável das revisões (CA-1-08/RN-08).
import pb from '@/lib/pocketbase/client'

export interface AuditEntry {
  id: string
  entity: string
  entity_id: string
  action: string
  field_name: string
  old_value: string
  new_value: string
  justification: string
  actor_id: string
  actor_name: string
  created: string
}

export async function loadAuditTrail(evaluationIds: string[]): Promise<AuditEntry[]> {
  const result: AuditEntry[] = []
  const ids = evaluationIds.filter((id) => !!id)
  const batchSize = 20
  for (let start = 0; start < ids.length; start += batchSize) {
    const batch = ids.slice(start, start + batchSize)
    const placeholders = batch.map(
      (_, index) => `entity = 'priority_evaluation' && entity_id = {:id${index}}`,
    )
    const params = Object.fromEntries(batch.map((id, index) => [`id${index}`, id]))
    const safeFilter = pb.filter(placeholders.join(' || '), params)
    const records = (await pb
      .collection('audit_events')
      .getFullList({ filter: safeFilter, sort: '-created' })) as unknown as AuditEntry[]
    result.push(...records)
  }
  return result
}
