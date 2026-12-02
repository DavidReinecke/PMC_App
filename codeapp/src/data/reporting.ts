import type { Position } from './types'

/** Picked in a supervisor picker to say "no one is assigned yet". null means a top position. */
export const UNASSIGNED = '__unassigned__'

/** No supervisor and not marked as a top position. Such positions are left off the org chart. */
export const isUnassigned = (p: Pick<Position, 'supervisorId' | 'isTop'>) => !p.supervisorId && !p.isTop
/** A Position.id, null for a top position, or UNASSIGNED. */
export const reportState = (p: Pick<Position, 'supervisorId' | 'isTop'>): string | null => p.supervisorId ?? (p.isTop ? null : UNASSIGNED)
/** The change to save. isTop is only written when it matters, so the new column is not needed until a top position is used. */
export const reportPatch = (target: string | null, wasTop = false): Partial<Position> =>
  target === null ? { supervisorId: null, isTop: true } : { supervisorId: target === UNASSIGNED ? null : target, ...(wasTop ? { isTop: false } : {}) }

/** Positions that can be reached from a top position. The org chart shows only these. */
export function onChartIds(all: Position[]): Set<string> {
  const kids = new Map<string, string[]>()
  for (const p of all) if (p.supervisorId) kids.set(p.supervisorId, [...(kids.get(p.supervisorId) ?? []), p.id])
  const seen = new Set<string>()
  const walk = (id: string) => { if (seen.has(id)) return; seen.add(id); (kids.get(id) ?? []).forEach(walk) }
  all.filter((p) => !p.supervisorId && p.isTop).forEach((p) => walk(p.id))
  return seen
}
