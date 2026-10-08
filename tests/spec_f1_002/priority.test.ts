import { describe, expect, it } from 'vitest'
import { calculateSuggestion, initialEvaluation, sortOpportunities, type AxisEvaluation, type PriorityAxis } from '../../src/lib/priority'

const axes: PriorityAxis[] = ['technical','financial','operational_logistics','equipment','expected_return']
const approvedRule = { version: 2, essential_axes: axes, min_confidence: 0.8, state: 'aprovada' as const }
const allMeet = (overrides: Partial<AxisEvaluation>[] = []) => axes.map((axis, index) => ({
  opportunity_id: 'opp-1', axis, state: 'atende' as const, source: 'Ficha técnica revisada',
  confidence: 0.9, note: 'Evidência revisada', rule_version: 2,
  ...overrides[index],
}))

describe('SPEC-F1-002 — evaluation initialization', () => {
  it('creates exactly five unknown axes for a ficha without reviewed evidence', () => {
    const result = initialEvaluation({ id: 'opp-1' })
    expect(result.evaluations).toHaveLength(5)
    expect(result.evaluations.map((e) => e.axis)).toEqual(axes)
    expect(result.evaluations.every((e) => e.state === 'desconhecido' && e.confidence === null && e.source === 'ficha:opp-1')).toBe(true)
  })
})

describe('suggestion rules', () => {
  it('keeps all suggestions waiting while the rule is draft, even if fixture axes all meet', () => {
    const suggestion = calculateSuggestion({ evaluations: allMeet(), rule: { ...approvedRule, state: 'rascunho' } })
    expect(suggestion.label).toBe('Aguardar validação humana')
    expect(suggestion.reasons).toHaveLength(5)
    expect(suggestion.reasons.every((reason) => reason.includes('rascunho') || reason.includes('CL-004'))).toBe(true)
  })

  it('CA-1-05: approved rule plus five evidenced axes above threshold suggests priority with five reasons', () => {
    const suggestion = calculateSuggestion({ evaluations: allMeet(), rule: approvedRule })
    expect(suggestion.label).toBe('Prioridade sugerida')
    expect(suggestion.reasons).toHaveLength(5)
    expect(suggestion.reasons.every((reason) => reason.includes('fonte:') && reason.includes('confiança:'))).toBe(true)
  })

  it('CA-1-06: any unknown axis waits for human and names the axis', () => {
    const evaluations = allMeet([{ state: 'desconhecido', source: null, confidence: null, note: 'Sem dado registrado' }])
    const suggestion = calculateSuggestion({ evaluations, rule: approvedRule })
    expect(suggestion.label).toBe('Aguardar validação humana')
    expect(suggestion.reasons[0]).toContain('desconhecido')
  })

  it.each([0.79, 0.8, 0.81])('applies the confidence boundary exactly at %s', (confidence) => {
    const evaluations = allMeet([{ confidence }])
    const result = calculateSuggestion({ evaluations, rule: approvedRule })
    expect(result.label).toBe(confidence >= 0.8 ? 'Prioridade sugerida' : 'Aguardar validação humana')
  })

  it.each([null, -0.1, 1.1, Number.NaN])('rejects invalid confidence %s', (confidence) => {
    const evaluations = allMeet([{ confidence }])
    expect(calculateSuggestion({ evaluations, rule: approvedRule }).label).toBe('Aguardar validação humana')
  })

  it.each(axes)('rejects confidence above one on every axis (%s)', (axis) => {
    const evaluations = allMeet()
    const index = axes.indexOf(axis)
    evaluations[index] = { ...evaluations[index], confidence: 1.1 }
    const result = calculateSuggestion({ evaluations, rule: approvedRule })
    expect(result.label).toBe('Aguardar validação humana')
    expect(result.reasons[index]).toContain('confiança inválida')
  })

  it('rejects out-of-range confidence even on a nonessential axis', () => {
    const evaluations = allMeet().map((evaluation) =>
      evaluation.axis === 'financial' ? { ...evaluation, confidence: 1.1 } : evaluation,
    )
    const rule = { ...approvedRule, essential_axes: ['technical'] as PriorityAxis[] }
    const result = calculateSuggestion({ evaluations, rule })
    expect(result.label).toBe('Aguardar validação humana')
    expect(result.reasons[1]).toContain('confiança inválida')
  })

  it('blocks an approved rule with an invalid threshold or version', () => {
    const invalidRules = [
      { ...approvedRule, min_confidence: -0.1 },
      { ...approvedRule, min_confidence: 1.1 },
      { ...approvedRule, min_confidence: Number.NaN },
      { ...approvedRule, version: 0 },
      { ...approvedRule, version: 1.5 },
    ]
    for (const rule of invalidRules) {
      const result = calculateSuggestion({ evaluations: allMeet(), rule })
      expect(result.label).toBe('Aguardar validação humana')
      expect(result.reasons[0]).toContain('inválida ou incompleta')
    }
  })

  it('blocks an approved rule with missing, invalid or duplicate essential axes', () => {
    const invalidRules = [
      { ...approvedRule, essential_axes: [] },
      { ...approvedRule, essential_axes: ['not-an-axis'] as unknown as PriorityAxis[] },
      { ...approvedRule, essential_axes: ['technical', 'technical'] as PriorityAxis[] },
    ]
    for (const rule of invalidRules) {
      const result = calculateSuggestion({ evaluations: allMeet(), rule })
      expect(result.label).toBe('Aguardar validação humana')
      expect(result.reasons[0]).toContain('inválida ou incompleta')
    }
  })

  it('a non-attending axis waits for human; it never creates a rejection/discard decision', () => {
    const evaluations = allMeet([{ state: 'não atende', note: 'Impedimento identificado' }])
    const result = calculateSuggestion({ evaluations, rule: approvedRule })
    expect(result.label).toBe('Aguardar validação humana')
    expect(JSON.stringify(result)).not.toContain('Não priorizada')
  })

  it('invalid rule or missing rule fails closed to human review', () => {
    expect(calculateSuggestion({ evaluations: allMeet(), rule: null }).label).toBe('Aguardar validação humana')
    expect(calculateSuggestion({ evaluations: allMeet(), rule: { ...approvedRule, state: 'inativa' } }).label).toBe('Aguardar validação humana')
  })
})

