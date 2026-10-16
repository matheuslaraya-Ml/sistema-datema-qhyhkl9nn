// SPEC-F1-004 task 24bf2a2d — seção "Resumo rastreável" na ficha (CA-1-13/15).
// Gera rascunho por IA a partir de um documento ativo; exibe itens com citação
// (documento + localizador); pendências visíveis; estados 'rascunho/desatualizado'.
import { useEffect, useState } from 'react'
import {
  loadDrafts,
  generateDraft,
  parseItems,
  type DraftRecord,
  type DraftItems,
} from '@/services/preReading'
import { loadDocuments, type DocumentRecord } from '@/services/documents'
import { canManageDocuments } from '@/lib/documents'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const CATEGORY_LABEL: Record<string, string> = {
  identificação: 'Identificação',
  datas: 'Datas',
  técnica: 'Técnica',
  financeira: 'Financeira',
  operacional_logística: 'Operacional/Logística',
  equipamentos: 'Equipamentos',
  habilitação_participação: 'Habilitação/Participação',
  riscos: 'Riscos',
  documentos_ausentes: 'Documentos ausentes',
  próxima_ação: 'Próxima ação',
}

export function PreReadingSection({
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
  const [drafts, setDrafts] = useState<DraftRecord[]>([])
  const [docs, setDocs] = useState<DocumentRecord[]>([])
  const [loaded, setLoaded] = useState(-1)
  const [docId, setDocId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const canManage = canManageDocuments(userRole)

  if (loaded !== reloadKey) {
    setLoaded(reloadKey)
    loadDrafts(opportunityId)
      .then(setDrafts)
      .catch(() => setDrafts([]))
    loadDocuments(opportunityId)
      .then((records) => {
        const active = records.filter((d) => d.state !== 'Superado' && d.file)
        setDocs(active)
        if (!docId && active.length > 0) setDocId(active[0].id)
      })
      .catch(() => setDocs([]))
  }

  const generate = async () => {
    if (!docId) return
    setBusy(true)
    setError(null)
    try {
      await generateDraft(opportunityId, docId)
      onReload()
    } catch (err) {
      const message =
        (err as { response?: { message?: string } })?.response?.message ||
        (err as Error)?.message ||
        'Falha na geração.'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const latest = drafts[0]
  const items: DraftItems | null = latest ? parseItems(latest) : null
  const activeDocs = docs.filter((d) => d.file)

  // CA-1-13: render A4 — imprime somente o rascunho, uma página.
  const printDraft = () => {
    document.documentElement.classList.add('print-pre-reading')
    window.print()
    document.documentElement.classList.remove('print-pre-reading')
  }

  return (
    <section className="mt-6">
      {/* CA-1-13: na impressão, só o rascunho aparece (1 página A4, sem páginas em branco).
          Escopo por classe print-pre-reading setada no body pelo botão — os dois blocos
          @media print da ficha (Resumo + Parecer) não podem mais brigam entre si. */}
      <style>
        {
          '@media print { html.print-pre-reading, html.print-pre-reading body { height: 0 !important; overflow: hidden !important; } html.print-pre-reading body { visibility: hidden; } html.print-pre-reading #pre-reading-a4, html.print-pre-reading #pre-reading-a4 * { visibility: visible; } html.print-pre-reading #pre-reading-a4 { position: fixed; top: 0; left: 0; width: 100%; } }'
        }
      </style>
      <h2 className="text-lg font-semibold mb-2">Resumo rastreável (pré-leitura assistida)</h2>

      {canManage && activeDocs.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Select value={docId} onValueChange={setDocId}>
            <SelectTrigger className="h-9 w-72" aria-label="Documento base do resumo">
              <SelectValue placeholder="Escolha o documento" />
            </SelectTrigger>
            <SelectContent>
              {activeDocs.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.document_type} {d.version_label || ''} ({d.original_name || 'URL'})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" onClick={generate} disabled={busy || !docId}>
            {busy ? 'Gerando…' : 'Gerar rascunho com IA'}
          </Button>
          {latest && (
            <Button size="sm" variant="outline" onClick={printDraft}>
              Imprimir (A4)
            </Button>
          )}
          <span className="text-xs text-muted-foreground">
            Todo item nasce como sugestão ('Validar'); citação sem documento real é rejeitada.
          </span>
        </div>
      )}

      {error && <p className="text-sm text-red-600 mb-2">{error}</p>}

      {latest && (
        <div id="pre-reading-a4" className="rounded-md border bg-muted/30 p-3 space-y-3">
          <p className="text-sm">
            <strong>Rascunho</strong> · documento {latest.document_checksum.slice(0, 12)}… · prompt{' '}
            {latest.prompt_version} ·{' '}
            <span className={latest.state === 'desatualizado' ? 'text-amber-700 font-medium' : ''}>
              {latest.state === 'desatualizado'
                ? '⚠ desatualizado — nova versão do documento exige regeneração (RN-18)'
                : latest.state}
            </span>{' '}
            · por {latest.created_name} · {new Date(latest.created).toLocaleString('pt-BR')}
          </p>

          {items && items.summary_items.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-1">Resumo por categoria</h3>
              <ul className="text-sm space-y-1">
                {items.summary_items.map((item, index) => (
                  <li key={index}>
                    <strong>{CATEGORY_LABEL[item.category] ?? item.category}:</strong>{' '}
                    {item.statement}{' '}
                    {item.source_document_id && item.locator ? (
                      <span className="text-muted-foreground">
                        (fonte: doc {String(item.source_document_id).slice(0, 6)}…, {item.locator})
                      </span>
                    ) : (
                      <span className="text-amber-700">(não localizado — confira manualmente)</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {items && items.checklist_items.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-1">
                Checklist sugerido (tudo 'Validar' até revisão humana)
              </h3>
              <ul className="text-sm space-y-1">
                {items.checklist_items.map((item, index) => (
                  <li key={index}>
                    <span
                      className={`px-1.5 py-0.5 rounded text-xs ${item.criticality === 'crítica' ? 'bg-red-100 text-red-700' : 'bg-gray-100'}`}
                    >
                      {item.criticality}
                    </span>{' '}
                    <strong>{CATEGORY_LABEL[item.category] ?? item.category}:</strong>{' '}
                    {item.description}{' '}
                    <span className="text-muted-foreground">
                      [{item.status}
                      {item.locator ? `, ${item.locator}` : ''}
                      {item.justification ? `; ${item.justification}` : ''}]
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {!latest && (
        <p className="text-sm text-muted-foreground">
          {activeDocs.length === 0
            ? 'Nenhum documento com arquivo disponível — envie um edital na seção "Documentos e versões" para gerar o resumo.'
            : 'Nenhum rascunho ainda — escolha o documento e clique em "Gerar rascunho com IA".'}
        </p>
      )}
    </section>
  )
}
