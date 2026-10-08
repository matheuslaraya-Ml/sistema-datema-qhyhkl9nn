// SPEC-F1-002 task a263a4a1 — lógica pura e determinística de avaliação/sugestão.
// Correção 2026-10-08: confiança desconhecida é null (nunca 0). O PocketBase v0.36
// trata campos number como não-nulos (vazio vira 0), então a fonte ativa da confiança
// passa a ser o campo JSON confidence_json; a coluna number legado só é consultada
// quando confidence_json está ausente, e o 0 legado é tratado como desconhecido
// (0 é o default do campo e não distingue "zero real" de "vazio").
export const PRIORITY_AXES = [
  'technical',
  'financial',
  'operational_logistics',
  'equipment',
  'expected_return',
] as const

export type PriorityAxis = (typeof PRIORITY_AXES)[number]
export type AxisState = 'atende' | 'não atende' | 'desconhecido' | 'validar'
export type RuleState = 'rascunho' | 'aprovada' | 'inativa'

export interface AxisEvaluation {
  id?: string
  opportunity_id: string
  axis: PriorityAxis
  state: AxisState
  source: string | null
  /** Legado (number não-nulo no PocketBase v0.36): ignorado quando confidence_json existe. */
  confidence: number | null
  /** Fonte ativa: null = desconhecida; número finito 0..1 = valor real. */
  confidence_json?: unknown
  note: string
  rule_version: number | null
  updated_by?: string | null
  evaluated_at?: string | null
}

export interface PriorityRule {
  version: number
  essential_axes: PriorityAxis[]
  min_confidence: number
  state: RuleState
}

export interface Suggestion {
  label: 'Prioridade sugerida' | 'Aguardar validação humana'
  reasons: string[]
  ruleVersion: number | null
}

const AXIS_LABELS: Record<PriorityAxis, string> = {
  technical: 'Capacidade técnica',
  financial: 'Capacidade financeira',
  operational_logistics: 'Capacidade operacional/logística',
  equipment: 'Equipamentos',
  expected_return: 'Retorno esperado',
}

export function axisLabel(axis: PriorityAxis): string {
  return AXIS_LABELS[axis]
}

// Nenhum valor da ficha é tratado como prova de capacidade/retorno.
// A ficha é registrada como consulta da fonte, mas sem evidência por eixo o estado é desconhecido.
export function initialEvaluation(
  opportunity: { id: string },
  now = new Date().toISOString(),
): {
  evaluations: AxisEvaluation[]
} {
  return {
    evaluations: PRIORITY_AXES.map((axis) => ({
      opportunity_id: opportunity.id,
      axis,
      state: 'desconhecido',
      source: `ficha:${opportunity.id}`,
      confidence: null,
      confidence_json: null,
      note: `Ainda não há evidência revisada para ${AXIS_LABELS[axis].toLowerCase()}; requer validação humana.`,
      rule_version: 1,
      evaluated_at: now,
    })),
  }
}

function isValidConfidence(value: unknown): boolean {
  return (
    value === null ||
    (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1)
  )
}

// Fonte ativa: confidence_json (JSON aceita null no PocketBase v0.36). Sem confidence_json,
// consulta o legado: 0 é tratado como desconhecido (default do campo number, não valor real);
// valores legados reais (≠0, dentro de 0..1) são preservados. Inválido vira NaN e falha fechada.
export function confidenceFromRecord(
  evaluation: Pick<AxisEvaluation, 'confidence' | 'confidence_json'>,
): number | null {
  if (evaluation.confidence_json !== undefined) {
    const value = evaluation.confidence_json
    if (value === null) return null
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1) {
      return value
    }
    return Number.NaN
  }
  const legacy = evaluation.confidence
  if (legacy === undefined || legacy === null) return null
  if (typeof legacy === 'number' && Number.isFinite(legacy) && legacy >= 0 && legacy <= 1) {
    return legacy === 0 ? null : legacy
  }
  return Number.NaN
}

