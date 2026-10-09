// SPEC-F1-003 task 935234f1 — seção de documentos e inventário na ficha (CA-1-10/11/12).
// Upload seguro no cliente: checksum SHA-256 (crypto.subtle) e assinatura (magic bytes)
// calculados ANTES do envio; o hook server-side revalida tudo. Inventário esperado vs
// recebido; retificação marca anterior como Superado (CA-1-12).
import { useEffect, useRef, useState } from 'react'
import {
  uploadDocument,
  updateInventoryState,
  loadDocuments,
  loadInventory,
  fileUrl,
  fileToken,
  type DocumentRecord,
  type InventoryItem,
} from '@/services/documents'
import {
  sha256Hex,
  detectMagicType,
  canManageDocuments,
  DOCUMENT_TYPES,
  INVENTORY_STATES,
  MAX_UPLOAD_BYTES,
} from '@/lib/documents'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const STATE_BADGE: Record<string, string> = {
  Localizado: 'bg-green-100 text-green-800',
  'Não localizado': 'bg-gray-100 text-gray-700',
  Ilegível: 'bg-red-100 text-red-700',
  Duplicado: 'bg-yellow-100 text-yellow-800',
  Superado: 'bg-gray-200 text-gray-600',
  Conflitante: 'bg-orange-100 text-orange-700',
  Validar: 'bg-blue-100 text-blue-700',
}

