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
    const records = (await pb
      .collection('priority_rules')
      .getFullList({ sort: '-version' })) as unknown as PriorityRuleRecord[]
    const record = records.find((candidate) => candidate.state === 'aprovada') || records[0]
    if (!record) return null
    let axes: unknown = record.essential_axes
    if (typeof axes === 'string') {
      try {
        axes = JSON.parse(axes)
      } catch {
        axes = []
      }
    }
    // Preserve invalid entries so the pure rules engine can fail closed instead of silently
    // turning a corrupted configuration into a valid but different business rule.
    const configuredAxes = Array.isArray(axes) ? axes : []
    return {
      version: Number(record.version),
      essential_axes: configuredAxes as PriorityRule['essential_axes'],
      min_confidence: Number(record.min_confidence),
      state: record.state,
    }
  } catch {
    // Missing/invalid rule fails closed to human validation.
    return null
  }
}
export async function loadEvaluations(
  opportunityIds: string[],
): Promise<Map<string, PriorityEvaluationRecord[]>> {
  const result = new Map<string, PriorityEvaluationRecord[]>()
  if (opportunityIds.length === 0) return result
  // Lê em lotes modestos. Todos os ids entram via pb.filter, sem concatenação insegura.
  for (const id of opportunityIds) result.set(id, [])
  const batchSize = 20
  for (let start = 0; start < opportunityIds.length; start += batchSize) {
    const batch = opportunityIds.slice(start, start + batchSize)
    const placeholders = batch.map((_, index) => `opportunity_id = {:id${index}}`)
    const params = Object.fromEntries(batch.map((id, index) => [`id${index}`, id]))
    const safeFilter = pb.filter(placeholders.join(' || '), params)
    const records = (await pb
      .collection('priority_evaluations')
      .getFullList({ filter: safeFilter, sort: 'axis' })) as unknown as PriorityEvaluationRecord[]
    for (const record of records) {
      // confidence_json é a fonte ativa da confiança (JSON aceita null); a coluna
      // number legado fica oculta no schema. Normaliza ausência para null.
      const withJson = record as unknown as { confidence_json?: unknown }
      if (withJson.confidence_json === undefined) withJson.confidence_json = null
      const bucket = result.get(record.opportunity_id)
      if (bucket) bucket.push(record)
    }
  }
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
  return sortOpportunities(
    items.map((item) => ({ ...item, suggestion: item.priority.label })),
    now,
  )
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
