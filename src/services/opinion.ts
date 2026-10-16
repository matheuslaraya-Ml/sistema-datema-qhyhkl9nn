// SPEC-F1-005 task c9ebb65e — serviço do parecer rastreável (client-side).
import pb from '@/lib/pocketbase/client'

export interface OpinionRecord {
  id: string
  opportunity_id: string
  input_hash: string
  version: number
  content_json: unknown
  recommendation: string
  pendencies_json: unknown
  generated_name: string
  created: string
}

export interface OpinionContent {
  oportunidade: {
    id: string
    objeto: string
    orgao: string
    origem: string
    modalidade: string
    criada_em: string
  }
  prioridade: {
    referencia: string
    sugestao: string
    confianca: number | null
    eixos: unknown[]
    data: string
  } | null
  confirmacoes: Array<{ referencia: string; estado: string; data: string; conferente: string }>
  documentos: Array<{
    referencia: string
    tipo: string
    estado: string
    checksum: string
    versao: string
  }>
  resumo: {
    referencia: string
    estado: string
    checksum: string
    prompt_version: string
    itens_resumo: number
    itens_checklist: number
  } | null
  checklist: {
    total: number
    criticos: number
    pendentes: number
    desatualizados: number
    itens: Array<{
      referencia: string
      descricao: string
      criticidade: string
      status: string
      desatualizado: boolean
    }>
  }
  pendencias: string[]
  recomendacao: { valor: string; justificativa: string; aviso: string }
}

export async function loadOpinions(opportunityId: string): Promise<OpinionRecord[]> {
  if (!opportunityId) return []
  const safeFilter = pb.filter('opportunity_id = {:id}', { id: opportunityId })
  return (await pb
    .collection('opinions')
    .getFullList({ filter: safeFilter, sort: '-version' })) as unknown as OpinionRecord[]
}

export function parseContent(opinion: OpinionRecord): OpinionContent | null {
  try {
    const raw = opinion.content_json
    const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw
    if (!parsed || !parsed.oportunidade || !parsed.recomendacao) return null
    return parsed as OpinionContent
  } catch {
    return null
  }
}

export async function generateOpinion(
  opportunityId: string,
): Promise<{ cached: boolean; opinion_id: string; version: number; recommendation?: string }> {
  return (await pb.send('/backend/v1/opinion/generate', {
    method: 'POST',
    body: { opportunity_id: opportunityId },
  })) as unknown as {
    cached: boolean
    opinion_id: string
    version: number
    recommendation?: string
  }
}