export function DocumentsSection({
  opportunityId,
  userRole,
  reloadKey,
  onReload,
}: {
  opportunityId: string
  userRole: string
  reloadKey: number
  onReload: () => void
}) {
  const [docs, setDocs] = useState<DocumentRecord[]>([])
  const [inventory, setInventory] = useState<InventoryItem[]>([])
  const [loaded, setLoaded] = useState(-1)
  const [form, setForm] = useState({
    document_type: 'edital',
    reference_url: '',
    version_label: '',
    supersedes: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const canManage = canManageDocuments(userRole)

  // Token de arquivo (download protegido): buscado uma vez por seção.
  useEffect(() => {
    let active = true
    fileToken().then((value) => {
      if (active) setToken(value)
    })
    return () => {
      active = false
    }
  }, [])

  // Carrega documentos e inventário (reloadKey dispara recarga após cada ação).
  if (loaded !== reloadKey) {
    setLoaded(reloadKey)
    loadDocuments(opportunityId)
      .then(setDocs)
      .catch(() => setDocs([]))
    loadInventory(opportunityId)
      .then(setInventory)
      .catch(() => setInventory([]))
  }

  const submit = async () => {
    const file = fileRef.current?.files?.[0] ?? null
    setBusy(true)
    setError(null)
    try {
      let checksum = ''
      let detected = ''
      let name = ''
      if (file) {
        if (file.size > MAX_UPLOAD_BYTES) {
          throw new Error('Arquivo excede o limite de 50 MiB.')
        }
        const bytes = new Uint8Array(await file.arrayBuffer())
        checksum = sha256Hex(bytes)
        detected = detectMagicType(bytes)
        name = file.name
      }
      await uploadDocument({
        opportunityId,
        documentType: form.document_type,
        file,
        referenceUrl: form.reference_url,
        versionLabel: form.version_label,
        supersedes: form.supersedes,
        checksum,
        detectedType: detected,
        originalName: name,
      })
      setForm({
        document_type: form.document_type,
        reference_url: '',
        version_label: '',
        supersedes: '',
      })
      if (fileRef.current) fileRef.current.value = ''
      onReload()
    } catch (err) {
      const message =
        (err as { response?: { message?: string } })?.response?.message ||
        (err as Error)?.message ||
        'Não foi possível registrar o documento.'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const markState = async (id: string, state: string) => {
    setBusy(true)
    try {
      await updateInventoryState(id, state)
      onReload()
    } finally {
      setBusy(false)
    }
  }

  const addExpected = async (documentType: string) => {
    setBusy(true)
    try {
      await import('@/services/documents').then((m) =>
        m.createInventoryItem(opportunityId, documentType),
      )
      onReload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold mb-2">Documentos e versões</h2>

      {inventory.length > 0 && (
        <div className="mb-4 overflow-x-auto">
          <table className="w-full text-sm border">
            <thead>
              <tr className="bg-muted/50 text-left">
                <th className="py-1 px-2">Tipo</th>
                <th className="py-1 px-2">Estado</th>
                <th className="py-1 px-2">Nota</th>
              </tr>
            </thead>
            <tbody>
              {inventory.map((item) => (
                <tr key={item.id} className="border-t">
                  <td className="py-1 px-2">{item.document_type}</td>
                  <td className="py-1 px-2">
                    {canManage ? (
                      <Select
                        value={item.state}
                        onValueChange={(value) => markState(item.id, value)}
                      >
                        <SelectTrigger
                          className="h-8 w-40"
                          aria-label={`Estado de ${item.document_type}`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {INVENTORY_STATES.map((state) => (
                            <SelectItem key={state} value={state}>
                              {state}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <span className={`px-2 py-0.5 rounded ${STATE_BADGE[item.state] ?? ''}`}>
                        {item.state}
                      </span>
                    )}
                  </td>
                  <td className="py-1 px-2 text-muted-foreground">{item.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canManage && (
        <div className="mb-4">
          <Select
            value={form.document_type}
            onValueChange={(value) => setForm((p) => ({ ...p, document_type: value }))}
          >
            <SelectTrigger className="h-9 w-64" aria-label="Adicionar item esperado">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DOCUMENT_TYPES.map((tipo) => (
                <SelectItem key={tipo} value={tipo}>
                  {tipo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="outline"
            className="ml-2"
            disabled={busy}
            onClick={() => addExpected(form.document_type)}
          >
            + Adicionar ao inventário
          </Button>
        </div>
      )}

      {docs.length > 0 && (
        <ul className="space-y-3 text-sm mb-4">
          {docs.map((doc) => (
            <li key={doc.id} className="border-b border-border/50 pb-2">
              <p>
                <strong>{doc.document_type}</strong> {doc.version_label && `· ${doc.version_label}`}{' '}
                <span className={`px-2 py-0.5 rounded ${STATE_BADGE[doc.state] ?? ''}`}>
                  {doc.state}
                </span>
              </p>
              <p className="text-muted-foreground break-all">
                {doc.original_name || doc.reference_url}
                {doc.checksum && ` · SHA-256 ${doc.checksum.slice(0, 12)}…`}
              </p>
              {doc.file && (
                <a
                  href={fileUrl(doc, token)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm underline"
                  download={doc.original_name || true}
                >
                  Baixar arquivo
                </a>
              )}
              {doc.reference_url && !doc.file && (
                <a
                  href={doc.reference_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm underline"
                >
                  Abrir referência
                </a>
              )}
              <p className="text-xs text-muted-foreground">
                {doc.uploaded_name} ·{' '}
                {new Date(doc.uploaded_at || doc.created).toLocaleString('pt-BR')}
              </p>
            </li>
          ))}
        </ul>
      )}
      {docs.length === 0 && (
        <p className="text-sm text-muted-foreground mb-4">Nenhum documento vinculado ainda.</p>
      )}

      {canManage && (
        <div className="rounded-md border bg-muted/30 p-3 space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm space-y-1">
              <span className="font-medium">Tipo do documento</span>
              <Select
                value={form.document_type}
                onValueChange={(value) => setForm((p) => ({ ...p, document_type: value }))}
              >
                <SelectTrigger aria-label="Tipo do documento">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOCUMENT_TYPES.map((tipo) => (
                    <SelectItem key={tipo} value={tipo}>
                      {tipo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="text-sm space-y-1">
              <span className="font-medium">Versão (ex.: v2, retificação 1)</span>
              <Input
                value={form.version_label}
                onChange={(e) => setForm((p) => ({ ...p, version_label: e.target.value }))}
              />
            </label>
          </div>
          <label className="text-sm space-y-1 block">
            <span className="font-medium">Arquivo (PDF, DOCX, XLSX, CSV, TXT — até 50 MiB)</span>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx,.xlsx,.csv,.txt"
              className="block w-full text-sm border rounded p-1.5"
            />
          </label>
          <label className="text-sm space-y-1 block">
            <span className="font-medium">
              Ou URL de referência (http/https, sem download pelo sistema)
            </span>
            <Input
              value={form.reference_url}
              onChange={(e) => setForm((p) => ({ ...p, reference_url: e.target.value }))}
              placeholder="https://…"
            />
          </label>
          {docs.some((d) => d.state !== 'Superado') && (
            <label className="text-sm space-y-1 block">
              <span className="font-medium">Retifica o documento (CA-1-12):</span>
              <Select
                value={form.supersedes}
                onValueChange={(value) => setForm((p) => ({ ...p, supersedes: value }))}
              >
                <SelectTrigger className="h-9" aria-label="Documento anterior">
                  <SelectValue placeholder="— nenhum (documento novo)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">— nenhum (documento novo)</SelectItem>
                  {docs
                    .filter((d) => d.state !== 'Superado')
                    .map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.document_type} {d.version_label || ''} ({d.original_name || 'URL'})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </label>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={submit} disabled={busy}>
              {busy ? 'Registrando…' : 'Registrar documento'}
            </Button>
            <span className="text-xs text-muted-foreground">
              Checksum calculado no envio; cópia idêntica vira Duplicado; retificação marca a
              anterior como Superado.
            </span>
          </div>
        </div>
      )}
    </section>
  )
}