export function calculateSuggestion({
  evaluations,
  rule,
}: {
  evaluations: AxisEvaluation[]
  rule: PriorityRule | null | undefined
}): Suggestion {
  const byAxis = new Map(evaluations.map((evaluation) => [evaluation.axis, evaluation]))
  const ruleAxesAreValid =
    !!rule &&
    Array.isArray(rule.essential_axes) &&
    rule.essential_axes.length > 0 &&
    rule.essential_axes.every((axis) => (PRIORITY_AXES as readonly string[]).includes(axis)) &&
    new Set(rule.essential_axes).size === rule.essential_axes.length
  const ruleConfigurationIsValid =
    !!rule &&
    Number.isInteger(rule.version) &&
    rule.version > 0 &&
    ruleAxesAreValid &&
    Number.isFinite(rule.min_confidence) &&
    rule.min_confidence >= 0 &&
    rule.min_confidence <= 1

  if (!rule || rule.state !== 'aprovada' || !ruleConfigurationIsValid) {
    const ruleMessage = !rule
      ? 'Não existe uma regra de prioridade configurada.'
      : rule.state === 'rascunho'
        ? 'A regra ainda é um rascunho; CL-004 precisa ser validado pela Diretoria.'
        : rule.state !== 'aprovada'
          ? 'A regra de prioridade está inativa.'
          : 'A configuração da regra é inválida ou incompleta; prioridade automática bloqueada.'
    return {
      label: 'Aguardar validação humana',
      reasons: PRIORITY_AXES.map((axis) => {
        const evaluation = byAxis.get(axis)
        return `${AXIS_LABELS[axis]}: ${evaluation?.state ?? 'desconhecido'} — ${ruleMessage} ${evaluation?.note || ''}`.trim()
      }),
      ruleVersion: rule?.version ?? null,
    }
  }

  const reasons = PRIORITY_AXES.map((axis) => {
    const evaluation = byAxis.get(axis)
    if (!evaluation) return `${AXIS_LABELS[axis]}: desconhecido — avaliação ausente.`
    const confidence = confidenceFromRecord(evaluation)
    if (!isValidConfidence(confidence)) {
      return `${AXIS_LABELS[axis]}: validar — confiança inválida; deve estar entre 0 e 1.`
    }
    if (evaluation.state !== 'atende') {
      return `${AXIS_LABELS[axis]}: ${evaluation.state} — ${evaluation.note}`
    }
    if (!evaluation.source) {
      return `${AXIS_LABELS[axis]}: validar — fonte não informada.`
    }
    if (
      rule.essential_axes.includes(axis) &&
      (confidence === null || confidence < rule.min_confidence)
    ) {
      return `${AXIS_LABELS[axis]}: validar — confiança abaixo do mínimo aprovado.`
    }
    return `${AXIS_LABELS[axis]}: atende — fonte: ${evaluation.source}; confiança: ${confidence ?? 'não informada'}.`
  })

  const ready = PRIORITY_AXES.every((axis) => {
    const evaluation = byAxis.get(axis)
    if (!evaluation) return false
    const confidence = confidenceFromRecord(evaluation)
    return (
      isValidConfidence(confidence) &&
      evaluation.state === 'atende' &&
      !!evaluation.source &&
      (!rule.essential_axes.includes(axis) ||
        (confidence !== null && confidence >= rule.min_confidence))
    )
  })

  return {
    label: ready ? 'Prioridade sugerida' : 'Aguardar validação humana',
    reasons,
    ruleVersion: rule.version,
  }
}

export interface SortableOpportunity {
  id: string
  opening_at?: string | null
  question_deadline_at?: string | null
  challenge_deadline_at?: string | null
  visit_deadline_at?: string | null
  created?: string | null
  suggestion?: Suggestion['label']
}

export function nextCriticalDate(opportunity: SortableOpportunity): number | null {
  const dates = [
    opportunity.opening_at,
    opportunity.question_deadline_at,
    opportunity.challenge_deadline_at,
    opportunity.visit_deadline_at,
  ]
    .filter((value): value is string => !!value)
    .map((value) => new Date(value).getTime())
    .filter((value) => Number.isFinite(value))
  return dates.length ? Math.min(...dates) : null
}

// Particiona todos os itens sem perda/duplicação. Vencidas, datas conhecidas atuais/futuras
// e fichas sem data crítica válida ficam em grupos exclusivos. Em cada grupo, prioridade,
// created e id mantêm ordenação estável quando as datas não diferenciam os registros.
export function sortOpportunities<T extends SortableOpportunity>(
  items: T[],
  now = Date.now(),
): {
  overdue: T[]
  upcoming: T[]
  undated: T[]
} {
  const compare = (a: T, b: T) => {
    const aDate = nextCriticalDate(a)
    const bDate = nextCriticalDate(b)
    if (aDate === null && bDate !== null) return 1
    if (bDate === null && aDate !== null) return -1
    if (aDate !== null && bDate !== null && aDate !== bDate) return aDate - bDate
    const aPriority = a.suggestion === 'Prioridade sugerida' ? 0 : 1
    const bPriority = b.suggestion === 'Prioridade sugerida' ? 0 : 1
    if (aPriority !== bPriority) return aPriority - bPriority
    const createdCompare = String(a.created || '').localeCompare(String(b.created || ''))
    return createdCompare || a.id.localeCompare(b.id)
  }
  const overdue = items
    .filter((item) => {
      const date = nextCriticalDate(item)
      return date !== null && date < now
    })
    .sort(compare)
  const upcoming = items
    .filter((item) => {
      const date = nextCriticalDate(item)
      return date !== null && date >= now
    })
    .sort(compare)
  const undated = items.filter((item) => nextCriticalDate(item) === null).sort(compare)
  return { overdue, upcoming, undated }
}
