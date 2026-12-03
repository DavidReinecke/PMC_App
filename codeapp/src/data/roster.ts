import { positionIdMaker } from './positionIds'
import { orgLabel } from './orgCodes'
import type { EmploymentType, PayPlan, Position, RoleAssignment, Unit } from './types'
import { roleAppliesIn } from './access'
import { invalidSupervisors, need, normId, today, type Actor } from './services'
import type { DataProvider } from './provider'
import { UNASSIGNED, reportPatch } from './reporting'

// Weekly roster import. The roster is a spreadsheet exported from the HR system. It is read in the browser and only
// the fields below are kept. Pay, birth and retirement columns are never read.

export interface RosterPerson {
  employeeId: string
  name: string            // First Last, in normal capitalisation
  email: string           // work email, lower case
  plan: string            // GS, GW, WG ...
  grade: string           // the person's own current grade, for example GS-12
  title: string           // the organization's title, or the OPM title when there is none
  orgCode: string
  orgDesc: string
  tenure: string          // PERM, TEMP or TERM
  supervisory: string
}
/** The roster's PERM / TEMP / TERM, spelled out */
export const tenureLabel = (t: string) => ({ PERM: 'Permanent', TEMP: 'Temporary', TERM: 'Term' } as Record<string, string>)[t] ?? t
export interface ParsedRoster { people: RosterPerson[]; totalRows: number; otherAreaRows: number; problems: string[] }

const clean = (v: unknown) => (v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim())
/** Roster names are in capitals. "MCCLELLAN" becomes "McClellan", "O'BRIEN" becomes "O'Brien", "SMITH-JONES" becomes "Smith-Jones". */
export function nameCase(s: string) {
  return s.toLowerCase().replace(/(^|[\s\-'’.])([a-z])/g, (_m, a, b) => a + b.toUpperCase()).replace(/\bMc([a-z])/g, (_m, c) => 'Mc' + c.toUpperCase())
}
export const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s\-/(])([a-z])/g, (_m, a, b) => a + b.toUpperCase()).replace(/\(([A-Za-z]{1,3})\)/g, (_m, w) => `(${w.toUpperCase()})`)
const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter(Boolean).filter((_w, i, a) => i === 0 || i === a.length - 1).join(' ')

const REQUIRED = ['employee common id', 'org', 'org desc', 'pay plan', 'grade or level', 'name last', 'name first', 'email address work']

/** rows: the first sheet as rows of cells, header first. prefixes: the Org code prefixes of the enabled areas, for example ['WFNR']. */
export function parseRoster(rows: unknown[][], prefixes: string[]): ParsedRoster {
  const out: ParsedRoster = { people: [], totalRows: 0, otherAreaRows: 0, problems: [] }
  const head = (rows[0] ?? []).map((h) => clean(h).toLowerCase())
  const col = (n: string) => head.indexOf(n)   // first column with that name (the report has "Retirement Plan" twice)
  const missing = REQUIRED.filter((n) => col(n) < 0)
  if (missing.length) { out.problems.push(`This does not look like the weekly roster. Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`); return out }
  const get = (r: unknown[], n: string) => (col(n) < 0 ? '' : clean(r[col(n)]))
  const seen = new Set<string>()
  for (const r of rows.slice(1)) {
    const id = get(r, 'employee common id')
    if (!id) continue
    out.totalRows++
    const org = get(r, 'org').toUpperCase()
    if (!prefixes.some((p) => org.startsWith(p.toUpperCase()))) { out.otherAreaRows++; continue }
    if (seen.has(normId(id))) { out.problems.push(`Employee Common Id ${id} appears more than once. The first row is used.`); continue }
    seen.add(normId(id))
    const plan = get(r, 'pay plan').toUpperCase(); const g = get(r, 'grade or level'); const gn = parseInt(g, 10)
    out.people.push({
      employeeId: id, name: nameCase(`${get(r, 'name first')} ${get(r, 'name last')}`.trim()), email: get(r, 'email address work').toLowerCase(),
      plan, grade: plan ? `${plan}-${Number.isFinite(gn) ? gn : g}` : '', title: titleCase(get(r, 'position title organization') || get(r, 'position title opm')),
      orgCode: org, orgDesc: get(r, 'org desc'), tenure: get(r, 'perm temp term').toUpperCase(), supervisory: get(r, 'supervisory status desc'),
    })
  }
  return out
}

// ---------------------------------------------------------------- planning
export interface Change { field: 'Name' | 'Email' | 'Grade' | 'Org code'; from: string; to: string }
export interface PlanUpdate { position: Position; person: RosterPerson; changes: Change[] }
export interface PlanMatch { position: Position; person: RosterPerson | null; how: 'email' | 'name' | null }
export interface PlanNew { person: RosterPerson; suggestedUnitId: string }
export interface ImportPlan { updates: PlanUpdate[]; unchanged: number; matches: PlanMatch[]; missing: Position[]; newPeople: PlanNew[]; notes: string[] }

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\b(nr|wfnr|ga)\b/g, ' ').split(/\s+/).filter(Boolean).join(' ')
/** The unit for a roster Org: a saved Org code first, then an exact or contained name match when only one unit fits. */
export function suggestUnit(p: Pick<RosterPerson, 'orgCode' | 'orgDesc'>, units: Unit[]): string {
  const byCode = units.filter((u) => u.rosterOrgCodes?.includes(p.orgCode))
  if (byCode.length === 1) return byCode[0].id
  const d = words(p.orgDesc)
  const exact = units.filter((u) => words(u.name) === d)
  if (exact.length === 1) return exact[0].id
  const part = units.filter((u) => words(u.name).length > 3 && (d.includes(words(u.name)) || words(u.name).includes(d)))
  return part.length === 1 ? part[0].id : ''
}