describe('queue ordering', () => {
  const now = Date.parse('2026-10-06T12:00:00Z')
  const items = [
    { id: 'late', opening_at: '2026-10-08T00:00:00Z', created: '2026-10-01', suggestion: 'Aguardar validação humana' as const },
    { id: 'overdue', opening_at: '2026-10-05T00:00:00Z', created: '2026-10-03', suggestion: 'Aguardar validação humana' as const },
    { id: 'unknown', opening_at: null, created: '2026-10-01', suggestion: 'Prioridade sugerida' as const },
    { id: 'soon', question_deadline_at: '2026-10-07T00:00:00Z', created: '2026-10-02', suggestion: 'Prioridade sugerida' as const },
  ]
  it('keeps known-dated items visible and separates undated records', () => {
    const result = sortOpportunities(items, now)
    expect(result.overdue.map((item) => item.id)).toEqual(['overdue'])
    expect(result.upcoming.map((item) => item.id)).toEqual(['soon', 'late'])
    expect(result.undated.map((item) => item.id)).toEqual(['unknown'])
    expect(result.overdue.length + result.upcoming.length + result.undated.length).toBe(items.length)
  })

  it('separates undated records from records with known current or future critical dates', () => {
    const allItems = [
      { id: 'overdue', opening_at: '2026-10-05T00:00:00Z', visit_deadline_at: '2026-10-09T00:00:00Z' },
      { id: 'today', opening_at: '2026-10-06T12:00:00Z' },
      { id: 'future', opening_at: null, question_deadline_at: '2026-10-07T00:00:00Z' },
      { id: 'partial-future', opening_at: null, question_deadline_at: 'invalid-date', challenge_deadline_at: '2026-10-09T00:00:00Z' },
      { id: 'undated', opening_at: null, question_deadline_at: null, challenge_deadline_at: null, visit_deadline_at: null },
      { id: 'invalid-only', opening_at: 'invalid-date', question_deadline_at: '2026-13-45', challenge_deadline_at: null, visit_deadline_at: null },
    ]

    const result = sortOpportunities(allItems, now)

    expect(result.overdue.map((item) => item.id)).toEqual(['overdue'])
    expect(result.upcoming.map((item) => item.id)).toEqual(['today', 'future', 'partial-future'])
    expect(result.undated.map((item) => item.id)).toEqual(['invalid-only', 'undated'])

    const allIds = [...result.overdue, ...result.upcoming, ...result.undated].map((item) => item.id)
    expect(allIds).toHaveLength(allItems.length)
    expect(new Set(allIds).size).toBe(allItems.length)
    expect([...allIds].sort()).toEqual(allItems.map((item) => item.id).sort())
  })

  it('partitions every record into exactly one of the three groups', () => {
    const result = sortOpportunities(items, now)
    const groupIds = [
      ...result.overdue.map((item) => item.id),
      ...result.upcoming.map((item) => item.id),
      ...result.undated.map((item) => item.id),
    ]

    expect(groupIds).toHaveLength(items.length)
    expect(new Set(groupIds).size).toBe(items.length)
    expect([...groupIds].sort()).toEqual(items.map((item) => item.id).sort())
  })
})

