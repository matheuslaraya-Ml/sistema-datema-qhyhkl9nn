// SPEC-F1-002 task e804fdce — revisão humana da prioridade (CA-1-07 e CA-1-08).
// Módulo puro: validação da revisão por eixo e construção do resumo de auditoria.
// Regras da SPEC: revisão exige justificativa; estados válidos são apenas os quatro
// canônicos; "Não priorizada" NÃO existe como estado automático (CA-1-07); auditoria
// registra autor, data, valores anterior/novo e justificativa (CA-1-08/RN-08).
import type { AxisState, PriorityAxis } from './priority'

export const REVIEWER_ROLES = ['comercial_licitacoes', 'engenharia'] as const
export type ReviewerRole = (typeof REVIEWER_ROLES)[number]

const VALID_STATES: AxisState[] = ['atende', 'não atende', 'desconhecido', 'validar']

export interface ReviewInput {
  state: AxisState | string
  source: string | null | undefined
  confidence_json: number | null | undefined
  note: string | null | undefined
  justification: string | null | undefined
}

export type ReviewResult =
  | {
      ok: true
      value: { state: AxisState; source: string; confidence_json: number | null; note: string }
    }
  | { ok: false; error: string }

export function canReviewAxis(role: string | null | undefined): boolean {
  return (REVIEWER_ROLES as readonly string[]).includes(String(role))
}

function isValidConfidence(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1)
  )
}

export function sanitizeReview(input: ReviewInput): ReviewResult {
  const justification = String(input.justification ?? '').trim()
  if (justification.length < 10) {
    return { ok: false, error: 'Justificativa é obrigatória (mínimo 10 caracteres).' }
  }
  if (!(VALID_STATES as string[]).includes(input.state)) {
    return {
      ok: false,
      error: 'Estado inválido. Use: atende, não atende, desconhecido ou validar.',
    }
  }
  if (!isValidConfidence(input.confidence_json)) {
    return { ok: false, error: 'Confiança deve ser vazia (desconhecida) ou número entre 0 e 1.' }
  }
  const source = String(input.source ?? '').trim()
  if (!source) {
    return { ok: false, error: 'Fonte é obrigatória na revisão.' }
  }
  const note = String(input.note ?? '').trim()
  if (!note) {
    return { ok: false, error: 'Nota é obrigatória na revisão.' }
  }
  return {
    ok: true,
    value: {
      state: input.state as AxisState,
      source,
      confidence_json: input.confidence_json ?? null,
      note,
    },
  }
}

export interface ReviewChange {
  field: string
  before: string
  after: string
}

export function reviewChanges(
  previous: { state: unknown; source: unknown; confidence_json: unknown; note: unknown },
  next: { state: unknown; source: unknown; confidence_json: unknown; note: unknown },
): ReviewChange[] {
  const changes: ReviewChange[] = []
  for (const field of ['state', 'source', 'confidence_json', 'note'] as const) {
    const before = previous[field]
    const after = next[field]
    if (String(before ?? '') !== String(after ?? '')) {
      changes.push({ field, before: String(before ?? ''), after: String(after ?? '') })
    }
  }
  return changes
}

export type { AxisState, PriorityAxis }
