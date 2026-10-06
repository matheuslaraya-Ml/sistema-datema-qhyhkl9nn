// SPEC-F1-001 (task 876eca25) — testes da ingestão PNCP: mapeamento, RN-02,
// idempotência (fingerprint), classificação de falhas e janela de captura.
import { describe, expect, it } from 'vitest'
import {
  mapPncpItem,
  sourceFingerprint,
  classifyFailure,
  captureWindow,
  SOURCE_FIELDS,
} from '../../src/lib/pncp'

const fullItem = {
  numeroControlePNCP: '83021808000182-1-000545/2026',
  objetoCompra: 'AQUISIÇÃO DE CARROCERIA METÁLICA',
  orgaoEntidade: { cnpj: '83021808000182', razaoSocial: 'MUNICIPIO DE CHAPECO' },
  unidadeOrgao: { municipioNome: 'Chapecó', ufSigla: 'SC' },
  modalidadeNome: 'Pregão - Eletrônico',
  dataPublicacaoPncp: '2026-09-02T00:00:08',
  dataAberturaProposta: '2026-09-01T17:00:01',
  dataAtualizacaoGlobal: '2026-09-03T10:00:00',
  valorTotalEstimado: 313243.33,
  processo: '376/2026',
  numeroCompra: '376',
  anoCompra: 2026,
  sequencialCompra: 545,
}

describe('mapPncpItem (contrato local)', () => {
  it('mapeia item completo corretamente', () => {
    const m = mapPncpItem(fullItem)
    expect(m.pncp_control_number).toBe('83021808000182-1-000545/2026')
    expect(m.source_type).toBe('PNCP')
    expect(m.agency_name).toBe('MUNICIPIO DE CHAPECO')
    expect(m.municipality).toBe('Chapecó')
    expect(m.state).toBe('SC')
    expect(m.modality).toBe('Pregão - Eletrônico')
    expect(m.reference_value).toBe(313243.33)
    expect(m.source_url).toBe('https://pncp.gov.br/app/editais/83021808000182/2026/545')
    expect(m.published_at).toContain('2026-09-02')
    expect(m.status).toBe('Nova')
  })

  it('RN-02: campo ausente vira null (nunca valor padrão enganoso)', () => {
    const m = mapPncpItem({ ...fullItem, unidadeOrgao: {}, valorTotalEstimado: null, processo: undefined })
    expect(m.municipality).toBeNull()
    expect(m.state).toBeNull()
    expect(m.reference_value).toBeNull()
    expect(m.process_number).toBeNull()
  })

  it('item sem numeroControlePNCP é rejeitado (null)', () => {
    expect(mapPncpItem({ objetoCompra: 'x' })).toBeNull()
    expect(mapPncpItem(null)).toBeNull()
  })

  it('data inválida vira null (não inventa data)', () => {
    const m = mapPncpItem({ ...fullItem, dataPublicacaoPncp: 'não é data' })
    expect(m.published_at).toBeNull()
  })

  it('sem CNPJ/ano/sequencial, source_url cai no fallback e não inventa link', () => {
    const m = mapPncpItem({ ...fullItem, orgaoEntidade: { razaoSocial: 'X' } })
    expect(m.source_url).toBe('https://pncp.gov.br/app/editais')
  })
})

describe('idempotência (CA-1-02: mesma publicação não duplica)', () => {
  it('mesma publicação gera mesmo fingerprint (sem mudança = sem update)', () => {
    expect(sourceFingerprint(mapPncpItem(fullItem))).toBe(sourceFingerprint(mapPncpItem({ ...fullItem })))
  })

  it('campo da fonte alterado muda o fingerprint (update, não duplicação)', () => {
    const changed = mapPncpItem({ ...fullItem, valorTotalEstimado: 999 })
    expect(sourceFingerprint(changed)).not.toBe(sourceFingerprint(mapPncpItem(fullItem)))
  })

  it('correção humana (owner/status) não faz parte do fingerprint da fonte', () => {
    const fields = SOURCE_FIELDS.join(',')
    expect(fields).not.toContain('owner')
    expect(fields).not.toContain('status')
  })
})

describe('classifyFailure (RN-03: falhas recuperáveis vs permanentes)', () => {
  it('transport error e 5xx são retry (backoff 1s/2s)', () => {
    expect(classifyFailure(undefined, true)).toBe('retry')
    expect(classifyFailure(500, true)).toBe('retry')
    expect(classifyFailure(503, true)).toBe('retry')
  })

  it('4xx é permanente (sem retry)', () => {
    expect(classifyFailure(400, true)).toBe('permanent')
    expect(classifyFailure(404, true)).toBe('permanent')
  })

  it('JSON inválido/página parcial é incomplete (lote não marcado completo)', () => {
    expect(classifyFailure(200, false)).toBe('incomplete')
  })

  it('2xx com parse OK não é falha', () => {
    expect(classifyFailure(200, true)).toBeNull()
  })
})

describe('captureWindow (janela com sobreposição de 2 dias)', () => {
  it('primeira execução usa o período inicial configurado', () => {
    const w = captureWindow(null, '2026-09-02T00:00:00Z', '2026-10-02T12:00:00Z')
    expect(w).toEqual({ dataInicial: '20260902', dataFinal: '20261002' })
  })

  it('execuções seguintes usam última captura completa − 2 dias', () => {
    const w = captureWindow('2026-10-01T09:00:00Z', null, '2026-10-02T12:00:00Z')
    expect(w).toEqual({ dataInicial: '20260929', dataFinal: '20261002' })
  })

  it('sem período configurado, não inicia (null)', () => {
    expect(captureWindow(null, null, '2026-10-02T12:00:00Z')).toBeNull()
  })
})
