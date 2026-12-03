import type { DataProvider } from './provider'

/**
 * Position numbers are area code, unit code and a running number: NR-YR-143.
 * The running number is per unit, one past the highest already used there, removed positions included, so a number is never reused.
 * The unit code comes from the unit's Unit code. If the unit has none, it is read from the numbers its positions already use.
 * If the area or unit code cannot be found, the old P-0001 style is used so a position can still be added.
 */
export async function positionIdMaker(p: DataProvider, areaId: string) {
  const [areas, units, live, gone] = await Promise.all([p.listAreas(), p.listUnits(areaId), p.listPositions(areaId), p.listRemovedPositions(areaId)])
  const areaCode = (areas.find((a) => a.id === areaId)?.code ?? '').trim().toUpperCase()
  const all = [...live, ...gone]
  const used = new Set(all.map((x) => x.positionId.toUpperCase()))
  const inferred = (unitId: string) => {
    const tally = new Map<string, number>()
    for (const x of all) {
      if (x.unitId !== unitId) continue
      const m = /^([A-Z0-9]+)-([A-Z0-9]+)-\d+$/i.exec(x.positionId)
      if (m && (!areaCode || m[1].toUpperCase() === areaCode)) tally.set(m[2].toUpperCase(), (tally.get(m[2].toUpperCase()) ?? 0) + 1)
    }
    return [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  }
  let plain = all.reduce((m, x) => Math.max(m, parseInt(/^P-(\d+)$/.exec(x.positionId)?.[1] ?? '0', 10)), 0)
  return function next(unitId: string | null | undefined): string {
    const unitCode = ((units.find((u) => u.id === unitId)?.code ?? '').trim().toUpperCase()) || (unitId ? inferred(unitId) : '')
    if (areaCode && unitCode) {
      const prefix = `${areaCode}-${unitCode}-`
      let n = 0, width = 3
      for (const id of used) if (id.startsWith(prefix)) { const d = id.slice(prefix.length); if (/^\d+$/.test(d)) { n = Math.max(n, parseInt(d, 10)); width = Math.max(width, d.length) } }
      let id = ''
      do { n++; id = `${prefix}${String(n).padStart(width, '0')}` } while (used.has(id))
      used.add(id)
      return id
    }
    let id = ''
    do { plain++; id = `P-${String(plain).padStart(4, '0')}` } while (used.has(id))
    used.add(id)
    return id
  }
}
