import { describe, expect, it } from 'vitest'
import {
  sanitizeFileName,
  detectMagicType,
  isContentActive,
  validateUpload,
  applyVersioning,
  DOCUMENT_STATES,
  INVENTORY_STATES,
  DOCUMENT_TYPES,
  MAX_UPLOAD_BYTES,
  sha256Hex,
} from '../../src/lib/documents'

describe('SPEC-F1-003 task 935234f1 — documentos e versões', () => {
  it('limites e catálogos da SPEC', () => {
    expect(MAX_UPLOAD_BYTES).toBe(50 * 1024 * 1024)
    expect(DOCUMENT_STATES).toEqual([
      'Localizado',
      'Não localizado',
      'Ilegível',
      'Duplicado',
      'Superado',
      'Conflitante',
      'Validar',
    ])
    expect(INVENTORY_STATES).toEqual(DOCUMENT_STATES)
    expect(DOCUMENT_TYPES).toContain('edital')
    expect(DOCUMENT_TYPES).toContain('termo de referência/projeto básico')
    expect(DOCUMENT_TYPES).toContain('retificação')
  })

  it('nome hostil é sanitizado para exibição (nunca vira caminho)', () => {
    expect(sanitizeFileName('../../segredo.pdf')).toBe('segredo.pdf')
    expect(sanitizeFileName('..\\..\\windows\\system32.pdf')).toBe('system32.pdf')
    expect(sanitizeFileName('/etc/passwd')).toBe('passwd')
    expect(sanitizeFileName('edital\x00malicioso.pdf')).toBe('editalmalicioso.pdf')
    expect(sanitizeFileName('  Edital 001-2026.pdf  ')).toBe('Edital 001-2026.pdf')
  })

  it('detecta tipo real pelo magic bytes (assinatura, não extensão)', () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00])
    expect(detectMagicType(pdf)).toBe('pdf')
    expect(detectMagicType(zip)).toBe('zip')
    expect(detectMagicType(new Uint8Array([0x00, 0x01, 0x02]))).toBe('desconhecido')
  })

  it('extensão forjada é rejeitada (declara PDF, conteúdo é zip)', () => {
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04])
    const result = validateUpload({
      fileName: 'edital.pdf',
      size: 1000,
      bytes: zip,
      declaredType: 'edital',
    })
    expect(result.ok).toBe(false)
    expect(result.error).toContain('xtensão')
  })

  it('conteúdo ativo (macros vbaProject) é rejeitado', () => {
    const vba = new Uint8Array([
      0x50, 0x4b, 0x03, 0x04, ...new TextEncoder().encode('word/vbaProject.bin'),
    ])
    expect(isContentActive(vba)).toBe(true)
    const clean = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01, 0x02])
    expect(isContentActive(clean)).toBe(false)
  })

  it('limite de 50 MiB: aceita no limite e rejeita 1 byte acima', () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])
    expect(
      validateUpload({ fileName: 'a.pdf', size: MAX_UPLOAD_BYTES, bytes: pdf, declaredType: 'edital' }).ok,
    ).toBe(true)
    const above = validateUpload({
      fileName: 'a.pdf',
      size: MAX_UPLOAD_BYTES + 1,
      bytes: pdf,
      declaredType: 'edital',
    })
    expect(above.ok).toBe(false)
    expect(above.error).toContain('50 MiB')
  })

  it('arquivo ilegível/desconhecido vira estado Ilegível (isolado, não confirmado)', () => {
    const lixo = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x00, 0xff, 0xfe])
    const result = validateUpload({ fileName: 'documento.txt', size: 7, bytes: lixo, declaredType: 'outro' })
    expect(result.ok).toBe(true)
    expect(result.value.state).toBe('Ilegível')
    expect(result.value.error_code).toBe('unknown_signature')
  })

  it('upload válido produz metadados completos (nome sanitizado, tipo, estado Localizado)', () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
    const result = validateUpload({
      fileName: '  ../../Edital 001-2026.pdf ',
      size: 1024,
      bytes: pdf,
      declaredType: 'edital',
    })
    expect(result.ok).toBe(true)
    expect(result.value.original_name).toBe('Edital 001-2026.pdf')
    expect(result.value.detected_type).toBe('pdf')
    expect(result.value.state).toBe('Localizado')
  })

  it('sha256Hex produz hash correto (vetores conhecidos) sobre bytes', () => {
    const encoder = new TextEncoder()
    expect(sha256Hex(encoder.encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
    expect(sha256Hex(encoder.encode(''))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    )
  })

  it('mesmo conteúdo → mesmo checksum (base da duplicata RN-11)', () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46])
    expect(sha256Hex(pdf)).toBe(sha256Hex(new Uint8Array([0x25, 0x50, 0x44, 0x46])))
  })

  it('tipos aceitos: PDF, DOCX, XLSX, CSV, TXT (SPEC)', () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04])
    const text = new TextEncoder().encode('coluna;valor\n1;2')
    expect(validateUpload({ fileName: 'a.pdf', size: 10, bytes: pdf, declaredType: 'edital' }).ok).toBe(true)
    expect(validateUpload({ fileName: 'b.docx', size: 10, bytes: zip, declaredType: 'edital' }).ok).toBe(true)
    expect(validateUpload({ fileName: 'c.xlsx', size: 10, bytes: zip, declaredType: 'edital' }).ok).toBe(true)
    expect(validateUpload({ fileName: 'd.csv', size: 10, bytes: text, declaredType: 'outro' }).ok).toBe(true)
    expect(validateUpload({ fileName: 'e.txt', size: 10, bytes: text, declaredType: 'outro' }).ok).toBe(true)
    const result = validateUpload({ fileName: 'virus.exe', size: 10, bytes: pdf, declaredType: 'edital' })
    expect(result.ok).toBe(false)
    expect(result.error).toContain('Tipo de arquivo não permitido')
  })

  it('URL de referência é apenas http/https (javascript: rejeitado)', () => {
    expect(
      validateUpload({ fileName: '', size: 0, bytes: null, referenceUrl: 'javascript:alert(1)' }).ok,
    ).toBe(false)
    expect(
      validateUpload({ fileName: '', size: 0, bytes: null, referenceUrl: 'https://portal.gov.br/doc.pdf' }).ok,
    ).toBe(true)
  })

  it('CA-1-12: retificação marca anterior como Superado e sinaliza reconferência', () => {
    const previous = { id: 'doc-1', document_type: 'edital', version_label: 'v1', state: 'Localizado' }
    const next = {
      id: 'doc-2',
      document_type: 'edital',
      version_label: 'v2',
      state: 'Localizado',
      supersedes: 'doc-1',
    }
    const result = applyVersioning(previous, next)
    expect(result.previousState).toBe('Superado')
    expect(result.recheck).toBe(true)
    expect(next.state).toBe('Localizado')
  })
})
