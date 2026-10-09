// SPEC-F1-003 task 935234f1 — documentos e versões (CA-1-10 + recortes CA-1-11/12).
// Módulo puro: sanitização de nome, detecção de tipo por assinatura (magic bytes),
// detecção de conteúdo ativo, validação de upload, SHA-256 e regras de versão.
// RN-14: nome interno é opaco; o nome original só aparece sanitizado. Nunca executar
// o conteúdo enviado. RN-11: checksum deduplica cópias binárias. CA-1-12: retificação
// marca a versão anterior como Superado e sinaliza reconferência, sem apagar nada.
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024 // 50 MiB (SPEC)

export const DOCUMENT_TYPES = [
  'aviso',
  'edital',
  'termo de referência/projeto básico',
  'planilha',
  'especificação técnica',
  'cronograma',
  'minuta',
  'matriz de riscos',
  'retificação',
  'esclarecimento',
  'ata',
  'anexo',
  'outro',
] as const

export type DocumentType = (typeof DOCUMENT_TYPES)[number]

export const DOCUMENT_STATES = [
  'Localizado',
  'Não localizado',
  'Ilegível',
  'Duplicado',
  'Superado',
  'Conflitante',
  'Validar',
] as const

export type DocumentState = (typeof DOCUMENT_STATES)[number]

// Estados do item do inventário (esperado vs recebido) — mesmo catálogo.
export const INVENTORY_STATES = DOCUMENT_STATES

const REVIEWER_ROLES = ['comercial_licitacoes', 'engenharia'] as const

export function canManageDocuments(role: string | null | undefined): boolean {
  return (REVIEWER_ROLES as readonly string[]).includes(String(role))
}

// Extensões de texto aceitas pela SPEC; binários validados por assinatura.
const TEXT_EXTENSIONS = ['.csv', '.txt']
const BINARY_EXTENSIONS: Record<string, string> = {
  '.pdf': 'pdf',
  '.docx': 'zip',
  '.xlsx': 'zip',
}

export function fileExtension(name: string): string {
  const sanitized = sanitizeFileName(name)
  const dot = sanitized.toLowerCase().lastIndexOf('.')
  if (dot <= 0) return ''
  return sanitized.slice(dot)
}

// Remove caminho (/, \, .., NUL) e control chars; preserva o nome para exibição.
export function sanitizeFileName(name: string): string {
  let value = String(name ?? '')
  value = value.replace(/\\/g, '/')
  value = value.split('/').pop() || ''
  // eslint-disable-next-line no-control-regex
  value = value.replace(/[\u0000-\u001f\u007f]/g, '')
  return value.trim()
}

// Detecta o tipo real pelo magic bytes — a extensão não é prova (SPEC: validar
// assinatura/conteúdo além da extensão).
export function detectMagicType(bytes: Uint8Array): 'pdf' | 'zip' | 'desconhecido' {
  const head = bytes.slice(0, 8)
  if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) {
    return 'pdf'
  }
  if (
    head[0] === 0x50 &&
    head[1] === 0x4b &&
    (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07)
  ) {
    return 'zip'
  }
  return 'desconhecido'
}

// Conteúdo ativo (SPEC/RN-14): macros vbaProject em DOCX/XLSX ou scripts em qualquer
// container zip. Busca os marcadores nos primeiros 64 KiB (nomes de entrada ficam no início).
export function isContentActive(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 65536)
  const head = bytes.slice(0, limit)
  let text = ''
  const CH = 4096
  for (let i = 0; i < head.length; i += CH) {
    text += String.fromCharCode(...head.slice(i, i + CH))
  }
  const markers = ['vbaProject.bin', 'vbaData.xml', '<script']
  return markers.some((marker) => text.includes(marker))
}

export type UploadValidation =
  | {
      ok: true
      value: {
        original_name: string
        detected_type: 'pdf' | 'zip' | 'text'
        state: DocumentState
        error_code: string | null
        reference_url: string | null
      }
    }
  | { ok: false; error: string }

