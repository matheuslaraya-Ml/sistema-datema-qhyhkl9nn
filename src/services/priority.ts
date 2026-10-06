// SPEC-F1-002 task a263a4a1 — serviço PocketBase para prioridades.
import pb from '@/lib/pocketbase/client'
import {
  calculateSuggestion,
  initialEvaluation,
  sortOpportunities,
  type AxisEvaluation,
  type PriorityRule,
  type Suggestion,
} from '@/lib/priority'
import type { Opportunity } from '@/lib/opportunities'

interface PriorityEvaluationRecord extends AxisEvaluation {
  id: string
  opportunity_id: string
}
interface PriorityRuleRecord extends PriorityRule {
  id: string
}
export interface PrioritizedOpportunity extends Opportunity {
  priority: Suggestion
  evaluations: PriorityEvaluationRecord[]
}

export async function loadPriorityRule(): Promise<PriorityRule | null> {
  try {
    const record = (await pb
      .collection('priority_rules')
      .getFirstListItem(pb.filter('state = {:state}', { state: 'aprovada' }), {
        sort: '-version',
      })) as unknown as PriorityRuleRecord
    return {
      version: record.version,
      essential_axes: record.essential_axes,
      min_confidence: record.min_confidence,
      state: record.state,
    }
  } catch {
    // Missing/invalid approved rule fails closed to human validation.
    return null
  }
}

export async function loadEvaluations(
  opportunityIds: string[],
): Promise<Map<string, PriorityEvaluationRecord[]>> {
  const result = new Map<string, PriorityEvaluationRecord[]>()
  if (opportunityIds.length === 0) return result
  const filter = pb.filter('opportunity_id ?= {:id}', { id: opportunityIds[0] })
  // Use bounded per-opportunity reads; this handles the existing phase-sized queue
  // without constructing an untrusted filter string.
  const rows = await Promise.all(
    opportunityIds.map(async (id) => {
      const safeFilter = pb.filter('opportunity_id = {:id}', { id })
      const records = await pb
        .collection('priority_evaluations')
        .getFullList({ filter: safeFilter, sort: 'axis' })
      return [id, records as unknown as PriorityEvaluationRecord[]] as const
    }),
  )
  for (const [id, records] of rows) result.set(id, records)
  return result
}

export function prioritize(
  opportunity: Opportunity,
  evaluations: PriorityEvaluationRecord[],
  rule: PriorityRule | null,
): PrioritizedOpportunity {
  const complete =
    evaluations.length === 5
      ? evaluations
      : initialEvaluation({ id: opportunity.id }).evaluations.map((initial) => {
          const existing = evaluations.find((evaluation) => evaluation.axis === initial.axis)
          return existing || initial
        })
  return {
    ...opportunity,
    evaluations: complete as PriorityEvaluationRecord[],
    priority: calculateSuggestion({ evaluations: complete, rule }),
  }
}

export function sortPrioritizedOpportunities(items: PrioritizedOpportunity[], now = Date.now()) {
  return sortOpportunities(items, now)
}

export async function loadPriorityForOpportunities(
  opportunities: Opportunity[],
): Promise<PrioritizedOpportunity[]> {
  const rulePromise = loadPriorityRule()
  const evaluationsPromise = loadEvaluations(opportunities.map((opportunity) => opportunity.id))
  const [rule, evaluationMap] = await Promise.all([rulePromise, evaluationsPromise])
  return opportunities.map((opportunity) =>
    prioritize(opportunity, evaluationMap.get(opportunity.id) || [], rule),
  )
}
