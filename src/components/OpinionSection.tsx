// SPEC-F1-005 task c9ebb65e — seção "Parecer inicial" na ficha (CA-1-17 a CA-1-19).
// Gera parecer por referência (idempotente por hash); exibe blocos rastreáveis,
// pendências e recomendação não vinculante; versões anteriores preservadas.
import { useState } from 'react'
import {
  loadOpinions,
  parseContent,
  generateOpinion,
  type OpinionRecord,
  type OpinionContent,
} from '@/services/opinion'
import { canManageDocuments } from '@/lib/documents'
import { Button } from '@/components/ui/button'

export function OpinionSection({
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
  const [opinions, setOpinions] = useState<OpinionRecord[]>([])
  const [loaded, setLoaded] = useState(-1)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const canManage = canManageDocuments(userRole)

  if (loaded !== reloadKey) {
    setLoaded(reloadKey)
    loadOpinions(opportunityId)
      .then(setOpinions)
      .catch(() => setOpinions([]))
  }

  const generate = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await generateOpinion(opportunityId)
      onReload()
      if (result.cached)
        setError('Parecer idêntico já existe (mesmas entradas) — versão ' + result.version + '.')
    } catch (err) {
      const message =
        (err as { response?: { message?: string } })?.response?.message ||
        (err as Error)?.message ||
        'Falha ao gerar o parecer.'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const latest = opinions[0]
  const content: OpinionContent | null = latest ? parseContent(latest) : null

  const printOpinion = () => {
    document.body.classList.add('print-opinion')
    window.print()
    document.body.classList.remove('print-opinion')
  }

  return (
    <section className="mt-6">
      <style>
        {
          // Impressão: só o parecer sai. O body recebe a classe print-opinion e o CSS
          // só se aplica quando ELA está presente (o botão de imprimir da seção seta).
          // Sem isso, os dois blocos @media print da página (Resumo + Parecer) brigam
          // e o Chrome imprime tudo junto (defeito do print do owner: 6 folhas).
          '@media print { html:has(body.print-opinion), body.print-opinion { height: 0 !important; overflow: hidden !important; } body.print-opinion { visibility: hidden; } body.print-opinion #opinion-a4, body.print-opinion #opinion-a4 * { visibility: visible; } body.print-opinion #opinion-a4 { position: fixed; top: 0; left: 0; width: 100%; } }'
        }
      </style>
      <h2 className="text-lg font-semibold mb-2">Parecer inicial (rastreável)</h2>

      {canManage && (
        <div className="mb-3 flex items-center gap-2">
          <Button size="sm" onClick={generate} disabled={busy}>
            {busy ? 'Gerando…' : 'Gerar parecer'}
          </Button>
          {latest && (
            <Button size="sm" variant="outline" onClick={printOpinion}>
              Imprimir (A4)
            </Button>
          )}
          <span className="text-xs text-muted-foreground">
            Reúne prioridade, conferência, documentos, resumo e checklist por referência; versão
            nova quando as entradas mudam.
          </span>
        </div>
      )}

      {error && <p className="text-sm text-red-600 mb-2">{error}</p>}

      {!latest && (
        <p className="text-sm text-muted-foreground">
          Nenhum parecer gerado ainda.{' '}
          {canManage
            ? 'Clique em "Gerar parecer".'
            : 'O responsável pela análise ainda não gerou o parecer.'}
        </p>
      )}

      {latest && content && (
        <div id="opinion-a4" className="rounded-md border bg-muted/30 p-3 space-y-3">
          <p className="text-sm">
            <strong>Parecer v{latest.version}</strong> · gerado por {latest.generated_name} ·{' '}
            {new Date(latest.created).toLocaleString('pt-BR')} · entradas{' '}
            {String(latest.input_hash).slice(0, 12)}…
          </p>

          <div className="text-sm">
            <strong>Oportunidade:</strong> {content.oportunidade.objeto} ·{' '}
            {content.oportunidade.orgao} ·{' '}
            <a
              href={content.oportunidade.origem}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              origem
            </a>{' '}
            · modalidade {content.oportunidade.modalidade || '—'}
          </div>

          <div className="text-sm">
            <strong>Prioridade:</strong>{' '}
            {content.prioridade ? (
              <>
                {content.prioridade.sugestao} (ref{' '}
                {String(content.prioridade.referencia).slice(0, 8)}…, confiança{' '}
                {content.prioridade.confianca === null
                  ? 'não informada'
                  : content.prioridade.confianca}
                )
              </>
            ) : (
              'não avaliada'
            )}
          </div>

          <div className="text-sm">
            <strong>Conferência oficial:</strong>{' '}
            {content.confirmacoes.length === 0
              ? 'não registrada'
              : content.confirmacoes.map((c, i) => (
                  <span key={i}>
                    {c.estado} em {new Date(c.data).toLocaleDateString('pt-BR')} (ref{' '}
                    {String(c.referencia).slice(0, 8)}…){' '}
                  </span>
                ))}
          </div>

          <div className="text-sm">
            <strong>Documentos:</strong> {content.documentos.length} vinculado(s){' '}
            {content.documentos.some((d) => d.estado === 'Superado') && '· contém versão superada'}
          </div>

          <div className="text-sm">
            <strong>Resumo:</strong>{' '}
            {content.resumo ? (
              <>
                {content.resumo.estado} (ref {String(content.resumo.referencia).slice(0, 8)}…,{' '}
                {content.resumo.itens_resumo} fatos + {content.resumo.itens_checklist} exigências)
              </>
            ) : (
              'não gerado'
            )}
          </div>

          <div className="text-sm">
            <strong>Checklist:</strong> {content.checklist.total} item(ns) —{' '}
            {content.checklist.criticos} crítico(s), {content.checklist.pendentes} pendente(s),{' '}
            {content.checklist.desatualizados} desatualizado(s)
          </div>

          {content.pendencias.length > 0 && (
            <div className="text-sm">
              <strong>Pendências críticas:</strong>
              <ul className="list-disc ml-5 mt-1">
                {content.pendencias.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          <div
            className={`rounded p-2 text-sm ${content.recomendacao.valor === 'Aguardar' ? 'bg-amber-100 text-amber-900' : 'bg-green-100 text-green-900'}`}
          >
            <strong>Recomendação: {content.recomendacao.valor}</strong> —{' '}
            {content.recomendacao.justificativa}
            <p className="text-xs mt-1">{content.recomendacao.aviso}</p>
          </div>

          {opinions.length > 1 && (
            <p className="text-xs text-muted-foreground">
              {opinions.length - 1} versão(ões) anterior(es) preservada(s) no histórico (imutável).
            </p>
          )}
        </div>
      )}
    </section>
  )
}
