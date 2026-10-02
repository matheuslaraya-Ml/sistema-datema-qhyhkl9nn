// SPEC-F1-001 — fila de oportunidades: origem, órgão, objeto, UF/município, abertura,
// responsável, status e pendências. Requer autenticação (regra server-side).
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { currentUser, onAuthChange } from '@/lib/auth'
import { pendingFields, safeHref, type Opportunity } from '@/lib/opportunities'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export default function QueuePage() {
  const [items, setItems] = useState<Opportunity[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const user = currentUser()
  const navigate = useNavigate()

  useEffect(() => onAuthChange(() => navigate('/login')), [navigate])

  useEffect(() => {
    if (!user) return
    pb.collection('opportunities')
      .getFullList({ sort: '-created' })
      .then((records) => setItems(records as unknown as Opportunity[]))
      .catch(() => setError('Não foi possível carregar a fila.'))
      .finally(() => setLoading(false))
  }, [user?.id])

  if (!user) return null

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

      {loading && <p className="text-muted-foreground">Carregando…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!loading && !error && items.length === 0 && (
        <p className="text-muted-foreground">Nenhuma oportunidade cadastrada ainda.</p>
      )}

      <div className="grid gap-4">
        {items.map((op) => {
          const pendencias = pendingFields(op)
          const href = safeHref(op.source_url)
          return (
            <Card key={op.id}>
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant={op.source_type === 'MANUAL' ? 'secondary' : 'default'}>
                    {op.source_type}
                  </Badge>
                  <Badge>{op.status}</Badge>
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
                  {op.opening_at ? new Date(op.opening_at).toLocaleDateString('pt-BR') : '—'}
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
                {pendencias.length > 0 && (
                  <p className="text-amber-700">
                    <strong>Pendências ({pendencias.length}):</strong> {pendencias.join(', ')}
                  </p>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
