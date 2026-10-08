// SPEC-F1-003 task 17a7c529 — conferências oficiais de uma oportunidade (CA-1-09).
import pb from '@/lib/pocketbase/client'

export interface OfficialConfirmation {
  id: string
  opportunity_id: string
  portal_url: string | null
  status_observed: string
  state: 'Em conferência' | 'Confirmada' | 'Incompleta' | 'Portal indisponível'
  checked_by: string | null
  checked_name: string
  checked_at: string
  created: string
}

export async function loadConfirmations(opportunityId: string): Promise<OfficialConfirmation[]> {
  if (!opportunityId) return []
  const safeFilter = pb.filter('opportunity_id = {:id}', { id: opportunityId })
  const records = (await pb
    .collection('official_confirmations')
    .getFullList({ filter: safeFilter, sort: '-checked_at' })) as unknown as OfficialConfirmation[]
  return records
}

export async function createConfirmation(input: {
  opportunityId: string
  portalUrl: string
  statusObserved: string
  state: OfficialConfirmation['state']
}): Promise<OfficialConfirmation> {
  return (await pb.collection('official_confirmations').create({
    opportunity_id: input.opportunityId,
    portal_url: input.portalUrl || undefined,
    status_observed: input.statusObserved,
    state: input.state,
  })) as unknown as OfficialConfirmation
}
