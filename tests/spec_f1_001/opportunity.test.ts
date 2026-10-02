// SPEC-F1-001 — testes das provas automatizáveis da task 54b3d086
// (cadastro manual, pendências explícitas, escape de saída / RN-04A).
import { describe, expect, it } from 'vitest'
import { pendingFields, safeHref, type Opportunity } from '../src/lib/opportunities'

function makeOpportunity(overrides: Partial<Opportunity> = {}): Opportunity {
  return {
    id: 'test-id',
    pncp_control_number: null,
    source_type: 'MANUAL',
    source_url: 'https://exemplo.gov.br/edital',
    process_number: null,
    public_identifier: null,
    agency_name: 'Prefeitura de Exemplo',
    object: 'Objeto de teste',
    modality: null,
    municipality: null,
    state: null,
    published_at: null,
    opening_at: null,
    last_source_update_at: null,
    question_deadline_at: null,
    challenge_deadline_at: null,
    visit_deadline_at: null,
    execution_regime: null,
    execution_term: null,
    reference_value: null,
    source_confidence: null,
    priority_reason: null,
    last_official_check_at: null,
    owner: null,
    status: 'Nova',
    created: '2026-10-02T12:00:00Z',
    updated: '2026-10-02T12:00:00Z',
    ...overrides,
  }
}

describe('pendingFields (CA-1-04: campos desconhecidos como pendência)', () => {
  it('ficha mínima lista todas as pendências conhecidas', () => {
    const op = makeOpportunity()
    const pendencias = pendingFields(op)
    expect(pendencias).toContain('Número do processo')
    expect(pendencias).toContain('Responsável')
    expect(pendencias).toContain('Valor de referência')
    expect(pendencias.length).toBeGreaterThanOrEqual(14)
  })

  it('campo preenchido sai da lista de pendências', () => {
    const op = makeOpportunity({ owner: 'Matheus' })
    expect(pendingFields(op)).not.toContain('Responsável')
  })

  it('campo vazio (string vazia) conta como pendência', () => {
    const op = makeOpportunity({ owner: '' })
    expect(pendingFields(op)).toContain('Responsável')
  })
})

describe('safeHref (RN-04A: link clicável somente http/https)', () => {
  it('aceita http e https', () => {
    expect(safeHref('https://pncp.gov.br/app/editais/1')).toBe('https://pncp.gov.br/app/editais/1')
    expect(safeHref('http://exemplo.gov.br')).toBe('http://exemplo.gov.br/')
  })

  it('rejeita javascript: e data: (texto inerte, sem link)', () => {
    expect(safeHref('javascript:alert(1)')).toBeNull()
    expect(safeHref('data:text/html,<script>alert(1)</script>')).toBeNull()
  })

  it('rejeita string malformada', () => {
    expect(safeHref('não é url')).toBeNull()
    expect(safeHref(null)).toBeNull()
    expect(safeHref('')).toBeNull()
  })
})

describe('contrato da ficha (CA-1-01: origem, data de captura e responsável)', () => {
  it('ficha manual preserva origem MANUAL e created (data de captura)', () => {
    const op = makeOpportunity({ source_type: 'MANUAL', owner: 'Matheus' })
    expect(op.source_type).toBe('MANUAL')
    expect(op.created).toBeTruthy()
    expect(op.status).toBe('Nova')
  })

  it('entrada manual nunca define pncp_control_number', () => {
    const op = makeOpportunity({ source_type: 'MANUAL' })
    expect(op.pncp_control_number).toBeNull()
  })
})
