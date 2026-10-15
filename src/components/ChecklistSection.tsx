// SPEC-F1-004 task 0447d729 — seção "Checklist da oportunidade" na ficha (CA-1-14/16).
// Checklist vivo: editar status/responsável/prazo com justificativa (humano); histórico
// de revisões por item (audit_events); promover rascunho de IA (dedupe); avisos RN-18.
import { useState } from 'react'
import {
  loadChecklist,
  loadAudit,
  editChecklistItem,
  createChecklistItem,
  type ChecklistRecord,
} from '@/services/checklist'
import { loadDrafts, type DraftRecord } from '@/services/preReading'
import { promoteDraftItems } from '@/lib/checklist'
import { canManageDocuments } from '@/lib/documents'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const STATUS_BADGE: Record<string, string> = {
  Conforme: 'bg-green-100 text-green-800',
  'Alerta de ajuste': 'bg-yellow-100 text-yellow-800',
  'Impeditivo potencial': 'bg-red-100 text-red-700',
  'Não aplicável': 'bg-gray-100 text-gray-700',
  'Aguardando evidência': 'bg-blue-100 text-blue-700',
  Validar: 'bg-orange-100 text-orange-700',
}

const CHECKLIST_STATUSES = [
  'Conforme',
  'Alerta de ajuste',
  'Impeditivo potencial',
  'Não aplicável',
  'Aguardando evidência',
  'Validar',
]

type AuditEntry = {
  id: string
  field_name: string
  old_value: string
  new_value: string
  justification: string
  actor_name: string
  created: string
}

