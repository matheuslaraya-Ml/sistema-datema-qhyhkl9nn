// SPEC-F1-003 task 17a7c529 — conferência no portal oficial (CA-1-09 e recorte CA-1-11).
// Módulo puro: validação do registro de conferência. A URL oficial é APENAS referência
// (http/https; nenhum download server-side — RN-14A). Portal indisponível é uma pendência
// recuperável: dispensa URL, mas exige motivo no status observado (CA-1-11). Conferente e
// data/hora NUNCA vêm do corpo da requisição — o hook preenche a partir do usuário autenticado.
export const CONFIRMATION_STATES = [
  'Em conferência',
  'Confirmada',
  'Incompleta',
  'Portal indisponível',
] as const

export type ConfirmationState = (typeof CONFIRMATION_STATES)[number]

const REVIEWER_ROLES = ['comercial_licitacoes', 'engenharia'] as const

export function canRegisterConfirmation(role: string | null | undefined): boolean {
  return (REVIEWER_ROLES as readonly string[]).includes(String(role))
}

export type ConfirmationResult =
  | {
      ok: true
      value: { portal_url: string | null; status_observed: string; state: ConfirmationState }
    }
  | { ok: false; error: string }

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function validateConfirmation(input: {
  portal_url?: string | null | undefined
  status_observed?: string | null | undefined
  state?: string | null | undefined
}): ConfirmationResult {
  const state = String(input.state ?? '')
  if (!(CONFIRMATION_STATES as readonly string[]).includes(state)) {
    return {
      ok: false,
      error: 'Estado inválido. Use: Em conferência, Confirmada, Incompleta ou Portal indisponível.',
    }
  }

  const statusObserved = String(input.status_observed ?? '').trim()
  const portalUrl = String(input.portal_url ?? '').trim()

  if (state === 'Portal indisponível') {
    if (!statusObserved) {
      return {
        ok: false,
        error:
          'Descreva o motivo da indisponibilidade no status observado (pendência recuperável).',
      }
    }
    if (portalUrl && !isHttpUrl(portalUrl)) {
      return { ok: false, error: 'URL oficial deve ser http/https (apenas referência).' }
    }
    return {
      ok: true,
      value: { portal_url: portalUrl || null, status_observed: statusObserved, state },
    }
  }

  if (!isHttpUrl(portalUrl)) {
    return {
      ok: false,
      error: 'URL oficial é obrigatória e deve ser http/https (apenas referência).',
    }
  }
  if (!statusObserved) {
    return { ok: false, error: 'Status observado é obrigatório.' }
  }
  return { ok: true, value: { portal_url: portalUrl, status_observed: statusObserved, state } }
}