export function planImport(roster: RosterPerson[], positions: Position[], units: Unit[]): ImportPlan {
  const plan: ImportPlan = { updates: [], unchanged: 0, matches: [], missing: [], newPeople: [], notes: [] }
  const byId = new Map(roster.map((p) => [normId(p.employeeId), p]))
  const used = new Set<string>()
  const seenIds = new Set<string>()
  for (const pos of positions) {
    const id = normId(pos.employeeId ?? '')
    if (!id) continue
    if (seenIds.has(id)) { plan.notes.push(`Employee Common Id ${pos.employeeId} is on more than one position (${pos.positionId} is a duplicate). Fix it in the Table of Organization.`); continue }
    seenIds.add(id)
    const person = byId.get(id)
    if (!person) { if (pos.status === 'Filled') plan.missing.push(pos); continue }
    used.add(id)
    const changes: Change[] = []
    if (pos.incumbent && nameKey(pos.incumbent) !== nameKey(person.name)) changes.push({ field: 'Name', from: pos.incumbent, to: person.name })
    else if (!pos.incumbent) changes.push({ field: 'Name', from: '', to: person.name })
    // The id matches, so the roster email replaces the one on the TO
    if (person.email && pos.incumbentEmail.toLowerCase() !== person.email) changes.push({ field: 'Email', from: pos.incumbentEmail, to: person.email })
    if (person.grade && (pos.currentGrade ?? '') !== person.grade) changes.push({ field: 'Grade', from: pos.currentGrade || 'not recorded', to: person.grade })
    if (person.orgCode && (pos.orgCode ?? '') !== person.orgCode) changes.push({ field: 'Org code', from: pos.orgCode ? orgLabel(pos.orgCode) : 'not set', to: orgLabel(person.orgCode) })
    if (changes.length) plan.updates.push({ position: pos, person, changes }); else plan.unchanged++
  }
  // Filled positions with no Employee Common Id yet: look for the person by work email, then by name
  const byEmail = new Map<string, RosterPerson[]>(); const byName = new Map<string, RosterPerson[]>()
  for (const p of roster) {
    if (used.has(normId(p.employeeId))) continue
    if (p.email) byEmail.set(p.email, [...(byEmail.get(p.email) ?? []), p])
    byName.set(nameKey(p.name), [...(byName.get(nameKey(p.name)) ?? []), p])
  }
  const taken = new Set<string>()
  for (const pos of positions) {
    if (pos.status !== 'Filled' || normId(pos.employeeId ?? '')) continue
    const e = byEmail.get(pos.incumbentEmail.toLowerCase()) ?? []
    const n = byName.get(nameKey(pos.incumbent)) ?? []
    let person: RosterPerson | null = null; let how: PlanMatch['how'] = null
    if (e.length === 1 && !taken.has(normId(e[0].employeeId))) { person = e[0]; how = 'email' }
    else if (!e.length && n.length === 1 && !taken.has(normId(n[0].employeeId))) { person = n[0]; how = 'name' }
    if (person) taken.add(normId(person.employeeId))
    plan.matches.push({ position: pos, person, how })
  }
  plan.newPeople = roster.filter((p) => !used.has(normId(p.employeeId)) && !taken.has(normId(p.employeeId)))
    .sort((a, b) => a.orgDesc.localeCompare(b.orgDesc) || a.name.localeCompare(b.name)).map((person) => ({ person, suggestedUnitId: suggestUnit(person, units) }))
  return plan
}

