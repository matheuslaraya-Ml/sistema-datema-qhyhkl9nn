// SPEC-F1-002 — ficha mostra sugestão, cinco eixos, revisão humana com justificativa
// (CA-1-07/08) e histórico auditável. Revisão restrita a comercial_licitacoes/engenharia;
// nenhuma ação automática descarta oportunidade ("Não priorizada" não existe como estado).
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { DocumentsSection } from '@/components/DocumentsSection'
import { PreReadingSection } from '@/components/PreReadingSection'
import { ChecklistSection } from '@/components/ChecklistSection'
import { OpinionSection } from '@/components/OpinionSection'
import { DecisionSection } from '@/components/DecisionSection'
import { ManualFallbackSection } from '@/components/ManualFallbackSection'
import { currentUser, type AuthUser } from '@/lib/auth'
import { pendingFields, safeHref, type Opportunity } from '@/lib/opportunities'
import { loadPriorityForOpportunities, type PrioritizedOpportunity } from '@/services/priority'
import { loadAuditTrail, type AuditEntry } from '@/services/review'
import { canReviewAxis, sanitizeReview, type ReviewResult } from '@/lib/review'
import {
  loadConfirmations,
  createConfirmation,
  type OfficialConfirmation,
} from '@/services/confirmation'
import {
  canRegisterConfirmation,
  validateConfirmation,
  CONFIRMATION_STATES,
} from '@/lib/confirmation'
import {
  loadDocuments,
  loadInventory,
  uploadDocument,
  updateInventoryState,
  createInventoryItem,
  fileUrl,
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
import { axisLabel } from '@/lib/priority'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-1 border-b border-border/50 text-sm">
      <span className="font-medium text-muted-foreground">{label}</span>
      <span className="col-span-2">{value}</span>
    </div>
  )
}

const STATES: { value: string; label: string }[] = [
  { value: 'atende', label: 'Atende' },
  { value: 'não atende', label: 'Não atende' },
  { value: 'desconhecido', label: 'Desconhecido' },
  { value: 'validar', label: 'Validar' },
]

interface ReviewFormState {
  state: string
  source: string
  confidence: string
  note: string
  justification: string
}

function confidenceToInput(value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  return String(value)
}

