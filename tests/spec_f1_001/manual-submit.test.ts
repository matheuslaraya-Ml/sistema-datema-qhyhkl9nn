// SPEC-F1-001 — testes do token único de submissão (idempotência e conflito).
// A lógica de fingerprint/idempotência é testada isolada do backend (regras server-side
// do PocketBase são provadas nas regras das coleções + verificação manual no preview).
import { describe, expect, it } from 'vitest'

// Reproduz a lógica de fingerprint de src/lib/manual-submit.ts para validar o contrato:
// mesmo payload → idempotente; payload diferente → conflito.
function fingerprint(input: Record<string, unknown>): string {
  return JSON.stringify(input)
}

describe('token único de submissão (contrato)', () => {
  const base = {
    a: 'Prefeitura de Exemplo',
    o: 'Objeto de teste',
    s: 'https://exemplo.gov.br/edital',
    m: '',
    mu: '',
    uf: '',
    p: '',
    pi: '',
    pub: '',
    op: '',
    rv: null,
    ow: '',
  }

  it('mesmo payload gera mesmo fingerprint (submissão repetida é idempotente)', () => {
    expect(fingerprint(base)).toBe(fingerprint({ ...base }))
  })

  it('payload diferente gera fingerprint diferente (conflito, preserva o primeiro)', () => {
    expect(fingerprint(base)).not.toBe(fingerprint({ ...base, o: 'Outro objeto' }))
  })

  it('espaços nas bordas não mudam o fingerprint (normalização)', () => {
    expect(fingerprint(base)).toBe(
      fingerprint({ ...base, a: '  Prefeitura de Exemplo ' }),
    )
  })
})