// ---------------------------------------------------------------- applying
export interface NewAssignment {
  person: RosterPerson
  mode: 'create' | 'fill'
  fillPositionId?: string          // Position.id of the vacant position to fill
  title: string; unitId: string
  supervisorId?: string | null     // a Position.id; null for a top position; left out for unassigned
  payPlan: PayPlan; grade: number; employmentType: EmploymentType
}
export interface ImportDecisions {
  updates: PlanUpdate[]                                   // updates the data administrator left ticked
  ids: { position: Position; person: RosterPerson }[]     // confirmed or typed Employee Common Ids, with the person's roster values
  vacate: Position[]
  assign: NewAssignment[]
  rememberUnits: boolean
}
export interface ImportResult { updated: number; idsSet: number; vacated: number; added: number; filled: number; unitsRemembered: number }

/** Used only once the data administrator has approved the match, so the roster email replaces the one on the TO. */
const patchFor = (person: RosterPerson): Partial<Position> => ({
  employeeId: person.employeeId, incumbent: person.name, currentGrade: person.grade,
  ...(person.email ? { incumbentEmail: person.email } : {}),
  ...(person.orgCode ? { orgCode: person.orgCode } : {}),
})

export async function applyRosterImport(p: DataProvider, areaId: string, d: ImportDecisions, positions: Position[], units: Unit[], actor: Actor, roles: RoleAssignment[]): Promise<ImportResult> {
  need(roles.some((r) => r.role === 'Data administrator' && roleAppliesIn(r, areaId)), 'Only a data administrator for this area can import its roster.')
  const res: ImportResult = { updated: 0, idsSet: 0, vacated: 0, added: 0, filled: 0, unitsRemembered: 0 }
  // Check everything before writing anything
  const claim = new Set<string>()
  const checkId = (id: string, positionLabel: string, ownerId?: string) => {
    const k = normId(id)
    need(!claim.has(k), `Employee Common Id ${id} is used twice in this import.`)
    const holder = positions.find((x) => x.employeeId && normId(x.employeeId) === k)
    need(!holder || holder.id === ownerId, `Employee Common Id ${id} is already on ${holder?.positionId} and cannot also go on ${positionLabel}.`)
    claim.add(k)
  }
  for (const x of d.ids) checkId(x.person.employeeId, x.position.positionId, x.position.id)
  const vacantIds = new Set<string>()
  const idPositions = new Set(d.ids.map((x) => x.position.id))
  const vacating = new Set(d.vacate.map((x) => x.id))
  for (const v of d.vacate) need(!idPositions.has(v.id), `${v.positionId} cannot be vacated and also get an Employee Common Id in the same import.`)
  for (const a of d.assign) {
    need(a.title.trim(), `Enter a title for ${a.person.name}.`)
    if (a.mode === 'fill') {
      const v = positions.find((x) => x.id === a.fillPositionId)
      need(v && (v.status === 'Vacant' || !v.employeeId || vacating.has(v.id)), `Choose a vacant position, one that has no Employee Common Id, or one you are vacating in this import, for ${a.person.name}.`)
      need(!idPositions.has(v!.id), `${v!.positionId} already gets an Employee Common Id from a match in this import.`)
      need(!vacantIds.has(v!.id), `${v!.positionId} was chosen for two people.`)
      vacantIds.add(v!.id)
      need(!a.supervisorId || !invalidSupervisors(v!, positions).has(a.supervisorId), `${v!.positionId} cannot report to itself or to one of its own reports.`)
      checkId(a.person.employeeId, v!.positionId, v!.id)
    } else {
      need(a.unitId, `Choose a unit for ${a.person.name}.`)
      checkId(a.person.employeeId, `a new position for ${a.person.name}`)
    }
  }
  // Updates, including people just matched by Employee Common Id
  const done = new Set<string>()
  for (const u of d.updates) { await p.updatePosition(u.position.id, patchFor(u.person)); done.add(u.position.id); res.updated++ }
  for (const x of d.ids) {
    if (done.has(x.position.id)) { res.idsSet++; continue }
    await p.updatePosition(x.position.id, patchFor(x.person)); res.idsSet++
  }
  for (const pos of d.vacate) {
    await p.updatePosition(pos.id, { previousIncumbent: pos.incumbent, incumbent: '', incumbentEmail: '', employeeId: '', currentGrade: '', status: 'Vacant', vacantSince: today() })
    res.vacated++
  }
  const nextPositionId = await positionIdMaker(p, areaId)   // area-unit-number, never reusing a removed position's number
  const remember = new Map<string, Set<string>>()
  for (const a of d.assign) {
    const base = { employeeId: a.person.employeeId, incumbent: a.person.name, incumbentEmail: a.person.email, currentGrade: a.person.grade, status: 'Filled' as const, previousIncumbent: '', vacantSince: null, ...(a.person.orgCode ? { orgCode: a.person.orgCode } : {}) }
    let unitId = a.unitId
    if (a.mode === 'fill') {
      const v = positions.find((x) => x.id === a.fillPositionId)!
      await p.updatePosition(v.id, { ...base, ...reportPatch(a.supervisorId === undefined ? UNASSIGNED : a.supervisorId, !!v.isTop) }); res.filled++
      unitId = v.unitId
    } else {
      const unit = units.find((u) => u.id === a.unitId)
      await p.createPosition({
        positionId: nextPositionId(a.unitId), title: a.title.trim(), areaId, unitId: a.unitId, unitName: unit?.name ?? '', payPlan: a.payPlan, grade: a.grade, series: '',
        employmentType: a.employmentType, supervisorId: a.supervisorId ?? null, ...(a.supervisorId === null ? { isTop: true } : {}), fundingStatus: 'Approved', ...base,
      }); res.added++
    }
    if (d.rememberUnits && a.person.orgCode && unitId) remember.set(unitId, (remember.get(unitId) ?? new Set()).add(a.person.orgCode))
  }
  for (const [unitId, codes] of remember) {
    const u = units.find((x) => x.id === unitId)
    const add = [...codes].filter((c) => !(u?.rosterOrgCodes ?? []).includes(c))
    if (u && add.length) { await p.updateUnit(u.id, { rosterOrgCodes: [...(u.rosterOrgCodes ?? []), ...add] }); res.unitsRemembered += add.length }
  }
  await p.logEvent({ areaId, type: 'Incumbent change', by: actor.name, note: '', summary: `Roster import: ${res.updated} updated, ${res.idsSet} ids set, ${res.added} added, ${res.filled} filled, ${res.vacated} vacated` })
  return res
}


