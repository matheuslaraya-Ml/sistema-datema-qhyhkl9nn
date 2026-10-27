// SPEC-F1-005 task 881009bc — serviço da decisão e do tempo (client-side).
import pb from '@/lib/pocketbase/client'

export interface DecisionRecord {
  id: string
  opportunity_id: string
  version: number
  decision: string
  justification: string
  considered_data_json: unknown
  accepted_pending_json: unknown
  decided_name: string
  status_applied: string
  decided_at: string
}

export interface TimeIntervalRecord {
  id: string
  opportunity_id: string
  type: string
  started_at: string
  ended_at: string
  reason: string
  author_name: string
}

export async function loadDecisions(opportunityId: string): Promise<DecisionRecord[]> {
  if (!opportunityId) return []
  return (await pb
    .collection('decisions')
    .getFullList({
      filter: pb.filter('opportunity_id = {:id}', { id: opportunityId }),
      sort: '-version',
    })) as unknown as DecisionRecord[]
}

export async function loadIntervals(opportunityId: string): Promise<TimeIntervalRecord[]> {
  if (!opportunityId) return []
  return (await pb
    .collection('time_intervals')
    .getFullList({
      filter: pb.filter('opportunity_id = {:id}', { id: opportunityId }),
      sort: 'started_at',
    })) as unknown as TimeIntervalRecord[]
}

export async function recordDecision(payload: {
  opportunity_id: string
  decision: string
  justification: string
  considered_data: string[]
  accepted_pending_items: Array<{ item: string; accepted_by: string }>
  expected_version: number
}): Promise<{ decision_id: string; version: number; status_applied: string }> {
  return (await pb.send('/backend/v1/decision/record', {
    method: 'POST',
    body: payload,
  })) as unknown as {
    decision_id: string
    version: number
    status_applied: string
  }
}

export async function startInterval(
  opportunityId: string,
  type: string,
  reason: string,
): Promise<{ interval_id: string; already_open?: boolean }> {
  return (await pb.send('/backend/v1/time/start', {
    method: 'POST',
    body: { opportunity_id: opportunityId, type, reason },
  })) as unknown as { interval_id: string; already_open?: boolean }
}

export async function endInterval(
  intervalId: string,
): Promise<{ interval_id: string; ended_at: string }> {
  return (await pb.send('/backend/v1/time/end', {
    method: 'POST',
    body: { interval_id: intervalId },
  })) as unknown as { interval_id: string; ended_at: string }
}

// Agregação client-side (espelha aggregateTime do motor puro; RN-23/24).
export function aggregateIntervals(intervals: TimeIntervalRecord[]): {
  complete: boolean
  activeSeconds: number | null
  waitSeconds: number | null
  totalSeconds: number | null
} {
  const toSec = (ivs: TimeIntervalRecord[], type: string): Array<{ s: number; e: number }> =>
    ivs
      .filter((iv) => iv.type === type && iv.started_at && iv.ended_at)
      .map((iv) => ({
        s: new Date(iv.started_at).getTime() / 1000,
        e: new Date(iv.ended_at).getTime() / 1000,
      }))
  const union = (list: Array<{ s: number; e: number }>): number => {
    if (!list.length) return 0
    const sorted = [...list].sort((a, b) => a.s - b.s || a.e - b.e)
    let total = 0
    let curS = sorted[0].s
    let curE = sorted[0].e
    for (const iv of sorted.slice(1)) {
      if (iv.s > curE) {
        total += curE - curS
        curS = iv.s
        curE = iv.e
      } else curE = Math.max(curE, iv.e)
    }
    return total + (curE - curS)
  }
  const subtract = (
    base: Array<{ s: number; e: number }>,
    minus: Array<{ s: number; e: number }>,
  ) => {
    let pieces = [...base]
    for (const m of minus) {
      const next: Array<{ s: number; e: number }> = []
      for (const p of pieces) {
        if (m.e <= p.s || m.s >= p.e) next.push(p)
        else {
          if (m.s > p.s) next.push({ s: p.s, e: Math.min(m.s, p.e) })
          if (m.e < p.e) next.push({ s: Math.max(m.e, p.s), e: p.e })
        }
      }
      pieces = next
    }
    return pieces.filter((p) => p.e > p.s)
  }
  const invalid = intervals.some(
    (iv) =>
      !iv.started_at ||
      (iv.ended_at === '' && false) ||
      (iv.ended_at && new Date(iv.ended_at) < new Date(iv.started_at)),
  )
  const hasOpen = intervals.some((iv) => !iv.ended_at)
  if (intervals.length === 0 || invalid || hasOpen) {
    return { complete: false, activeSeconds: null, waitSeconds: null, totalSeconds: null }
  }
  const active = toSec(intervals, 'ativo')
  const waitAll = toSec(intervals, 'espera')
  const activeSeconds = union(active)
  const waitSeconds = union(subtract(waitAll, active))
  return { complete: true, activeSeconds, waitSeconds, totalSeconds: activeSeconds + waitSeconds }
}
