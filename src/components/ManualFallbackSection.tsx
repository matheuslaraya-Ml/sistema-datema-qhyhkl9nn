// SPEC-F1-005 task 4a8daf25 — formulário manual de fallback (CA-1-25).
// Registro manual idempotente: repetido reconcilia sem duplicar; a resposta
// mostra se criou ou reconciliou. Acesso: Comercial/Licitações e Engenharia.
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import pb from '@/lib/pocketbase/client'
import { canManageDocuments } from '@/lib/documents'

export function ManualFallbackSection({ userRole }: { userRole: string }) {
  const [object, setObject] = useState('')
  const [agency, setAgency] = useState('')
  const [url, setUrl] = useState('')
  const [pncp, setPncp] = useState('')
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const canManage = canManageDocuments(userRole)

  if (!canManage) return null

  const submit = async () => {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const res = (await pb.send('/backend/v1/manual/reconcile', {
        method: 'POST',
        body: { object, agency_name: agency, source_url: url, pncp_control_number: pncp },
      })) as unknown as { created: boolean; opportunity_id: string; message?: string }
      setResult(
        res.created
          ? 'Oportunidade criada (' + res.opportunity_id + ').'
          : res.message || 'Registro já existia — reconciliado sem duplicar.',
      )
    } catch (err) {
      setError(
        (err as { response?: { message?: string } })?.response?.message ||
          (err as Error)?.message ||
          'Falha no registro.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold mb-2">Registro manual (fallback)</h2>
      <p className="text-sm text-muted-foreground mb-2">
        Use quando a importação automática estiver indisponível. Enviar o mesmo registro de novo não
        cria duplicata — o sistema reconcilia.
      </p>
      {error && <p className="text-sm text-red-600 mb-2">{error}</p>}
      {result && <p className="text-sm text-green-700 mb-2">{result}</p>}
      <div className="rounded-md border p-3 space-y-2">
        <input
          className="w-full rounded border p-2 text-sm"
          placeholder="Objeto da licitação"
          value={object}
          onChange={(e) => setObject(e.target.value)}
        />
        <input
          className="w-full rounded border p-2 text-sm"
          placeholder="Órgão"
          value={agency}
          onChange={(e) => setAgency(e.target.value)}
        />
        <input
          className="w-full rounded border p-2 text-sm"
          placeholder="URL de origem (http/https)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <input
          className="w-full rounded border p-2 text-sm"
          placeholder="Número PNCP (opcional)"
          value={pncp}
          onChange={(e) => setPncp(e.target.value)}
        />
        <Button
          size="sm"
          disabled={busy || !object.trim() || !agency.trim() || !url.trim()}
          onClick={submit}
        >
          {busy ? 'Registrando…' : 'Registrar manualmente'}
        </Button>
      </div>
    </section>
  )
}
