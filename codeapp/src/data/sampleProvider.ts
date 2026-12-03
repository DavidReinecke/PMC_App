import type { DataProvider } from './provider'
import type { Area, Person, Position, RoleAssignment, Unit } from './types'
import { AREAS, POSITIONS, UNITS } from './sample'
import { SAMPLE_SPLITS, DETAILS, EVENTS, HIRING, LABOR, PAY_RATES, REQUESTS, ROLE_ROWS, STEPS, UPDATES } from './sampleSeed'

const copy = <T,>(rows: T[]) => rows.map((r) => ({ ...r }))
const delay = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 40))
let seq = 100
const nid = (p: string) => `${p}-${++seq}`

// In-memory provider for local development and demos. Changes last until the page reloads.
export function createSampleProvider(user: Person, roles: RoleAssignment[]): DataProvider {
  const units: Unit[] = copy(UNITS)
  const areas: Area[] = copy(AREAS)
  // Give about two thirds of the filled positions an Employee Common Id so the sample shows both cases
  const positions: Position[] = copy(POSITIONS).map((p, i) => ({ prepPercent: null, premiumOverride: null, ...p, ...SAMPLE_SPLITS[p.id], ...(p.status === 'Filled' && i % 3 !== 2 ? { employeeId: String(100100 + i) } : {}) }))
  const hiring = copy(HIRING), steps = copy(STEPS), events = copy(EVENTS), details = copy(DETAILS)
  const requests = copy(REQUESTS), updates = copy(UPDATES), roleRows = copy(ROLE_ROWS), labor = copy(LABOR)

  // generic helpers over a table held in memory
  function update<T extends { id: string }>(rows: T[], id: string, patch: Partial<T>): Promise<T> {
    const row = rows.find((r) => r.id === id)
    if (!row) return Promise.reject(new Error('Row not found'))
    Object.assign(row, patch)
    return delay({ ...row })
  }
  function create<T extends { id: string }>(rows: T[], prefix: string, data: Omit<T, 'id'>): Promise<T> {
    const row = { ...data, id: nid(prefix) } as T
    rows.push(row)
    return delay({ ...row })
  }
  const inArea = <T extends { areaId: string | null }>(rows: T[], areaId: string) => delay(copy(rows.filter((r) => r.areaId === areaId)))

  return {
    kind: 'sample',
    getCurrentUser: () => delay(user),
    getRoles: () => delay(roles),
    listAreas: () => delay(copy(areas)),
    createArea: (a) => create(areas, 'A', { ...a, enabled: true }),
    updateArea: (id, patch) => update(areas, id, patch),
    createUnit: (u) => create(units, 'U', u),
    listUnits: (areaId) => delay(copy(units.filter((u) => u.areaId === areaId))),
    updateUnit: (id, patch) => update(units, id, patch),

    listPositions: (a) => delay(copy(positions.filter((p) => p.areaId === a && !p.removed).map((p) => (p.status === 'Filled' ? { ...p, fundingStatus: 'Approved' as const } : p)))),
    listRemovedPositions: (a) => delay(copy(positions.filter((p) => p.areaId === a && p.removed))),
    createPosition: (p) => create(positions, 'P', p),
    updatePosition: (id, patch) => update(positions, id, patch),

    listHiringActions: (a) => inArea(hiring, a),
    createHiringAction: (x) => create(hiring, 'HA', x),
    updateHiringAction: (id, patch) => update(hiring, id, patch),

    listSteps: (a) => inArea(steps, a),
    createSteps: async (list) => Promise.all(list.map((s) => create(steps, 'S', s))),
    updateStep: (id, patch) => update(steps, id, patch),

    listEventsFor: (areaId, keys) => delay(copy(events.filter((e) => e.areaId === areaId && keys.some((k) => e.summary.includes(k)))).sort((a, b) => b.at.localeCompare(a.at))),
    async logEvent(e) { events.push({ ...e, id: nid('E'), at: new Date().toISOString() }) },

    listDetails: (a) => inArea(details, a),
    createDetail: (d) => create(details, 'D', d),
    async deleteDetail(id) { const i = details.findIndex((d) => d.id === id); if (i >= 0) details.splice(i, 1) },

    listRequests: (a) => inArea(requests, a),
    createRequest: (r) => create(requests, 'R', r),
    updateRequest: (id, patch) => update(requests, id, patch),

    listIncumbentUpdates: (a) => inArea(updates, a),
    createIncumbentUpdate: (u) => create(updates, 'U', u),
    updateIncumbentUpdate: (id, patch) => update(updates, id, patch),

    listRoleRows: (a) => delay(copy(roleRows.filter((r) => a === null || r.areaId === a || r.allAreas))),
    createRoleRow: (r) => create(roleRows, 'RR', r),
    updateRoleRow: (id, patch) => update(roleRows, id, patch),

    listPayRates: () => delay(copy(PAY_RATES)),
    listLaborSettings: () => delay(copy(labor)),
    async saveLaborSetting(areaId, patch) {
      const row = labor.find((l) => l.areaId === areaId)
      if (row) { Object.assign(row, patch); return delay({ ...row }) }
      return create(labor, 'L', { areaId, premium: 32, payStep: 5, tempPercent: 50, defaultPrep: 100, ...patch })
    },
  }
}