export function ChecklistSection({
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
  const [items, setItems] = useState<ChecklistRecord[]>([])
  const [drafts, setDrafts] = useState<DraftRecord[]>([])
  const [loaded, setLoaded] = useState(-1)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [editForm, setEditForm] = useState({
    status: '',
    owner: '',
    deadline: '',
    justification: '',
  })
  const [auditFor, setAuditFor] = useState<string | null>(null)
  const [audit, setAudit] = useState<AuditEntry[] | null>(null)
  const canManage = canManageDocuments(userRole)

  if (loaded !== reloadKey) {
    setLoaded(reloadKey)
    loadChecklist(opportunityId)
      .then(setItems)
      .catch(() => setItems([]))
    loadDrafts(opportunityId)
      .then((all) =>
        setDrafts(
          all.filter((d) => d.state !== 'desatualizado').map((d) => ({ id: d.id, state: d.state })),
        ),
      )
      .catch(() => setDrafts([]))
  }

  const startEdit = (item: ChecklistRecord) => {
    setEditing(item.id)
    setEditForm({
      status: item.status,
      owner: item.owner || '',
      deadline: item.deadline || '',
      justification: '',
    })
  }

  const saveEdit = async () => {
    if (!editing) return
    setBusy(true)
    setError(null)
    try {
      const current = items.find((i) => i.id === editing)
      await editChecklistItem(editing, {
        status: editForm.status,
        owner: editForm.owner || null,
        deadline: editForm.deadline || null,
        justification: editForm.justification,
        version: current?.version ?? 1,
      })
      setEditing(null)
      onReload()
    } catch (err) {
      const message =
        (err as { response?: { message?: string } })?.response?.message ||
        (err as Error)?.message ||
        'Falha ao salvar a edição.'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const toggleAudit = async (itemId: string) => {
    if (auditFor === itemId) {
      setAuditFor(null)
      setAudit(null)
      return
    }
    setAuditFor(itemId)
    setAudit(null)
    try {
      const entries = (await loadAudit(itemId)) as AuditEntry[]
      setAudit(entries)
    } catch {
      setAudit([])
    }
  }

  // Promoção CLIENT-side: motor puro deduplica e normaliza (RN-18/19); criação via
  // API REST (createRule por papel). O servidor revalida papel e dedupe (índice unique).
  const promote = async () => {
    const draft = drafts[0]
    if (!draft) return
    setBusy(true)
    setError(null)
    try {
      const result = promoteDraftItems(
        draft,
        items.map((i) => i.description),
      )
      if (!result.ok || !result.items) throw new Error(result.error || 'Falha na promoção.')
      if (result.items.length === 0) {
        setError('Nenhum item novo — todos já existem no checklist (deduplicação).')
      } else {
        for (const item of result.items) {
          await createChecklistItem({
            opportunity_id: opportunityId,
            category: item.category,
            description: item.description,
            criticality: item.criticality,
            status: item.status,
            source_document_id: item.source_document_id,
            locator: item.locator,
            document_checksum: draft.document_checksum,
            confidence_json: item.confidence,
            owner: '',
            justification: item.justification,
            version: 1,
          })
        }
      }
      onReload()
    } catch (err) {
      const message =
        (err as { response?: { message?: string } })?.response?.message ||
        (err as Error)?.message ||
        'Falha ao promover o rascunho.'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold mb-2">Checklist da oportunidade</h2>

      {canManage && drafts.length > 0 && (
        <div className="mb-3">
          <Button size="sm" variant="outline" onClick={promote} disabled={busy}>
            {busy ? 'Promovendo…' : 'Promover sugestões da IA ao checklist'}
          </Button>
          <span className="text-xs text-muted-foreground ml-2">
            Itens repetidos não são criados duas vezes; todo item nasce como 'Validar'.
          </span>
        </div>
      )}

      {error && <p className="text-sm text-red-600 mb-2">{error}</p>}

      {items.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nenhum item no checklist.{' '}
          {canManage && drafts.length > 0
            ? 'Promova o rascunho da IA ou crie manualmente.'
            : 'O responsável pela análise ainda não montou o checklist.'}
        </p>
      )}

      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="border rounded-md p-3 bg-card">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2 py-0.5 rounded text-xs ${STATUS_BADGE[item.status] ?? ''}`}>
                {item.status}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-xs ${item.criticality === 'crítica' ? 'bg-red-100 text-red-700' : 'bg-gray-100'}`}
              >
                {item.criticality}
              </span>
              <strong className="text-sm">{item.description}</strong>
              {item.stale_at && (
                <span className="px-2 py-0.5 rounded text-xs bg-amber-100 text-amber-800">
                  ⚠ documento mudou — revisar
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {item.category}
              {item.locator && ` · ${item.locator}`}
              {item.owner && ` · responsável: ${item.owner}`}
              {item.deadline && ` · prazo: ${new Date(item.deadline).toLocaleDateString('pt-BR')}`}
            </p>
            <p className="text-xs text-muted-foreground">
              Última validação: {item.last_validated_by_name || '—'} ·{' '}
              {item.last_validated_at
                ? new Date(item.last_validated_at).toLocaleString('pt-BR')
                : '—'}
            </p>

            {canManage && editing !== item.id && (
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="outline" onClick={() => startEdit(item)}>
                  Editar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => toggleAudit(item.id)}>
                  {auditFor === item.id ? 'Fechar histórico' : 'Histórico'}
                </Button>
              </div>
            )}

            {editing === item.id && (
              <div className="mt-2 rounded border bg-muted/30 p-2 space-y-2">
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="text-xs space-y-1">
                    <span className="font-medium">Status</span>
                    <Select
                      value={editForm.status}
                      onValueChange={(value) => setEditForm((p) => ({ ...p, status: value }))}
                    >
                      <SelectTrigger className="h-8" aria-label="Status do item">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CHECKLIST_STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="font-medium">Responsável</span>
                    <Input
                      className="h-8"
                      value={editForm.owner}
                      onChange={(ev) => setEditForm((p) => ({ ...p, owner: ev.target.value }))}
                    />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="font-medium">Prazo</span>
                    <Input
                      className="h-8"
                      type="date"
                      value={editForm.deadline}
                      onChange={(ev) => setEditForm((p) => ({ ...p, deadline: ev.target.value }))}
                    />
                  </label>
                </div>
                <label className="text-xs space-y-1 block">
                  <span className="font-medium">Justificativa (obrigatória, ≥10 caracteres)</span>
                  <textarea
                    className="w-full text-sm border rounded p-1.5"
                    rows={2}
                    value={editForm.justification}
                    onChange={(ev) =>
                      setEditForm((p) => ({ ...p, justification: ev.target.value }))
                    }
                  />
                </label>
                <div className="flex gap-2">
                  <Button size="sm" onClick={saveEdit} disabled={busy}>
                    Salvar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                    Cancelar
                  </Button>
                </div>
              </div>
            )}

            {auditFor === item.id && audit && (
              <div className="mt-2 rounded border bg-muted/20 p-2">
                <p className="text-xs font-semibold mb-1">Histórico de revisões (imutável)</p>
                {audit.length === 0 && (
                  <p className="text-xs text-muted-foreground">Nenhuma revisão registrada.</p>
                )}
                <ul className="text-xs space-y-1">
                  {audit.map((entry) => (
                    <li key={entry.id}>
                      {new Date(entry.created).toLocaleString('pt-BR')} · {entry.actor_name} ·{' '}
                      <strong>{entry.field_name}</strong>:{' '}
                      {entry.old_value ? `"${entry.old_value}" → ` : ''}
                      {entry.new_value ? `"${entry.new_value}"` : '(limpo)'} · {entry.justification}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
