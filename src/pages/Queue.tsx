// SPEC-F1-002 — fila com sugestão explicável; itens nunca são ocultados por prioridade.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { currentUser, onAuthChange } from '@/lib/auth'
import { pendingFields, safeHref, type Opportunity } from '@/lib/opportunities'
import {
  loadPriorityForOpportunities,
  sortPrioritizedOpportunities,
  type PrioritizedOpportunity,
} from '@/services/priority'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

function OpportunityCard({ op }: { op: PrioritizedOpportunity }) {
  const pendencias = pendingFields(op)
  const href = safeHref(op.source_url)
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant={op.source_type === 'MANUAL' ? 'secondary' : 'default'}>
            {op.source_type}
          </Badge>
          <Badge>{op.status}</Badge>
          <Badge variant={op.priority.label === 'Prioridade sugerida' ? 'default' : 'secondary'}>
            {op.priority.label}
          </Badge>
          <CardTitle className="text-lg">
            <Link to={`/oportunidades/${op.id}`} className="hover:underline">
              {op.object}
            </Link>
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent className="text-sm space-y-1">
        <p>
          <strong>Órgão:</strong> {op.agency_name}
          {op.municipality || op.state ? (
            <> — {[op.municipality, op.state].filter(Boolean).join('/')}</>
          ) : null}
        </p>
        <p>
          <strong>Abertura:</strong>{' '}
          {op.opening_at ? new Date(op.opening_at).toLocaleDateString('pt-BR') : '—'}{' '}
          <span className="mx-2">·</span>
          <strong>Responsável:</strong> {op.owner ?? '—'}
        </p>
        <p>
          <strong>Fonte:</strong>{' '}
          {href ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
              {op.source_url}
            </a>
          ) : (
            <span>{op.source_url}</span>
          )}
        </p>
        <p className="text-amber-800">
          <strong>Por quê:</strong> {op.priority.reasons.slice(0, 2).join(' · ')}
        </p>
        {pendencias.length > 0 && (
          <p className="text-amber-700">
            <strong>Pendências ({pendencias.length}):</strong> {pendencias.join(', ')}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

export default function QueuePage() {
  const [items, setItems] = useState<PrioritizedOpportunity[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const user = currentUser()
  const navigate = useNavigate()

  // Navega ao login apenas quando a sessão acaba de fato (store vazio: logout ou
  // limpeza por sessão expirada). Mudanças que mantêm usuário (ex.: authRefresh)
  // não devem expulsar quem está na fila.
  useEffect(
    () =>
      onAuthChange(() => {
        if (!pb.authStore.record) navigate('/login')
      }),
    [navigate],
  )

  useEffect(() => {
    if (!user) return
    let active = true
    // Sessão pode estar expirada com o usuário ainda em cache: a API devolve 200 com
    // lista vazia (a regra nega sem auth) e a fila pareceria vazia, sem erro. Revalida
    // a sessão antes de carregar; falha limpa o storage e o onAuthChange leva ao login.
    pb.collection('users')
      .authRefresh()
      .then(() => {
        if (!active) return null
        return pb
          .collection('opportunities')
          .getFullList({ sort: '-created' })
          .then((records) => loadPriorityForOpportunities(records as unknown as Opportunity[]))
          .then((prioritized) => {
            if (active) setItems(prioritized)
          })
      })
      .catch(() => {
        pb.authStore.clear()
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user?.id])

  if (!user) return null
  const groups = sortPrioritizedOpportunities(items)

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold">Fila de oportunidades</h1>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">
            {user.name} · {user.role}
          </span>
          {user.role === 'comercial_licitacoes' && (
            <Button onClick={() => navigate('/oportunidades/nova')}>Nova oportunidade</Button>
          )}
        </div>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">
        A prioridade é apenas uma sugestão. Nenhuma oportunidade é descartada automaticamente.
      </p>
      {loading && <p className="text-muted-foreground">Carregando…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!loading && !error && items.length === 0 && (
        <p className="text-muted-foreground">Nenhuma oportunidade cadastrada ainda.</p>
      )}
      {!loading && !error && items.length > 0 && (
        <div
          role="status"
          className="mb-6 flex flex-col gap-3 rounded-md border bg-muted/40 p-3 text-sm"
        >
          <p>
            Na fila: {groups.overdue.length} com prazos vencidos, {groups.upcoming.length} com data
            crítica conhecida e {groups.undated.length} sem data de vencimento informada. Todos os
            registros seguem disponíveis.
          </p>
          <nav aria-label="Atalhos para grupos de oportunidades" className="flex flex-wrap gap-4">
            {groups.overdue.length > 0 && (
              <a
                href="#prazos-vencidos"
                className="font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2"
              >
                Ir para prazos vencidos ({groups.overdue.length})
              </a>
            )}
            {groups.upcoming.length > 0 && (
              <a
                href="#demais-oportunidades"
                className="font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2"
              >
                Ir para demais oportunidades ({groups.upcoming.length})
              </a>
            )}
            {groups.undated.length > 0 && (
              <a
                href="#sem-data-vencimento"
                className="font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2"
              >
                Ir para sem data de vencimento informada ({groups.undated.length})
              </a>
            )}
          </nav>
        </div>
      )}
      {!loading && groups.overdue.length > 0 && (
        <section id="prazos-vencidos" tabIndex={-1} className="mb-8 space-y-4 scroll-mt-4">
          <h2 className="text-xl font-semibold text-red-700">
            Prazos vencidos ({groups.overdue.length})
          </h2>
          {groups.overdue.map((op) => (
            <OpportunityCard key={op.id} op={op} />
          ))}
        </section>
      )}
      {!loading && groups.upcoming.length > 0 && (
        <section id="demais-oportunidades" tabIndex={-1} className="mb-8 space-y-4 scroll-mt-4">
          <h2 className="text-xl font-semibold">Demais oportunidades ({groups.upcoming.length})</h2>
          {groups.upcoming.map((op) => (
            <OpportunityCard key={op.id} op={op} />
          ))}
        </section>
      )}
      {!loading && groups.undated.length > 0 && (
        <section id="sem-data-vencimento" tabIndex={-1} className="scroll-mt-4 space-y-4">
          <h2 className="text-xl font-semibold">
            Sem data de vencimento informada ({groups.undated.length})
          </h2>
          <p className="text-sm text-muted-foreground">
            Estas fichas não têm data crítica de vencimento preenchida; isso não significa que o
            edital não tenha prazo.
          </p>
          {groups.undated.map((op) => (
            <OpportunityCard key={op.id} op={op} />
          ))}
        </section>
      )}
    </div>
  )
}
