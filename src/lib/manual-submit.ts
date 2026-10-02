// SPEC-F1-001 — cadastro manual: token único de submissão por usuário/formulário.
// Token repetido com payload igual → idempotente (retorna o registro original).
// Token repetido com payload diferente → conflito; o primeiro registro é preservado.
import pb from '@/lib/pocketbase/client'
import type { Opportunity } from './opportunities'

interface ManualInput {
  agency_name: string
  object: string
  source_url: string
  modality?: string
  municipality?: string
  state?: string
  process_number?: string
  public_identifier?: string
  published_at?: string
  opening_at?: string
  reference_value?: number
  owner?: string
}

export type SubmitResult =
  | { kind: 'created'; record: Opportunity }
  | { kind: 'duplicate_same'; record: Opportunity }
  | { kind: 'conflict'; record: Opportunity }

const TOKEN_KEY = 'datema_submit_token'

export function newSubmitToken(): string {
  const token = crypto.randomUUID()
  sessionStorage.setItem(TOKEN_KEY, token)
  return token
}

function currentToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY)
}

function fingerprint(input: ManualInput): string {
  return JSON.stringify({
    a: input.agency_name.trim(),
    o: input.object.trim(),
    s: input.source_url.trim(),
    m: input.modality?.trim() ?? '',
    mu: input.municipality?.trim() ?? '',
    uf: input.state?.trim() ?? '',
    p: input.process_number?.trim() ?? '',
    pi: input.public_identifier?.trim() ?? '',
    pub: input.published_at ?? '',
    op: input.opening_at ?? '',
    rv: input.reference_value ?? null,
    ow: input.owner?.trim() ?? '',
  })
}

export async function submitManualOpportunity(input: ManualInput): Promise<SubmitResult> {
  const token = currentToken()
  if (!token) throw new Error('Token de submissão ausente; recarregue o formulário.')

  // Token já usado? Busca o source_event correspondente.
  const existing = await pb.collection('source_events').getList(1, 1, {
    filter: pb.filter('detail ~ {:token} && event_type = "MANUAL_CREATE"', { token }),
  })

  if (existing.items.length > 0) {
    const eventId = existing.items[0]
    const oppId = (eventId.opportunity_id as unknown as string) || ''
    const record = (await pb.collection('opportunities').getOne(oppId)) as unknown as Opportunity
    if (eventId.detail?.includes(fingerprint(input))) {
      return { kind: 'duplicate_same', record } // idempotente
    }
    return { kind: 'conflict', record } // payload diferente: preserva o primeiro
  }

  // Criação nova (regras server-side exigem papel comercial_licitacoes).
  const created = (await pb.collection('opportunities').create({
    pncp_control_number: null, // entrada manual nunca define número PNCP
    source_type: 'MANUAL',
    source_url: input.source_url.trim(),
    process_number: input.process_number?.trim() || null,
    public_identifier: input.public_identifier?.trim() || null,
    agency_name: input.agency_name.trim(),
    object: input.object.trim(),
    modality: input.modality?.trim() || null,
    municipality: input.municipality?.trim() || null,
    state: input.state?.trim() || null,
    published_at: input.published_at || null,
    opening_at: input.opening_at || null,
    reference_value: input.reference_value ?? null,
    owner: input.owner?.trim() || null,
    status: 'Nova',
  })) as unknown as Opportunity

  // Evento de origem com token + fingerprint para idempotência/conflito.
  await pb.collection('source_events').create({
    opportunity_id: created.id,
    event_type: 'MANUAL_CREATE',
    source_url: input.source_url.trim(),
    detail: `token=${token};fp=${fingerprint(input)}`,
    created_by: pb.authStore.record?.id,
  })

  // Auditoria
  await pb.collection('audit_events').create({
    entity: 'opportunity',
    entity_id: created.id,
    action: 'create',
    justification: 'Cadastro manual de oportunidade',
    actor_id: pb.authStore.record?.id,
  })

  // Consome o token: nova submissão exige token novo.
  sessionStorage.removeItem(TOKEN_KEY)
  return { kind: 'created', record: created }
}
