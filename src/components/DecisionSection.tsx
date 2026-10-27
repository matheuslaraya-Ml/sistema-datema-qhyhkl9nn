// SPEC-F1-005 task 881009bc — seção "Decisão da Diretoria" na ficha (CA-1-20 a CA-1-23).
// Diretoria decide (enum fechado, justificativa, dados considerados, aceite de
// pendências); histórico imutável; métrica de tempo separa ativo/espera/total
// (incompleta nunca vira zero). Comercial/Engenharia gerenciam intervalos de tempo.
import { useState } from 'react'
import {
  loadDecisions,
  loadIntervals,
  recordDecision,
  startInterval,
  endInterval,
  aggregateIntervals,
  type DecisionRecord,
  type TimeIntervalRecord,
} from '@/services/decision'
import { Button } from '@/components/ui/button'
import { canManageDocuments } from '@/lib/documents'

const DECISION_OPTIONS = ['Prosseguir', 'Aguardar', 'Não priorizar', 'Impugnar'] as const

export function DecisionSection({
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
  const [decisions, setDecisions] = useState<DecisionRecord[]>([])
  const [intervals, setIntervals] = useState<TimeIntervalRecord[]>([])
  const [loaded, setLoaded] = useState(-1)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [decision, setDecision] = useState('')
  const [justification, setJustification] = useState('')
  const [considered, setConsidered] = useState('')
  const isDiretoria = userRole === 'diretoria'
  const canManageTime = canManageDocuments(userRole)

  if (loaded !== reloadKey) {
    setLoaded(reloadKey)
    loadDecisions(opportunityId)
      .then(setDecisions)
      .catch(() => setDecisions([]))
    loadIntervals(opportunityId)
      .then(setIntervals)
      .catch(() => setIntervals([]))
  }

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const consideredList = considered
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean)
      await recordDecision({
        opportunity_id: opportunityId,
        decision,
        justification,
        considered_data: consideredList,
        accepted_pending_items: [],
        expected_version: decisions[0]?.version ?? 0,
      })
      onReload()
    } catch (err) {
      const message =
        (err as { response?: { message?: string } })?.response?.message ||
        (err as Error)?.message ||
        'Falha ao registrar a decisão.'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const startTimer = async (type: 'ativo' | 'espera') => {
    setBusy(true)
    setError(null)
    try {
      await startInterval(
        opportunityId,
        type,
        type === 'ativo' ? 'análise em andamento' : 'aguardando terceiro',
      )
      onReload()
    } catch (err) {
      setError((err as Error)?.message || 'Falha ao iniciar intervalo.')
    } finally {
      setBusy(false)
    }
  }

  const stopTimer = async (intervalId: string) => {
    setBusy(true)
    setError(null)
    try {
      await endInterval(intervalId)
      onReload()
    } catch (err) {
      setError((err as Error)?.message || 'Falha ao encerrar intervalo.')
    } finally {
      setBusy(false)
    }
  }

  const latest = decisions[0]
  const agg = aggregateIntervals(intervals)
  const fmt = (s: number | null) =>
    s === null ? 'incompleta' : s < 60 ? `${s}s` : `${Math.floor(s / 60)}min ${s % 60}s`
  const openIntervals = intervals.filter((iv) => !iv.ended_at)

  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold mb-2">Decisão da Diretoria</h2>

      {error && <p className="text-sm text-red-600 mb-2">{error}</p>}

      {/* Métricas de tempo (CA-1-23): ativo, espera e total separados */}
      <div className="rounded-md border bg-muted/30 p-3 mb-3">
        <h3 className="text-sm font-semibold mb-1">Tempo da triagem</h3>
        {!agg.complete ? (
          <p className="text-sm text-amber-700">
            Medição incompleta —{' '}
            {intervals.length === 0
              ? 'nenhum intervalo registrado'
              : 'há intervalo aberto ou inválido'}
            . Períodos sem registro não contam como zero.
          </p>
        ) : (
          <p className="text-sm">
            <strong>Ativo:</strong> {fmt(agg.activeSeconds)} · <strong>Espera:</strong>{' '}
            {fmt(agg.waitSeconds)} · <strong>Total medido:</strong> {fmt(agg.totalSeconds)}
          </p>
        )}
        {canManageTime && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => startTimer('ativo')}>
              Iniciar ativo
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => startTimer('espera')}
            >
              Iniciar espera
            </Button>
            {openIntervals.map((iv) => (
              <Button
                key={iv.id}
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => stopTimer(iv.id)}
              >
                Encerrar {iv.type} (aberto)
              </Button>
            ))}
          </div>
        )}
      </div>

      {/* Formulário: só a Diretoria decide (CA-1-20) */}
      {isDiretoria && (
        <div className="rounded-md border p-3 mb-3 space-y-2">
          <h3 className="text-sm font-semibold">Registrar decisão</h3>
          <div className="flex flex-wrap gap-2">
            {DECISION_OPTIONS.map((opt) => (
              <Button
                key={opt}
                size="sm"
                variant={decision === opt ? 'default' : 'outline'}
                disabled={busy}
                onClick={() => setDecision(opt)}
              >
                {opt}
              </Button>
            ))}
          </div>
          <textarea
            className="w-full rounded border p-2 text-sm"
            rows={3}
            placeholder="Justificativa (mínimo 10 caracteres)"
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
          />
          <input
            className="w-full rounded border p-2 text-sm"
            placeholder="Dados considerados (IDs/versões separados por vírgula)"
            value={considered}
            onChange={(e) => setConsidered(e.target.value)}
          />
          <Button
            size="sm"
            disabled={busy || !decision || justification.trim().length < 10 || !considered.trim()}
            onClick={submit}
          >
            {busy ? 'Registrando…' : 'Registrar decisão'}
          </Button>
        </div>
      )}

      {!latest && (
        <p className="text-sm text-muted-foreground">
          Nenhuma decisão registrada.{' '}
          {isDiretoria
            ? 'Use o formulário acima.'
            : 'A Diretoria decide a partir de "Aguardar decisão".'}
        </p>
      )}

      {/* Histórico imutável (CA-1-22) */}
      {decisions.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Histórico de decisões (imutável)</h3>
          {decisions.map((d) => (
            <div key={d.id} className="rounded-md border p-3 text-sm">
              <p>
                <strong>
                  v{d.version} — {d.decision}
                </strong>{' '}
                · aplica status "{d.status_applied}" · por {d.decided_name} ·{' '}
                {new Date(d.decided_at).toLocaleString('pt-BR')}
              </p>
              <p className="mt-1">{d.justification}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Dados considerados:{' '}
                {(() => {
                  const c = d.considered_data_json
                  const arr = typeof c === 'string' ? JSON.parse(c || '[]') : c
                  return (arr as string[]).join(', ') || '—'
                })()}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