export function validateUpload(input: {
  fileName?: string | null | undefined
  size?: number | null | undefined
  bytes?: Uint8Array | null | undefined
  declaredType?: string | null | undefined
  referenceUrl?: string | null | undefined
}): UploadValidation {
  const referenceUrl = String(input.referenceUrl ?? '').trim()
  const fileName = String(input.fileName ?? '').trim()
  // Vínculo por URL (sem arquivo): apenas referência http/https (RN-14A).
  if (!fileName && referenceUrl) {
    try {
      const url = new URL(referenceUrl)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return { ok: false, error: 'URL de referência deve ser http/https.' }
      }
    } catch {
      return { ok: false, error: 'URL de referência inválida.' }
    }
    return {
      ok: true,
      value: {
        original_name: '',
        detected_type: 'text',
        state: 'Localizado',
        error_code: null,
        reference_url: referenceUrl,
      },
    }
  }

  if (!fileName && !referenceUrl) {
    return { ok: false, error: 'Informe o arquivo ou a URL de referência.' }
  }

  const originalName = sanitizeFileName(fileName)
  if (!originalName) {
    return { ok: false, error: 'Nome do arquivo inválido.' }
  }

  const extension = fileExtension(originalName)
  const isText = TEXT_EXTENSIONS.includes(extension)
  const isBinary = Object.keys(BINARY_EXTENSIONS).includes(extension)
  if (!isText && !isBinary) {
    return { ok: false, error: 'Tipo de arquivo não permitido. Use PDF, DOCX, XLSX, CSV ou TXT.' }
  }

  const size = Number(input.size ?? 0)
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: 'Arquivo vazio ou tamanho inválido.' }
  }
  if (size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: 'Arquivo excede o limite de 50 MiB.' }
  }

  const bytes = input.bytes ?? null
  let detected: 'pdf' | 'zip' | 'text' | 'desconhecido' = 'desconhecido'
  if (bytes && bytes.length > 0) {
    detected = detectMagicType(bytes)
    if (isBinary) {
      const expected = BINARY_EXTENSIONS[extension]
      if (detected !== expected) {
        return { ok: false, error: 'Extensão não corresponde ao conteúdo real do arquivo.' }
      }
    }
    if (isContentActive(bytes)) {
      return { ok: false, error: 'Arquivo contém conteúdo ativo (macros/scripts) e foi rejeitado.' }
    }
  } else if (isBinary) {
    return { ok: false, error: 'Conteúdo do arquivo não recebido para validação.' }
  }

  // Binário com assinatura válida e texto (CSV/TXT): Localizado. Binário/lixo sem
  // assinatura conhecida: Ilegível (isolado com código de erro, nunca confirmado).
  const state: DocumentState = detected === 'desconhecido' ? 'Ilegível' : 'Localizado'
  return {
    ok: true,
    value: {
      original_name: originalName,
      detected_type: detected === 'desconhecido' ? 'text' : detected,
      state,
      error_code: state === 'Ilegível' ? 'unknown_signature' : null,
      reference_url: null,
    },
  }
}

// CA-1-12/RN-12: retificação marca a versão anterior como Superado e sinaliza
// reconferência — sem apagar versão anterior.
export function applyVersioning(
  previous: { state: string },
  next: { supersedes?: string | null },
): { previousState: string; recheck: boolean } {
  if (next.supersedes) {
    return { previousState: 'Superado', recheck: true }
  }
  return { previousState: previous.state, recheck: false }
}

// SHA-256 puro-JS (o runtime de hooks não expõe crypto de bytes). Implementação
// byte-oriented do algoritmo padrão, provada contra vetores conhecidos e contra o
// crypto nativo do Node no harness (mesmos bits no goja: operações bitwise ES).
export function sha256Hex(bytes: Uint8Array): string {
  const maxWord = 4294967296
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n))

  const bitLength = bytes.length * 8
  const totalWords = ((bytes.length + 9 + 63) >> 6) << 4 || 16
  const words: number[] = []
  for (let i = 0; i < bytes.length; i++) {
    words[i >> 2] = (words[i >> 2] || 0) | (bytes[i] << ((3 - (i % 4)) * 8))
  }
  words[bytes.length >> 2] =
    (words[bytes.length >> 2] || 0) | (0x80 << ((3 - (bytes.length % 4)) * 8))
  words[totalWords - 1] = bitLength % maxWord
  words[totalWords - 2] = Math.floor(bitLength / maxWord)
  for (let i = 0; i < totalWords; i++) words[i] = words[i] || 0

  let H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]
  for (let j = 0; j < totalWords; j += 16) {
    const w = words.slice(j, j + 16)
    const oldHash = H.slice()
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15] ?? 0
      const w2 = w[i - 2] ?? 0
      const a = H[0]
      const e = H[4]
      const t1 =
        H[7] +
        (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) +
        ((e & H[5]) ^ (~e & H[6])) +
        K[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10))) |
              0)
      const t2 =
        (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & H[1]) ^ (a & H[2]) ^ (H[1] & H[2]))
      H = [(t1 + t2) | 0].concat(H)
      H[4] = (H[4] + t1) | 0
      H.pop()
    }
    for (let i = 0; i < 8; i++) H[i] = (H[i] + oldHash[i]) | 0
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('')
}