describe('SPEC-F1-002 correção — confiança desconhecida é null (nunca 0)', () => {
  const baseRecord = {
    opportunity_id: 'opp-1',
    state: 'atende' as const,
    source: 'Ficha técnica revisada',
    note: 'Evidência revisada',
    rule_version: 2,
  }

  it('usa confidence_json numérico válido como fonte ativa da confiança', () => {
    const evaluations = axes.map((axis) => ({ ...baseRecord, axis, confidence_json: 0.9 }))
    const result = calculateSuggestion({ evaluations, rule: approvedRule })
    expect(result.label).toBe('Prioridade sugerida')
    expect(result.reasons[0]).toContain('confiança: 0.9')
  })

  it('preserva zero real informado em confidence_json (diferente do default legado)', () => {
    const rule = { ...approvedRule, essential_axes: ['technical'] as PriorityAxis[] }
    const evaluations = axes.map((axis) => ({
      ...baseRecord,
      axis,
      confidence_json: axis === 'financial' ? 0 : 0.9,
    }))
    const result = calculateSuggestion({ evaluations, rule })
    expect(result.label).toBe('Prioridade sugerida')
    expect(result.reasons[1]).toContain('confiança: 0')
  })

  it('confidence_json null vence o legado confidence=0 e mantém o eixo desconhecido', () => {
    const evaluations = axes.map((axis, index) => ({
      ...baseRecord,
      axis,
      state: index === 0 ? ('desconhecido' as const) : ('atende' as const),
      source: index === 0 ? null : baseRecord.source,
      confidence: index === 0 ? 0 : 0.9,
      confidence_json: index === 0 ? null : 0.9,
    }))
    const result = calculateSuggestion({ evaluations, rule: approvedRule })
    expect(result.label).toBe('Aguardar validação humana')
    expect(result.reasons[0]).toContain('desconhecido')
    expect(result.reasons[0]).not.toContain('confiança inválida')
  })

  it.each([1.1, -0.1, '0.9', true])('falha fechada em confidence_json inválido (%s)', (value) => {
    const evaluations = axes.map((axis, index) => ({
      ...baseRecord,
      axis,
      confidence_json: index === 0 ? value : 0.9,
    }))
    const result = calculateSuggestion({ evaluations, rule: approvedRule })
    expect(result.label).toBe('Aguardar validação humana')
    expect(result.reasons[0]).toContain('confiança inválida')
  })

  it('sem confidence_json e sem confidence, o eixo permanece desconhecido', () => {
    const evaluations = axes.map((axis, index) => ({
      ...baseRecord,
      axis,
      state: index === 0 ? ('desconhecido' as const) : ('atende' as const),
      source: index === 0 ? null : baseRecord.source,
      confidence: index === 0 ? undefined : 0.9,
    }))
    const result = calculateSuggestion({ evaluations, rule: approvedRule })
    expect(result.label).toBe('Aguardar validação humana')
    expect(result.reasons[0]).toContain('desconhecido')
  })
})