// ---------------------------------------------------------------- checking the result
export interface Expectation {
  label: string
  positionId?: string        // Position.id to look at
  employeeId?: string        // or find the position that holds this Employee Common Id
  incumbent?: string; email?: string; grade?: string; orgCode?: string
  vacant?: boolean
}
/** What the Table of Organization should look like after the decisions are applied. */
export function expectationsFor(d: ImportDecisions): Expectation[] {
  const out: Expectation[] = []
  const person = (label: string, positionId: string | undefined, pr: RosterPerson): Expectation => ({ label, positionId, employeeId: pr.employeeId, incumbent: pr.name, email: pr.email || undefined, grade: pr.grade || undefined, orgCode: pr.orgCode || undefined })
  for (const u of d.updates) out.push(person(`${u.position.positionId} updated for ${u.person.name}`, u.position.id, u.person))
  for (const x of d.ids) if (!d.updates.some((u) => u.position.id === x.position.id)) out.push(person(`${x.position.positionId} has the Employee Common Id for ${x.person.name}`, x.position.id, x.person))
  for (const v of d.vacate) out.push({ label: `${v.positionId} is vacant`, positionId: v.id, vacant: true })
  for (const a of d.assign) out.push(person(a.mode === 'fill' ? `${a.person.name} is on their position` : `${a.person.name} was added as a new position`, a.mode === 'fill' ? a.fillPositionId : undefined, a.person))
  return out
}
/** Compare the expectations with positions freshly read back from the data store. */
export function verifyImport(expect: Expectation[], fresh: Position[]): { total: number; ok: number; problems: string[] } {
  const problems: string[] = []
  let ok = 0
  for (const e of expect) {
    const pos = e.positionId ? fresh.find((x) => x.id === e.positionId) : fresh.find((x) => x.employeeId && e.employeeId && normId(x.employeeId) === normId(e.employeeId))
    const bad: string[] = []
    if (!pos) bad.push('position not found')
    else {
      if (e.vacant) { if (pos.status !== 'Vacant' || pos.incumbent) bad.push('still has an incumbent') }
      if (e.employeeId && normId(pos.employeeId ?? '') !== normId(e.employeeId)) bad.push('Employee Common Id was not saved')
      if (e.incumbent && pos.incumbent !== e.incumbent) bad.push('name was not saved')
      if (e.email && pos.incumbentEmail.toLowerCase() !== e.email) bad.push('email was not saved')
      if (e.grade && (pos.currentGrade ?? '') !== e.grade) bad.push('current grade was not saved')
      if (e.orgCode && (pos.orgCode ?? '') !== e.orgCode) bad.push('org code was not saved')
    }
    if (bad.length) problems.push(`${e.label}: ${bad.join(', ')}`); else ok++
  }
  return { total: expect.length, ok, problems }
}
