// SPEC-F1-003 task 935234f1 — documentos e inventário (CA-1-10/11/12).
import pb from '@/lib/pocketbase/client'

export interface DocumentRecord {
  id: string
  opportunity_id: string
  document_type: string
  original_name: string
  file: string
  reference_url: string | null
  version_label: string
  supersedes: string | null
  state: string
  error_code: string | null
  checksum: string
  uploaded_name: string
  uploaded_at: string
  created: string
}

export interface InventoryItem {
  id: string
  opportunity_id: string
  document_type: string
  required: boolean
  state: string
  document_id: string | null
  note: string
  checked_name: string
  checked_at: string
}

export async function loadDocuments(opportunityId: string): Promise<DocumentRecord[]> {
  if (!opportunityId) return []
  const safeFilter = pb.filter('opportunity_id = {:id}', { id: opportunityId })
  return (await pb
    .collection('documents')
    .getFullList({ filter: safeFilter, sort: '-created' })) as unknown as DocumentRecord[]
}

export async function loadInventory(opportunityId: string): Promise<InventoryItem[]> {
  if (!opportunityId) return []
  const safeFilter = pb.filter('opportunity_id = {:id}', { id: opportunityId })
  return (await pb
    .collection('document_inventory')
    .getFullList({ filter: safeFilter, sort: 'document_type' })) as unknown as InventoryItem[]
}

export async function createInventoryItem(
  opportunityId: string,
  documentType: string,
): Promise<InventoryItem> {
  return (await pb.collection('document_inventory').create({
    opportunity_id: opportunityId,
    document_type: documentType,
    required: true,
    state: 'Não localizado',
  })) as unknown as InventoryItem
}

export async function updateInventoryState(id: string, state: string): Promise<InventoryItem> {
  return (await pb
    .collection('document_inventory')
    .update(id, { state })) as unknown as InventoryItem
}

export interface UploadInput {
  opportunityId: string
  documentType: string
  file: File | null
  referenceUrl: string
  versionLabel: string
  supersedes: string
  checksum: string
  detectedType: string
  originalName: string
}

export async function uploadDocument(input: UploadInput): Promise<DocumentRecord> {
  const form = new FormData()
  form.append('opportunity_id', input.opportunityId)
  form.append('document_type', input.documentType)
  if (input.file) form.append('file', input.file)
  if (input.originalName) form.append('original_name', input.originalName)
  if (input.referenceUrl) form.append('reference_url', input.referenceUrl)
  if (input.versionLabel) form.append('version_label', input.versionLabel)
  if (input.supersedes) form.append('supersedes', input.supersedes)
  if (input.checksum) form.append('checksum', input.checksum)
  if (input.detectedType) form.append('detected_type', input.detectedType)
  return (await pb.collection('documents').create(form)) as unknown as DocumentRecord
}

// Download protegido: exige token de arquivo (autorização por sessão), nunca URL pública.
// O token vem de pb.files.getToken() (POST /api/files/token) e é buscado UMA vez por
// seção; a montagem da URL é síncrona para uso direto no href.
export async function fileToken(): Promise<string> {
  try {
    return await pb.files.getToken()
  } catch {
    return ''
  }
}

export function fileUrl(record: DocumentRecord, token: string): string {
  if (!record.file) return ''
  const suffix = token ? `?token=${token}` : ''
  return `${pb.baseURL}/api/files/documents/${record.id}/${record.file}${suffix}`
}
