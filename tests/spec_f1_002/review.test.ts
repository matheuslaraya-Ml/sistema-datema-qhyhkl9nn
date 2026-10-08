import { describe, expect, it } from 'vitest'
import {
  canReviewAxis,
  sanitizeReview,
  reviewChanges,
  REVIEWER_ROLES,
} from '../../src/lib/review'

describe('SPEC-F1-002 CA-1-07/08 — revisão humana', () => {
  it('só comercial_licitacoes e engenharia podem revisar', () => {
    expect(REVIEWER_ROLES).toEqual(['comercial_licitacoes', 'engenharia'])
    expect(canReviewAxis('comercial_licitacoes')).toBe(true)
    expect(canReviewAxis('engenharia')).toBe(true)
    expect(canReviewAxis('diretoria')).toBe(false)
    expect(canReviewAxis(null)).toBe(false)
  })

  it('exige justificativa com pelo menos 10 caracteres', () => {
    const base = { state: 'atende', source: 'Fonte revisada', confidence_json: 0.9, note: 'Nota' }
    expect(sanitizeReview({ ...base, justification: 'curta' }).ok).toBe(false)
    expect(sanitizeReview({ ...base, justification: '   ' }).ok).toBe(false)
    expect(sanitizeReview({ ...base, justification: undefined }).ok).toBe(false)
    expect(
      sanitizeReview({ ...base, justification: 'Confirmado com a fonte oficial do edital.' }).ok,
    ).toBe(true)
  })

  it('aceita somente estados válidos (sem Não priorizada)', () => {
    const base = {
      source: 'Fonte revisada',
      confidence_json: 0.9,
      note: 'Nota',
      justification: 'Justificativa completa.',
    }
    for (const state of ['atende', 'não atende', 'desconhecido', 'validar'] as const) {
      expect(sanitizeReview({ ...base, state }).ok).toBe(true)
    }
    expect(sanitizeReview({ ...base, state: 'Não priorizada' }).ok).toBe(false)
    expect(sanitizeReview({ ...base, state: 'qualquer-coisa' }).ok).toBe(false)
  })

  it('confiança deve ser null ou número finito 0..1 (JSON)', () => {
    const base = {
      state: 'atende',
      source: 'Fonte revisada',
      note: 'Nota',
      justification: 'Justificativa completa.',
    }
    expect(sanitizeReview({ ...base, confidence_json: null }).ok).toBe(true)
    expect(sanitizeReview({ ...base, confidence_json: 0 }).ok).toBe(true)
    expect(sanitizeReview({ ...base, confidence_json: 1 }).ok).toBe(true)
    expect(sanitizeReview({ ...base, confidence_json: 0.5 }).ok).toBe(true)
    expect(sanitizeReview({ ...base, confidence_json: 1.1 }).ok).toBe(false)
    expect(sanitizeReview({ ...base, confidence_json: -0.1 }).ok).toBe(false)
    expect(sanitizeReview({ ...base, confidence_json: '0.9' }).ok).toBe(false)
    expect(sanitizeReview({ ...base, confidence_json: true }).ok).toBe(false)
    expect(sanitizeReview({ ...base, confidence_json: Number.NaN }).ok).toBe(false)
  })

  it('fonte e nota são obrigatórios na revisão (SPEC: cada avaliação exige source e note)', () => {
    const base = { state: 'atende', confidence_json: 0.9, justification: 'Justificativa completa.' }
    expect(sanitizeReview({ ...base, source: '' }).ok).toBe(false)
    expect(sanitizeReview({ ...base, source: 'Ficha técnica revisada', note: '' }).ok).toBe(false)
    expect(sanitizeReview({ ...base, source: 'Ficha técnica revisada', note: 'Nota' }).ok).toBe(true)
  })

  it('reviewChanges lista apenas campos alterados com anterior/novo', () => {
    const previous = { state: 'desconhecido', source: null, confidence_json: null, note: 'Antes' }
    const next = { state: 'atende', source: 'Fonte oficial', confidence_json: 0.9, note: 'Antes' }
    const changes = reviewChanges(previous, next)
    expect(changes.map((change) => change.field)).toEqual(['state', 'source', 'confidence_json'])
    expect(changes[1]).toEqual({ field: 'source', before: '', after: 'Fonte oficial' })
    expect(changes[2]).toEqual({ field: 'confidence_json', before: '', after: '0.9' })
  })

  it('não existe caminho que produza descarte automático (Não priorizada)', () => {
    const base = {
      source: 'Fonte revisada',
      confidence_json: 0.9,
      note: 'Nota',
      justification: 'Justificativa completa.',
    }
    for (const state of ['atende', 'não atende', 'desconhecido', 'validar'] as const) {
      const result = sanitizeReview({ ...base, state })
      expect(JSON.stringify(result)).not.toContain('Não priorizada')
    }
  })
})
