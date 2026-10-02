// SPEC-F1-001 — cadastro manual de oportunidade (fallback quando o PNCP está indisponível).
// Campos obrigatórios: órgão + objeto + fonte. Desconhecidos ficam nulos (pendência explícita).
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { canCreateOpportunity, currentUser } from '@/lib/auth'
import { newSubmitToken, submitManualOpportunity, type SubmitResult } from '@/lib/manual-submit'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export default function NewOpportunityPage() {
  const user = currentUser()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    agency_name: '',
    object: '',
    source_url: '',
    modality: '',
    municipality: '',
    state: '',
    process_number: '',
    public_identifier: '',
    published_at: '',
    opening_at: '',
    reference_value: '',
    owner: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState<SubmitResult | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    newSubmitToken()
  }, [])

  if (!user) return null
  if (!canCreateOpportunity(user)) {
    return (
      <div className="container mx-auto py-8 px-4">
        <p className="text-red-600">
          Acesso negado: somente Comercial/Licitações cadastra oportunidades.
        </p>
      </div>
    )
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const result = await submitManualOpportunity({
        agency_name: form.agency_name,
        object: form.object,
        source_url: form.source_url,
        modality: form.modality || undefined,
        municipality: form.municipality || undefined,
        state: form.state || undefined,
        process_number: form.process_number || undefined,
        public_identifier: form.public_identifier || undefined,
        published_at: form.published_at || undefined,
        opening_at: form.opening_at || undefined,
        reference_value: form.reference_value ? Number(form.reference_value) : undefined,
        owner: form.owner || undefined,
      })
      if (result.kind === 'conflict') {
        setConflict(result)
        return
      }
      navigate(`/oportunidades/${result.record.id}`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao cadastrar.'
      setError(msg.includes('aut') || msg.includes('403') ? 'Acesso negado pelo servidor.' : msg)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="container mx-auto py-8 px-4 max-w-2xl">
      <h1 className="text-3xl font-bold mb-6">Nova oportunidade (cadastro manual)</h1>
      <Card>
        <CardHeader>
          <CardTitle>Dados da oportunidade</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="agency_name">Órgão *</Label>
              <Input
                id="agency_name"
                required
                value={form.agency_name}
                onChange={set('agency_name')}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="object">Objeto *</Label>
              <Input id="object" required value={form.object} onChange={set('object')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="source_url">Fonte (URL ou identificador) *</Label>
              <Input
                id="source_url"
                required
                value={form.source_url}
                onChange={set('source_url')}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="modality">Modalidade</Label>
                <Input id="modality" value={form.modality} onChange={set('modality')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="process_number">Número do processo</Label>
                <Input
                  id="process_number"
                  value={form.process_number}
                  onChange={set('process_number')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="municipality">Município</Label>
                <Input id="municipality" value={form.municipality} onChange={set('municipality')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="state">UF</Label>
                <Input id="state" maxLength={2} value={form.state} onChange={set('state')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="published_at">Data de publicação</Label>
                <Input
                  id="published_at"
                  type="date"
                  value={form.published_at}
                  onChange={set('published_at')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="opening_at">Data de abertura</Label>
                <Input
                  id="opening_at"
                  type="date"
                  value={form.opening_at}
                  onChange={set('opening_at')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="reference_value">Valor de referência (R$)</Label>
                <Input
                  id="reference_value"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.reference_value}
                  onChange={set('reference_value')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="owner">Responsável</Label>
                <Input id="owner" value={form.owner} onChange={set('owner')} />
              </div>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            {conflict && (
              <div className="rounded-md border border-amber-400 bg-amber-50 p-3 text-sm">
                <p className="font-semibold text-amber-800">Conflito de submissão</p>
                <p className="text-amber-800">
                  Este token já foi usado com dados diferentes. O primeiro registro foi preservado (
                  {conflict.record.id}). Revise antes de criar outro cadastro.
                </p>
                <Button
                  variant="outline"
                  className="mt-2"
                  onClick={() => navigate(`/oportunidades/${conflict.record.id}`)}
                >
                  Abrir ficha existente
                </Button>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Campos em branco ficam como pendência explícita na ficha — nunca são preenchidos com
              valor padrão.
            </p>
            <Button type="submit" disabled={saving}>
              {saving ? 'Salvando…' : 'Cadastrar'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
