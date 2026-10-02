// SPEC-F1-001 — ficha da oportunidade: exibe campos conhecidos e pendências explícitas.
// Texto externo é escapado pelo React; links só para http/https (RN-04A).
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { currentUser } from '@/lib/auth'
import { pendingFields, safeHref, type Opportunity } from '@/lib/opportunities'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-1 border-b border-border/50 text-sm">
      <span className="font-medium text-muted-foreground">{label}</span>
      <span className="col-span-2">{value}</span>
    </div>
  )
}

export default function OpportunityPage() {
  const { id } = useParams<{ id: string }>()
  const [op, setOp] = useState<Opportunity | null>(null)
  const [error, setError] = useState<string | null>(null)
  const user = currentUser()

  useEffect(() => {
    if (!user || !id) return
    pb.collection('opportunities')
      .getOne(id)
      .then((record) => setOp(record as unknown as Opportunity))
      .catch(() => setError('Ficha não encontrada ou acesso negado.'))
  }, [id, user?.id])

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
        </CardContent>
      </Card>
    </div>
  )
}