function AxisReviewForm({
  evaluation,
  onSaved,
}: {
  evaluation: PrioritizedOpportunity['evaluations'][number]
  onSaved: () => void
}) {
  const [form, setForm] = useState<ReviewFormState>({
    state: evaluation.state,
    source: evaluation.source ?? '',
    confidence: confidenceToInput(evaluation.confidence_json),
    note: evaluation.note ?? '',
    justification: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const update = (patch: Partial<ReviewFormState>) =>
    setForm((previous) => ({ ...previous, ...patch }))

  const submit = async () => {
    const confidence_json =
      form.confidence.trim() === '' ? null : Number(form.confidence.trim().replace(',', '.'))
    const result: ReviewResult = sanitizeReview({
      state: form.state,
      source: form.source,
      confidence_json,
      note: form.note,
      justification: form.justification,
    })
    if (!result.ok) {
      setError(result.error)
      return
    }
    setSaving(true)
    setError(null)
    try {
      await pb.collection('priority_evaluations').update(evaluation.id, {
        state: result.value.state,
        source: result.value.source,
        confidence_json: result.value.confidence_json,
        note: result.value.note,
        justification: form.justification.trim(),
      })
      onSaved()
    } catch (err) {
      const message =
        (err as { response?: { message?: string } })?.response?.message ||
        'Não foi possível salvar a revisão.'
      setError(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-2 rounded-md border bg-muted/30 p-3 space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm space-y-1">
          <span className="font-medium">Estado</span>
          <Select value={form.state} onValueChange={(value) => update({ state: value })}>
            <SelectTrigger aria-label="Estado do eixo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATES.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="text-sm space-y-1">
          <span className="font-medium">Confiança (0 a 1; vazio = desconhecida)</span>
          <Input
            value={form.confidence}
            onChange={(event) => update({ confidence: event.target.value })}
            inputMode="decimal"
            placeholder="Ex.: 0,9 — vazio para desconhecida"
          />
        </label>
      </div>
      <label className="text-sm space-y-1 block">
        <span className="font-medium">Fonte</span>
        <Input
          value={form.source}
          onChange={(event) => update({ source: event.target.value })}
          placeholder="De onde vem esta informação"
        />
      </label>
      <label className="text-sm space-y-1 block">
        <span className="font-medium">Nota</span>
        <Textarea
          value={form.note}
          onChange={(event) => update({ note: event.target.value })}
          rows={2}
        />
      </label>
      <label className="text-sm space-y-1 block">
        <span className="font-medium">Justificativa (obrigatória, mín. 10 caracteres)</span>
        <Textarea
          value={form.justification}
          onChange={(event) => update({ justification: event.target.value })}
          rows={2}
          placeholder="Por que você está alterando este eixo"
        />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={submit} disabled={saving}>
          {saving ? 'Salvando…' : 'Salvar revisão'}
        </Button>
        <span className="text-xs text-muted-foreground">
          A alteração fica registrada com autor, data e valores anterior/novo.
        </span>
      </div>
    </div>
  )
}

const FIELD_LABELS: Record<string, string> = {
  state: 'Estado',
  source: 'Fonte',
  confidence_json: 'Confiança',
  note: 'Nota',
}

function AuditTrail({ entries }: { entries: AuditEntry[] }) {
  if (entries.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nenhuma revisão registrada ainda para esta ficha.
      </p>
    )
  }
  return (
    <ul className="space-y-3 text-sm">
      {entries.map((entry) => (
        <li key={entry.id} className="border-b border-border/50 pb-2">
          <p>
            <strong>
              {FIELD_LABELS[entry.field_name.split('.').pop() ?? ''] ?? entry.field_name}
            </strong>
            {' — '}
            {entry.old_value === '' ? 'vazio' : entry.old_value} →{' '}
            {entry.new_value === '' ? 'vazio' : entry.new_value}
          </p>
          <p className="text-muted-foreground">
            {entry.actor_name || 'Autor não informado'} ·{' '}
            {new Date(entry.created).toLocaleString('pt-BR')}
          </p>
          <p className="text-muted-foreground">Justificativa: {entry.justification}</p>
        </li>
      ))}
    </ul>
  )
}

function ConfirmationSection({
  opportunityId,
  confirmations,
  onSaved,
}: {
  opportunityId: string
  confirmations: OfficialConfirmation[]
  onSaved: () => void
}) {
  const [form, setForm] = useState({
    state: 'Confirmada',
    portal_url: '',
    status_observed: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    const result = validateConfirmation({
      state: form.state,
      portal_url: form.portal_url,
      status_observed: form.status_observed,
    })
    if (!result.ok) {
      setError(result.error)
      return
    }
    setSaving(true)
    setError(null)
    try {
      await createConfirmation({
        opportunityId,
        portalUrl: result.value.portal_url ?? '',
        statusObserved: result.value.status_observed,
        state: result.value.state,
      })
      setForm({ state: 'Confirmada', portal_url: '', status_observed: '' })
      onSaved()
    } catch (err) {
      const message =
        (err as { response?: { message?: string } })?.response?.message ||
        'Não foi possível registrar a conferência.'
      setError(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold mb-2">Conferência no portal oficial</h2>
      {confirmations.length > 0 && (
        <ul className="space-y-3 text-sm mb-4">
          {confirmations.map((confirmation) => (
            <li key={confirmation.id} className="border-b border-border/50 pb-2">
              <p>
                <strong>{confirmation.state}</strong>
                {confirmation.portal_url && (
                  <>
                    {' · '}
                    <a
                      href={confirmation.portal_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline break-all"
                    >
                      {confirmation.portal_url}
                    </a>
                  </>
                )}
              </p>
              <p className="text-muted-foreground">
                {confirmation.checked_name || 'Conferente não informado'} ·{' '}
                {new Date(confirmation.checked_at || confirmation.created).toLocaleString('pt-BR')}
              </p>
              <p className="text-muted-foreground">
                Status observado: {confirmation.status_observed}
              </p>
            </li>
          ))}
        </ul>
      )}
      {confirmations.length === 0 && (
        <p className="text-sm text-muted-foreground mb-4">
          Nenhuma conferência registrada ainda para esta ficha.
        </p>
      )}
      <div className="rounded-md border bg-muted/30 p-3 space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm space-y-1">
            <span className="font-medium">Estado da conferência</span>
            <Select
              value={form.state}
              onValueChange={(value) => setForm((previous) => ({ ...previous, state: value }))}
            >
              <SelectTrigger aria-label="Estado da conferência">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CONFIRMATION_STATES.map((state) => (
                  <SelectItem key={state} value={state}>
                    {state}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium">URL oficial (apenas referência http/https)</span>
            <Input
              value={form.portal_url}
              onChange={(event) =>
                setForm((previous) => ({ ...previous, portal_url: event.target.value }))
              }
              placeholder="https://portal.do-orgao.gov.br/…"
            />
          </label>
        </div>
        <label className="text-sm space-y-1 block">
          <span className="font-medium">Status observado (obrigatório)</span>
          <Textarea
            value={form.status_observed}
            onChange={(event) =>
              setForm((previous) => ({ ...previous, status_observed: event.target.value }))
            }
            rows={2}
            placeholder="O que você viu no portal (ex.: edital publicado, prazo de impugnação até…)"
          />
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={submit} disabled={saving}>
            {saving ? 'Registrando…' : 'Registrar conferência'}
          </Button>
          <span className="text-xs text-muted-foreground">
            Fica registrado quem conferiu, quando, o portal e o status observado.
          </span>
        </div>
      </div>
    </section>
  )
}

export default function OpportunityPage() {
  const { id } = useParams<{ id: string }>()
  const [op, setOp] = useState<PrioritizedOpportunity | null>(null)
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [confirmations, setConfirmations] = useState<OfficialConfirmation[]>([])
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const user = currentUser() as AuthUser | null

  useEffect(() => {
    if (!user || !id) return
    let active = true
    pb.collection('opportunities')
      .getOne(id)
      .then(async (record) => {
        const [prioritized] = await loadPriorityForOpportunities([record as unknown as Opportunity])
        if (active) setOp(prioritized)
        if (active) {
          try {
            const entries = await loadAuditTrail(
              prioritized.evaluations.map((evaluation) => evaluation.id),
            )
            if (active) setAudit(entries)
          } catch {
            if (active) setAudit([])
          }
        }
        if (active) {
          try {
            const confirmationEntries = await loadConfirmations(id)
            if (active) setConfirmations(confirmationEntries)
          } catch {
            if (active) setConfirmations([])
          }
        }
      })
      .catch(() => {
        if (active) setError('Ficha não encontrada ou acesso negado.')
      })
    return () => {
      active = false
    }
  }, [id, user?.id, reloadKey])

  if (!user) return null
  if (error)
    return (
      <div className="container mx-auto py-8 px-4">
        <p className="text-red-600">{error}</p>
        <Button variant="outline" className="mt-4" onClick={() => history.back()}>
          Voltar
        </Button>
      </div>
    )
  if (!op) return <div className="container mx-auto py-8 px-4">Carregando…</div>

  const pendencias = pendingFields(op)
  const href = safeHref(op.source_url)
  const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString('pt-BR') : null)
  const fmtMoney = (v: number | null) =>
    v === null ? null : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  const canReview = canReviewAxis(user.role)

  return (
    <div className="container mx-auto py-8 px-4 max-w-3xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Ficha da oportunidade</h1>
        <Button variant="outline" asChild>
          <Link to="/">Voltar à fila</Link>
        </Button>
      </div>
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant={op.source_type === 'MANUAL' ? 'secondary' : 'default'}>
              Origem: {op.source_type}
            </Badge>
            <Badge>{op.status}</Badge>
            <Badge variant={op.priority.label === 'Prioridade sugerida' ? 'default' : 'secondary'}>
              {op.priority.label}
            </Badge>
          </div>
          <CardTitle className="text-xl mt-2">{op.object}</CardTitle>
        </CardHeader>
        <CardContent>
          <Row label="Órgão" value={op.agency_name} />
          <Row
            label="Município/UF"
            value={[op.municipality, op.state].filter(Boolean).join('/') || null}
          />
          <Row label="Modalidade" value={op.modality} />
          <Row label="Número do processo" value={op.process_number} />
          <Row label="Identificador público" value={op.public_identifier} />
          <Row
            label="Fonte"
            value={
              href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline break-all"
                >
                  {op.source_url}
                </a>
              ) : (
                <span className="break-all">{op.source_url}</span>
              )
            }
          />
          <Row label="Número PNCP" value={op.pncp_control_number} />
          <Row label="Publicação" value={fmtDate(op.published_at)} />
          <Row label="Abertura" value={fmtDate(op.opening_at)} />
          <Row label="Prazo de esclarecimentos" value={fmtDate(op.question_deadline_at)} />
          <Row label="Prazo de impugnação/protocolo" value={fmtDate(op.challenge_deadline_at)} />
          <Row label="Prazo de visita" value={fmtDate(op.visit_deadline_at)} />
          <Row label="Regime de execução" value={op.execution_regime} />
          <Row label="Prazo de execução" value={op.execution_term} />
          <Row label="Valor de referência" value={fmtMoney(op.reference_value)} />
          <Row label="Responsável" value={op.owner} />
          <Row label="Criada em" value={new Date(op.created).toLocaleString('pt-BR')} />

          <section className="mt-5 rounded-md border border-amber-300 bg-amber-50 p-4">
            <h2 className="font-semibold text-amber-900">Prioridade: {op.priority.label}</h2>
            <p className="mb-3 text-sm text-amber-800">
              Sugestão explicável; a decisão permanece humana. Regra v
              {op.priority.ruleVersion ?? '—'}.
            </p>
            <ul className="space-y-2 text-sm text-amber-900">
              {op.evaluations.map((evaluation) => (
                <li
                  key={evaluation.id ?? evaluation.axis}
                  className="border-t border-amber-200 pt-2"
                >
                  <strong>{axisLabel(evaluation.axis)}:</strong> {evaluation.state} · fonte:{' '}
                  {evaluation.source ?? 'não informada'} · confiança:{' '}
                  {evaluation.confidence_json ?? 'não informada'}
                  <div>{evaluation.note}</div>
                  {canReview && (
                    <AxisReviewForm
                      evaluation={evaluation}
                      onSaved={() => setReloadKey((key) => key + 1)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>

          {pendencias.length > 0 && (
            <div className="mt-4 rounded-md border border-amber-400 bg-amber-50 p-3">
              <p className="font-semibold text-amber-800">
                Pendências ({pendencias.length}) — informação desconhecida, não confirmada:
              </p>
              <ul className="list-disc list-inside text-sm text-amber-800">
                {pendencias.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          <section className="mt-6">
            <h2 className="text-lg font-semibold mb-2">Histórico de revisões</h2>
            <AuditTrail entries={audit} />
          </section>

          <DocumentsSection
            opportunityId={op.id}
            userRole={user.role}
            reloadKey={reloadKey}
            onReload={() => setReloadKey((key) => key + 1)}
          />

          <PreReadingSection
            opportunityId={op.id}
            userRole={user.role}
            reloadKey={reloadKey}
            onReload={() => setReloadKey((key) => key + 1)}
          />

          <ChecklistSection
            opportunityId={op.id}
            userRole={user.role}
            reloadKey={reloadKey}
            onReload={() => setReloadKey((key) => key + 1)}
          />

          <OpinionSection
            opportunityId={op.id}
            userRole={user.role}
            reloadKey={reloadKey}
            onReload={() => setReloadKey((key) => key + 1)}
          />

          <DecisionSection
            opportunityId={op.id}
            userRole={user.role}
            reloadKey={reloadKey}
            onReload={() => setReloadKey((key) => key + 1)}
          />

          <ManualFallbackSection userRole={user.role} />

          {canRegisterConfirmation(user.role) && (
            <ConfirmationSection
              opportunityId={op.id}
              confirmations={confirmations}
              onSaved={() => setReloadKey((key) => key + 1)}
            />
          )}
          {!canRegisterConfirmation(user.role) && confirmations.length > 0 && (
            <section className="mt-6">
              <h2 className="text-lg font-semibold mb-2">Conferência no portal oficial</h2>
              <ul className="space-y-3 text-sm">
                {confirmations.map((confirmation) => (
                  <li key={confirmation.id} className="border-b border-border/50 pb-2">
                    <p>
                      <strong>{confirmation.state}</strong>
                      {confirmation.portal_url && (
                        <>
                          {' · '}
                          <a
                            href={confirmation.portal_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline break-all"
                          >
                            {confirmation.portal_url}
                          </a>
                        </>
                      )}
                    </p>
                    <p className="text-muted-foreground">
                      {confirmation.checked_name || 'Conferente não informado'} ·{' '}
                      {new Date(confirmation.checked_at || confirmation.created).toLocaleString(
                        'pt-BR',
                      )}
                    </p>
                    <p className="text-muted-foreground">
                      Status observado: {confirmation.status_observed}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
