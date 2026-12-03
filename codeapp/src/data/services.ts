// Business rules. They use only the primitive operations on DataProvider, so they behave the same
// against sample data and Dataverse. Each function throws an Error with a plain message when a rule is broken.
import { UNASSIGNED, reportPatch, reportState } from './reporting'
import type { DataProvider } from './provider'
import { approverRoleFor, approvesGrade, descendantIds, roleAppliesIn } from './access'
import { PERSON_REQUEST_TYPES } from './types'
import { positionIdMaker } from './positionIds'
import type {
  ApproverGroup, EventType, HiringAction, IncumbentUpdate, LaborSetting, PayPlan, PayRate, Priority, Position, PositionRequest,
  Area, RoleAssignment, RoleName, RoleRow, SelectionStep, Stage, Unit,
} from './types'

export const today = () => new Date().toISOString().slice(0, 10)
export const need = (cond: unknown, msg: string): void => { if (!cond) throw new Error(msg) }
const EMAIL = /^\S+@\S+\.\S+$/
export const validEmail = (s: string) => EMAIL.test(s.trim())

export interface Actor { name: string; email: string }

async function log(p: DataProvider, areaId: string, type: EventType, summary: string, by: string, note = '') {
  await p.logEvent({ summary, type, areaId, by, note })
}

// ---------- positions and incumbents ----------
/** Employee Common Ids are compared without spaces or leading zeros. */
export const normId = (s: string) => s.replace(/\s+/g, '').replace(/^0+(?=\d)/, '')
export const validEmployeeId = (s: string) => /^\d{1,12}$/.test(s.trim())

/**
 * Fill, change or vacate a position. Everyone on the Table of Organization needs an Employee Common Id so the weekly roster can
 * find them. `allowMissingId` is only for a new hire entering on duty, whose id arrives with the next roster import.
 */
export async function applyIncumbent(p: DataProvider, pos: Position, who: { name: string; email: string; employeeId?: string } | null, actor: Actor, opts: { allowMissingId?: boolean } = {}): Promise<Position> {
  let employeeId = ''
  if (who) {
    employeeId = (who.employeeId ?? '').trim()
    if (employeeId || !opts.allowMissingId) {
      need(validEmployeeId(employeeId), 'Enter the person’s Employee Common Id (numbers only).')
      const others = await p.listPositions(pos.areaId)
      const dup = others.find((x) => x.id !== pos.id && x.employeeId && normId(x.employeeId) === normId(employeeId))
      need(!dup, `Employee Common Id ${employeeId} is already on ${dup?.positionId} (${dup?.incumbent}).`)
    }
  }
  const patch: Partial<Position> = who
    ? { incumbent: who.name, incumbentEmail: who.email.toLowerCase(), status: 'Filled', fundingStatus: 'Approved', previousIncumbent: '', vacantSince: null, employeeId, currentGrade: '' }
    : { previousIncumbent: pos.incumbent, incumbent: '', incumbentEmail: '', status: 'Vacant', vacantSince: today(), employeeId: '', currentGrade: '' }
  const updated = await p.updatePosition(pos.id, patch)
  await log(p, pos.areaId, 'Incumbent change', who ? `${pos.positionId} filled by ${who.name}` : `${pos.positionId} vacated (${pos.incumbent})`, actor.name)
  return updated
}

export async function submitIncumbentUpdate(p: DataProvider, pos: Position, d: { type: IncumbentUpdate['type']; name: string; email: string; effective: string | null; reason: string }, actor: Actor) {
  if (d.type !== 'Vacate') {
    need(d.name.trim(), 'Enter the new incumbent’s name.')
    need(validEmail(d.email), 'Enter a valid sign-in email for the new incumbent.')
  }
  need(d.reason.trim(), 'Enter a reason.')
  const n = (await p.listIncumbentUpdates(pos.areaId)).length + 1
  return p.createIncumbentUpdate({
    updateId: `INC-${String(n).padStart(4, '0')}`, positionId: pos.id, areaId: pos.areaId, type: d.type,
    newIncumbent: d.type === 'Vacate' ? '' : d.name.trim(), newIncumbentEmail: d.type === 'Vacate' ? '' : d.email.trim().toLowerCase(),
    effectiveDate: d.effective, reason: d.reason.trim(), requestedBy: actor.name, requestedByEmail: actor.email,
    createdOn: today(), status: 'Pending', decidedBy: '', decidedOn: null, comment: '',
  })
}

export async function decideIncumbentUpdate(p: DataProvider, u: IncumbentUpdate, pos: Position, apply: boolean, comment: string, actor: Actor, roles: { role: RoleName }[], employeeId = '') {
  need(roles.some((r) => r.role === 'Data administrator'), 'Only a data administrator can apply or reject an incumbent update.')
  need(u.status === 'Pending', 'This update was already decided.')
  if (!apply) need(comment.trim(), 'Enter a comment when rejecting.')
  if (apply) await applyIncumbent(p, pos, u.type === 'Vacate' ? null : { name: u.newIncumbent, email: u.newIncumbentEmail, employeeId }, actor)
  return p.updateIncumbentUpdate(u.id, { status: apply ? 'Applied' : 'Rejected', decidedBy: actor.name, decidedOn: today(), comment: comment.trim() })
}

// ---------- reporting lines ----------
/** Position ids that may NOT become the supervisor of `pos`: itself and everyone below it. */
export const invalidSupervisors = (pos: Position, all: Position[]) => descendantIds(new Set([pos.id]), all)

/** Change who `pos` reports to. Pass null to make it a top position, or UNASSIGNED to say no one is assigned yet. */
export async function setSupervisor(p: DataProvider, pos: Position, target: string | null, all: Position[]): Promise<Position> {
  if (target === reportState(pos)) return pos
  if (target && target !== UNASSIGNED) {
    need(all.some((x) => x.id === target), 'That supervisor position was not found.')
    need(!invalidSupervisors(pos, all).has(target), `${pos.positionId} cannot report to itself or to one of its own direct or indirect reports.`)
  }
  return p.updatePosition(pos.id, reportPatch(target, !!pos.isTop))
}

/** Give a position a custom title, shown instead of its OPM title. An empty title goes back to the OPM title. */
export async function setOrgCode(p: DataProvider, pos: Position, code: string, roles: { role: RoleName }[]): Promise<Position> {
  need(roles.some((r) => r.role === 'Data administrator'), 'Only a data administrator can change a position’s org code.')
  const c = code.trim().toUpperCase()
  need(c.length <= 11, 'An org code is 11 characters or fewer.')
  if (c === (pos.orgCode ?? '')) return pos
  return p.updatePosition(pos.id, { orgCode: c })
}

/**
 * Remove a vacant position from the organization. Only a data administrator can. The row is kept and marked removed,
 * not deleted, so history stays intact. It cannot be brought back; add a new position instead. A position with people or open work
 * attached is refused, with the reason, so nothing is left pointing at a position that has disappeared.
 */
export async function removePosition(p: DataProvider, pos: Position, positions: Position[], roles: { role: RoleName }[]): Promise<Position> {
  need(roles.some((r) => r.role === 'Data administrator'), 'Only a data administrator can remove a position.')
  need(pos.status === 'Vacant', `${pos.positionId} is filled. Vacate it first, then remove it.`)
  const reports = positions.filter((x) => x.supervisorId === pos.id)
  need(!reports.length, `${reports.length} position${reports.length > 1 ? 's report' : ' reports'} to ${pos.positionId} (${reports.slice(0, 3).map((x) => x.positionId).join(', ')}${reports.length > 3 ? ', …' : ''}). Move ${reports.length > 1 ? 'them' : 'it'} to another supervisor first.`)
  const [hiring, requests, updates, details] = await Promise.all([p.listHiringActions(pos.areaId), p.listRequests(pos.areaId), p.listIncumbentUpdates(pos.areaId), p.listDetails(pos.areaId)])
  const ha = hiring.find((h) => h.positionId === pos.id && h.stage !== 'Cancelled')
  need(!ha, `${pos.positionId} has a hiring action in progress (${ha?.actionId}, ${ha?.stage}). Cancel it first.`)
  const rq = requests.find((r) => r.positionId === pos.id && r.status === 'Submitted')
  need(!rq, `${pos.positionId} has a PMC request waiting for review (${rq?.requestId}). Wait for the decision or have it withdrawn.`)
  const up = updates.find((u) => u.positionId === pos.id && u.status === 'Pending')
  need(!up, `${pos.positionId} has an incumbent change request waiting (${up?.updateId}). Apply or reject it first.`)
  need(!details.some((d) => d.homePositionId === pos.id || d.detailedToId === pos.id), `Someone is detailed to or from ${pos.positionId}. Remove the detail first.`)
  return p.updatePosition(pos.id, { removed: true })
}

export async function setCustomTitle(p: DataProvider, pos: Position, title: string, roles: { role: RoleName }[]): Promise<Position> {
  need(roles.some((r) => r.role === 'Data administrator'), 'Only a data administrator can change a position’s title.')
  const t = title.trim()
  need(t.length <= 120, 'Keep the title to 120 characters or fewer.')
  const next = t === pos.title ? '' : t
  if (next === (pos.customTitle?.trim() ?? '')) return pos
  return p.updatePosition(pos.id, { customTitle: next })
}

// ---------- PMC requests ----------
export interface RequestDraft {
  type: PositionRequest['type']; positionId: string | null; unitId: string | null; proposedTitle: string; reportsToId: string | null; priority: Priority
  payPlan: PayPlan; grade: number; employmentType: PositionRequest['employmentType']; justification: string; fundingSource: string
  personName?: string; personEmail?: string   // detailer or reassignee, for Fill with detailer and Non-competitive reassignment
}
export function validateRequest(d: RequestDraft) {
  if (d.type === 'Add position') { need(d.unitId, 'Choose a unit.'); need(d.proposedTitle.trim(), 'Enter a proposed title.'); need(d.reportsToId, 'Choose who the new position will report to.') }
  else need(d.positionId, d.type === 'Fill with detailer' ? 'Choose the position to fill.' : 'Choose the vacant position.')
  if (PERSON_REQUEST_TYPES.includes(d.type)) {
    need((d.personName ?? '').trim(), `Enter the name of the person to ${d.type === 'Fill with detailer' ? 'detail' : 'reassign'}.`)
    need(validEmail(d.personEmail ?? ''), 'Enter a valid email address for that person.')
  }
  need(d.justification.trim(), 'Enter a justification.')
  // Only a new position needs a funding source. An existing position's funding is already set.
  // A new position can also say funding is not approved yet.
  if (d.type === 'Add position') need(d.fundingSource.trim(), 'Enter a funding source, or say funding is not approved yet.')
}
export async function submitRequest(p: DataProvider, areaId: string, d: RequestDraft, actor: Actor, existing?: PositionRequest) {
  validateRequest(d)
  const isPerson = PERSON_REQUEST_TYPES.includes(d.type)
  const body = { ...d, reportsToId: d.type === 'Add position' ? d.reportsToId : null, areaId, proposedTitle: d.proposedTitle.trim(), justification: d.justification.trim(), fundingSource: d.type === 'Add position' ? d.fundingSource.trim() : '', personName: isPerson ? (d.personName ?? '').trim() : '', personEmail: isPerson ? (d.personEmail ?? '').trim().toLowerCase() : '' }
  if (existing) {
    need(existing.status === 'Returned' || existing.status === 'Submitted', 'Only a returned or submitted request can be edited.')
    return p.updateRequest(existing.id, { ...body, status: 'Submitted', requestDate: today(), decidedBy: '', decidedOn: null, pmcComment: '' })
  }
  const n = (await p.listRequests(areaId)).length + 1
  return p.createRequest({ ...body, requestId: `REQ-${String(n).padStart(4, '0')}`, requestedBy: actor.name, requestedByEmail: actor.email, requestDate: today(), status: 'Submitted', decidedBy: '', decidedOn: null, pmcComment: '' })
}
export const withdrawRequest = (p: DataProvider, r: PositionRequest) => {
  need(r.status === 'Submitted' || r.status === 'Returned', 'Only an open request can be withdrawn.')
  return p.updateRequest(r.id, { status: 'Withdrawn' })
}
/** Adds a dated, signed line to the request's comment thread without changing its status. */
const addComment = (old: string, comment: string, actor: Actor) => (comment.trim() ? [old.trim(), `${actor.name} (${today()}): ${comment.trim()}`].filter(Boolean).join('\n') : old)
export async function commentRequest(p: DataProvider, r: PositionRequest, comment: string, actor: Actor) {
  need(r.status === 'Submitted' || r.status === 'Returned', 'Comments can only be added to an open request.')
  need(comment.trim(), 'Enter a comment.')
  return p.updateRequest(r.id, { pmcComment: addComment(r.pmcComment, comment, actor) })
}
const needApprover = (r: PositionRequest, roles: { role: RoleName }[]) =>
  need(approvesGrade(roles, r.grade), `Only the ${approverRoleFor(r.grade)} can decide a grade ${r.grade} request.`)
export async function clearRequest(p: DataProvider, r: PositionRequest, comment: string, approved: Priority, actor: Actor, roles: { role: RoleName }[]) {
  need(r.status === 'Submitted', 'This request was already decided.')
  needApprover(r, roles)
  let positionId = r.positionId
  if (r.type === 'Add position') {
    const unit = (await p.listUnits(r.areaId)).find((u) => u.id === r.unitId)
    // The requestor said who the new position reports to. If that position no longer exists it is left unassigned.
    const boss = r.reportsToId ? (await p.listPositions(r.areaId)).find((x) => x.id === r.reportsToId) : undefined
    // Numbered area-unit-number, for example NR-YR-143
    const newPositionId = (await positionIdMaker(p, r.areaId))(r.unitId)
    const created = await p.createPosition({
      positionId: newPositionId, title: r.proposedTitle, areaId: r.areaId, unitId: r.unitId ?? '', unitName: unit?.name ?? '',
      payPlan: r.payPlan, grade: r.grade, series: '', employmentType: r.employmentType, status: 'Vacant', incumbent: '', incumbentEmail: '',
      previousIncumbent: '', supervisorId: boss?.id ?? null, fundingStatus: 'Pending', vacantSince: today(),
    })
    positionId = created.id
    // Make sure it really is there before the request is marked approved
    need((await p.listPositions(r.areaId)).some((x) => x.id === created.id), `The new position ${created.positionId} was saved but could not be found again. Check the Position table, and do not approve the request twice.`)
  }
  if (r.type === 'Add position') return p.updateRequest(r.id, { status: 'Cleared', decidedBy: actor.name, decidedOn: today(), pmcComment: addComment(r.pmcComment, comment, actor), positionId })
  need(positionId, 'The request has no position.')
  // A detail or a non-competitive reassignment names the person up front, so nothing is advertised. It still opens a hiring
  // action, already at Selection approved, so HR can track the paperwork and the entry on duty date in Vacancies & Hiring.
  if (PERSON_REQUEST_TYPES.includes(r.type)) {
    const actions = await p.listHiringActions(r.areaId)
    const open = actions.find((h) => h.positionId === positionId && h.stage !== 'Cancelled' && h.stage !== 'Onboarding complete')
    need(!open, `This position already has a hiring action in progress (${open?.actionId}, ${open?.stage}). Finish or cancel it first.`)
    const n = actions.length + 1
    const note = `${actor.name} (${today()}): PMC approved ${r.type.toLowerCase()} for ${r.personName} (${r.personEmail}). The requestor submits it in HRSD.`
    const haId = `HA-${String(n).padStart(4, '0')}`
    await p.createHiringAction({ actionId: haId, positionId: positionId!, areaId: r.areaId, stage: 'Selection approved', candidate: r.personName ?? '', proposedGrade: `${r.payPlan}-${r.grade}`, entryOnDuty: null, requestedPriority: r.priority, approvedPriority: r.priority, priorityBy: actor.name, notes: note })
    await log(p, r.areaId, 'Stage change', `${r.requestId} approved: ${r.type} for ${r.personName} (${r.personEmail}). Hiring action ${haId} opened at Selection approved`, actor.name, comment)
    return p.updateRequest(r.id, { status: 'Cleared', decidedBy: actor.name, decidedOn: today(), pmcComment: addComment(r.pmcComment, comment, actor), positionId })
  }
  const filledNow = (await p.listPositions(r.areaId)).some((x) => x.id === positionId && x.status === 'Filled')
  const existing = (await p.listHiringActions(r.areaId)).find((h) => h.positionId === positionId && h.stage !== 'Cancelled' && !(h.stage === 'EOD date set' && filledNow))
  if (!existing) {
    const n = (await p.listHiringActions(r.areaId)).length + 1
    const haId = `HA-${String(n).padStart(4, '0')}`
    await p.createHiringAction({ actionId: haId, positionId: positionId!, areaId: r.areaId, stage: 'Cleared to advertise', candidate: '', proposedGrade: '', entryOnDuty: null, requestedPriority: r.priority, approvedPriority: approved, priorityBy: actor.name })
    await log(p, r.areaId, 'Stage change', `${r.requestId} cleared. Hiring action ${haId} opened at Cleared to advertise`, actor.name, comment)
  }
  if (existing) await p.updateHiringAction(existing.id, { requestedPriority: r.priority, approvedPriority: approved, priorityBy: actor.name })
  return p.updateRequest(r.id, { status: 'Cleared', decidedBy: actor.name, decidedOn: today(), pmcComment: addComment(r.pmcComment, comment, actor), positionId })
}
/** Plain-words account of what approving a request did, shown to the approver and used on the request. */
export async function approvalSummary(p: DataProvider, r: PositionRequest): Promise<string> {
  const [positions, actions] = await Promise.all([p.listPositions(r.areaId), p.listHiringActions(r.areaId)])
  const pos = positions.find((x) => x.id === r.positionId)
  const ha = actions.filter((h) => h.positionId === r.positionId).sort((a, b) => b.actionId.localeCompare(a.actionId))[0]
  const label = pos ? `${pos.positionId} ${pos.title}` : 'the position'
  if (r.type === 'Add position') {
    const boss = pos?.supervisorId ? positions.find((x) => x.id === pos.supervisorId) : undefined
    return `${r.requestId} approved. ${label} was added to the Table of Organization${pos?.unitName ? ` in ${pos.unitName}` : ''} as a vacant position${boss ? `, reporting to ${boss.positionId} ${boss.title}` : ' with no supervisor yet'}. Its funding status is Pending until funding is set. Nothing is advertised: submit a separate Advertise vacancy request when it is ready to fill.`
  }
  if (PERSON_REQUEST_TYPES.includes(r.type)) return `${r.requestId} approved. ${ha ? `Hiring action ${ha.actionId} was opened for ${r.personName} at ${ha.stage}, under Onboarding on Vacancies & Hiring. ` : ''}${r.requestedBy} is emailed to submit the request in HRSD with the selectee's resume, most recent SF-50, most recent EPAP and a Statement of Specialized Experience.`
  return `${r.requestId} approved. ${ha ? `Hiring action ${ha.actionId} for ${label} is at ${ha.stage} on Vacancies & Hiring. ` : ''}${r.requestedBy} is emailed to submit the request in HRSD.`
}

export function returnRequest(p: DataProvider, r: PositionRequest, comment: string, actor: Actor, roles: { role: RoleName }[]) {
  need(r.status === 'Submitted', 'This request was already decided.')
  needApprover(r, roles)
  need(comment.trim(), 'Enter a comment explaining what to change.')
  return p.updateRequest(r.id, { status: 'Returned', decidedBy: actor.name, decidedOn: today(), pmcComment: addComment(r.pmcComment, comment, actor) })
}

// ---------- hiring ----------
/** The step that sent the selection back, while the action is waiting for the requestor to respond. */
export function returnedStep(h: Pick<HiringAction, 'id' | 'stage'>, steps: SelectionStep[]): SelectionStep | undefined {
  if (h.stage !== 'Interviews') return undefined
  const mine = steps.filter((s) => s.actionId === h.id)
  const round = mine.reduce((m, s) => Math.max(m, s.round), 0)
  return mine.find((s) => s.round === round && s.decision === 'Returned')
}
/** HR adds a note the requestor can read on the hiring action. */
export async function addHiringNote(p: DataProvider, h: HiringAction, text: string, actor: Actor, roles: { role: RoleName }[]) {
  needHR(roles)
  need(text.trim(), 'Enter the note.')
  const updated = await p.updateHiringAction(h.id, { notes: addComment(h.notes ?? '', text, actor) })
  await log(p, h.areaId, 'Stage change', `${h.actionId}: HR note added`, actor.name, text.trim())
  return updated
}
/** The requestor (or backup) cancels the announcement. The position stays vacant and can be requested again. */
export async function cancelAnnouncement(p: DataProvider, h: HiringAction, reason: string, actor: Actor, roles: { role: RoleName }[]) {
  await needOwner(p, h, actor, roles)
  need(ADVANCE_STAGES.includes(h.stage), 'Only an announcement that has not been sent for approval can be cancelled.')
  need(reason.trim(), 'Enter the reason for cancelling.')
  const updated = await p.updateHiringAction(h.id, { stage: 'Cancelled', notes: addComment(h.notes ?? '', `Announcement cancelled. ${reason.trim()}`, actor) })
  await log(p, h.areaId, 'Stage change', `${h.actionId}: announcement cancelled`, actor.name, reason)
  return updated
}
export const ADVANCE_STAGES: Stage[] = ['Cleared to advertise', 'Announced', 'Certificate issued', 'Interviews']

// Who owns a hiring action: the requestor (or backup) on the request that opened it. Data administrators can act on any.
export const isRequestOwner = (r: PositionRequest, email: string) => {
  const e = email.toLowerCase()
  return r.requestedByEmail.toLowerCase() === e || (!!r.backupEmail && r.backupEmail.toLowerCase() === e)
}
export const requestForAction = (h: Pick<HiringAction, 'positionId'>, requests: PositionRequest[]) =>
  requests.filter((r) => r.positionId === h.positionId && r.status === 'Cleared')
    .sort((a, b) => (b.decidedOn ?? b.requestDate).localeCompare(a.decidedOn ?? a.requestDate))[0]
const isDataAdmin = (roles: { role: RoleName }[]) => roles.some((r) => r.role === 'Data administrator')
export const canWorkAction = (h: Pick<HiringAction, 'positionId'>, requests: PositionRequest[], email: string, roles: { role: RoleName }[]) => {
  if (isDataAdmin(roles)) return true
  if (roles.length) return false   // acting in another role: requestor actions belong to the Requestor role
  const r = requestForAction(h, requests)
  return !!r && isRequestOwner(r, email)
}
async function needOwner(p: DataProvider, h: HiringAction, actor: Actor, roles: { role: RoleName }[]) {
  need(canWorkAction(h, await p.listRequests(h.areaId), actor.email, roles), 'Only the requestor on this request, their backup, or a data administrator can do this.')
}
export const groupLabel = (g: ApproverGroup) => (g === 'Supervisor' ? 'Requestor' : g)

/** Hand a request (and the hiring action it opened) to someone else, for example when the requestor moves on. */
export async function reassignRequest(p: DataProvider, r: PositionRequest, to: { name: string; email: string }, actor: Actor, roles: { role: RoleName }[]) {
  need(r.status !== 'Withdrawn', 'A withdrawn request cannot be reassigned.')
  need(isDataAdmin(roles) || (!roles.length && r.requestedByEmail.toLowerCase() === actor.email.toLowerCase()), 'Only the requestor (acting as Requestor) or a data administrator can reassign a request.')
  need(to.name.trim(), 'Enter the person’s name.'); need(validEmail(to.email), 'Enter a valid sign-in email.')
  const email = to.email.trim().toLowerCase()
  need(email !== r.requestedByEmail.toLowerCase(), `${to.name.trim()} is already the requestor.`)
  const clearBackup = !!r.backupEmail && r.backupEmail.toLowerCase() === email
  const updated = await p.updateRequest(r.id, { requestedBy: to.name.trim(), requestedByEmail: email, ...(clearBackup ? { backupName: '', backupEmail: '' } : {}) })
  await log(p, r.areaId, 'Stage change', `${r.requestId}: requestor changed from ${r.requestedBy} to ${to.name.trim()}`, actor.name)
  return updated
}
/** Add, change or remove (null) the person who covers for the requestor. */
export async function setBackup(p: DataProvider, r: PositionRequest, to: { name: string; email: string } | null, actor: Actor, roles: { role: RoleName }[]) {
  need(r.status !== 'Withdrawn', 'A withdrawn request cannot have a backup.')
  need(isDataAdmin(roles) || (!roles.length && r.requestedByEmail.toLowerCase() === actor.email.toLowerCase()), 'Only the requestor (acting as Requestor) or a data administrator can change the backup.')
  if (!to) return p.updateRequest(r.id, { backupName: '', backupEmail: '' })
  need(to.name.trim(), 'Enter the person’s name.'); need(validEmail(to.email), 'Enter a valid sign-in email.')
  const email = to.email.trim().toLowerCase()
  need(email !== r.requestedByEmail.toLowerCase(), 'The backup must be someone other than the requestor.')
  const updated = await p.updateRequest(r.id, { backupName: to.name.trim(), backupEmail: email })
  await log(p, r.areaId, 'Stage change', `${r.requestId}: backup set to ${to.name.trim()}`, actor.name)
  return updated
}

/** Only HR (and data administrators) move a hiring action between stages. The app moves it automatically when a selection is submitted, approved or returned. */
export const canStageAction = (roles: { role: RoleName }[]) => roles.some((r) => r.role === 'HR' || r.role === 'Data administrator')
const needHR = (roles: { role: RoleName }[]) => need(canStageAction(roles), 'Only HR can do this.')

export async function setStage(p: DataProvider, h: HiringAction, stage: Stage, actor: Actor, roles: { role: RoleName }[]) {
  needHR(roles)
  need(ADVANCE_STAGES.includes(h.stage) && ADVANCE_STAGES.includes(stage), 'HR sets the stage while the announcement is open, before the selection goes to approval.')
  const updated = await p.updateHiringAction(h.id, { stage })
  await log(p, h.areaId, 'Stage change', `${h.actionId}: ${h.stage} to ${stage}`, actor.name)
  return updated
}

/** "GS-12 Step 3" gives plan GS, grade 12. Falls back to the position's own plan and grade. */
export function parseGrade(text: string, pos: Position): { plan: PayPlan; grade: number } {
  const m = /^(GS|GW|WG)-(\d{1,2})/i.exec(text.trim())
  return m ? { plan: m[1].toUpperCase() as PayPlan, grade: Number(m[2]) } : { plan: pos.payPlan, grade: pos.grade }
}
export function finalApprover(_plan: PayPlan, grade: number): ApproverGroup {
  return approverRoleFor(grade) as ApproverGroup
}

/** The stages a requestor can submit a selection from. */
export const SELECTION_STAGES: Stage[] = ['Certificate issued', 'Interviews']
export async function submitSelection(p: DataProvider, h: HiringAction, pos: Position, candidate: string, gradeText: string, dutyLocation: string, incentives: string, actor: Actor, roles: { role: RoleName }[]) {
  await needOwner(p, h, actor, roles)
  need(SELECTION_STAGES.includes(h.stage), 'Selections are submitted once the certificate is issued or during interviews.')
  need(candidate.trim(), 'Enter the selected candidate.')
  need(dutyLocation.trim(), 'Enter the duty location.')
  need(incentives.trim(), 'Say which hiring incentives were promised, or choose that none were.')
  need(/^(GS|GW|WG)-\d{1,2}(\s+Step\s+\d{1,2})?$/i.test(gradeText.trim()), 'Enter the grade like “GS-12 Step 3”.')
  const { plan, grade } = parseGrade(gradeText, pos)
  const prior = (await p.listSteps(h.areaId)).filter((s) => s.actionId === h.id)
  const round = prior.reduce((m, s) => Math.max(m, s.round), 0) + 1
  const requestorEmail = requestForAction(h, await p.listRequests(h.areaId))?.requestedByEmail ?? actor.email
  // Two steps: the requestor (done when they submit) and the approver for the grade. There is no Budget step.
  const groups: ApproverGroup[] = ['Supervisor', finalApprover(plan, grade)]
  await p.createSteps(groups.map((group, i) => ({
    name: `${h.actionId} · Step ${i + 1}`, actionId: h.id, areaId: h.areaId, sequence: (i + 1) as 1 | 2 | 3, group,
    // The requestor's own step is done when they submit the selection, so the first approver is next.
    decision: i === 0 ? 'Approved' : 'Pending', decidedBy: i === 0 ? actor.name : '', decidedOn: i === 0 ? today() : null, comment: i === 0 ? 'Submitted the selection' : '', round,
    supervisorEmail: requestorEmail, positionText: pos.title,
  })))
  const updated = await p.updateHiringAction(h.id, { stage: 'Selection approval', candidate: candidate.trim(), proposedGrade: gradeText.trim(), dutyLocation: dutyLocation.trim(), incentives: incentives.trim() })
  await log(p, h.areaId, 'Selection routed', `${h.actionId}: ${candidate.trim()} routed for approval (round ${round}). Duty location: ${dutyLocation.trim()}. Incentives: ${incentives.trim()}`, actor.name)
  return updated
}

const FINAL_ROLES: Record<ApproverGroup, RoleName[]> = {
  Supervisor: [], Budget: ['Budget'], 'GW11+ approver': ['GW11+ approver'], 'GS/GW 10- approver': ['GS/GW 10- approver'],
}
/** `owner` is true when the person is the requestor or backup on the request behind this hiring action. */
export function canDecide(step: SelectionStep, roles: { role: RoleName }[], owner: boolean): boolean {
  if (step.decision !== 'Pending') return false
  if (isDataAdmin(roles)) return true
  if (step.group === 'Supervisor') return owner
  return roles.some((r) => FINAL_ROLES[step.group].includes(r.role))
}

export async function decideStep(p: DataProvider, s: SelectionStep, approve: boolean, comment: string, actor: Actor, roles: { role: RoleName }[]) {
  need(s.decision === 'Pending', 'This step is not waiting on a decision.')
  if (!approve) need(comment.trim(), 'Enter a comment when returning a selection.')
  const h = (await p.listHiringActions(s.areaId)).find((x) => x.id === s.actionId)
  need(h, 'Hiring action not found.')
  need(canDecide(s, roles, canWorkAction(h!, await p.listRequests(s.areaId), actor.email, roles)), 'You are not an approver for this step.')
  await p.updateStep(s.id, { decision: approve ? 'Approved' : 'Returned', decidedBy: actor.name, decidedOn: today(), comment: comment.trim() })
  if (approve) {
    // Rounds made before the Budget step was removed still have three steps, so go to whichever step is next
    const next = (await p.listSteps(s.areaId)).filter((x) => x.actionId === s.actionId && x.round === s.round && x.sequence > s.sequence).sort((a, b) => a.sequence - b.sequence)[0]
    if (next) await p.updateStep(next.id, { decision: 'Pending' })
    else await p.updateHiringAction(h!.id, { stage: 'Selection approved' })
    await log(p, s.areaId, 'Approval', `${h!.actionId}: step ${s.sequence} (${s.group}) approved`, actor.name, comment)
  } else {
    await p.updateHiringAction(h!.id, { stage: 'Interviews' })
    await log(p, s.areaId, 'Approval', `${h!.actionId}: returned at step ${s.sequence} (${s.group})`, actor.name, comment)
  }
}

/** Stages before a selection is made, and the stages after it is approved (onboarding). */
export const PRE_STAGES: Stage[] = ['Cleared to advertise', 'Announced', 'Certificate issued', 'Interviews', 'Selection approval']
export const POST_STAGES: Stage[] = ['Selection approved', 'Final offer letter sent', 'Offer accepted', 'EOD date set', 'Onboarding complete']
/** HR marks onboarding complete as the last step. The action then leaves the active Onboarding list and stays in its History. */
export const isOnboardingDone = (h: Pick<HiringAction, 'stage'>) => h.stage === 'Onboarding complete'
/** Stages HR picks by hand after approval. EOD date set happens when HR enters the date. */
/** The person selected for each position, from the day selection is approved until HR marks onboarding complete. Keyed by Position.id. */
export function selectedPeople(hiring: HiringAction[]): Map<string, HiringAction> {
  const m = new Map<string, HiringAction>()
  for (const h of [...hiring].sort((a, b) => a.actionId.localeCompare(b.actionId))) {
    if (POST_STAGES.includes(h.stage) && h.stage !== 'Onboarding complete' && h.candidate.trim()) m.set(h.positionId, h)
  }
  return m
}
export const POST_SETTABLE: Stage[] = ['Selection approved', 'Final offer letter sent', 'Offer accepted']
export const isOnboarded = (h: HiringAction, pos?: Position) => h.stage === 'EOD date set' && !!h.candidate && pos?.status === 'Filled' && pos.incumbent === h.candidate

export async function setPostStage(p: DataProvider, h: HiringAction, stage: Stage, actor: Actor, roles: { role: RoleName }[]) {
  needHR(roles)
  need(POST_STAGES.includes(h.stage) && h.stage !== 'EOD date set' && h.stage !== 'Onboarding complete', 'The selection must be approved first, and an action with an entry on duty date is already at its last stage.')
  need(POST_SETTABLE.includes(stage), 'Choose a stage after the selection.')
  if (stage === h.stage) return h
  const u = await p.updateHiringAction(h.id, { stage })
  await log(p, h.areaId, 'Stage change', `${h.actionId}: ${h.stage} to ${stage}`, actor.name)
  return u
}

export async function setEntryOnDuty(p: DataProvider, h: HiringAction, date: string, actor: Actor, roles: { role: RoleName }[]) {
  needHR(roles)
  need(POST_STAGES.includes(h.stage) && !isOnboardingDone(h), 'Selection must be approved first, and onboarding is not complete.')
  need(h.candidate, 'The action has no selected candidate.')
  need(/^\d{4}-\d{2}-\d{2}$/.test(date), 'Choose an entry on duty date.')
  const u = await p.updateHiringAction(h.id, { stage: 'EOD date set', entryOnDuty: date })
  await log(p, h.areaId, 'Stage change', `${h.actionId}: entry on duty ${date}`, actor.name)
  return u
}

/** HR closes out onboarding once the person has started. Needs the entry on duty date. */
export async function completeOnboarding(p: DataProvider, h: HiringAction, actor: Actor, roles: { role: RoleName }[]) {
  needHR(roles)
  need(h.stage === 'EOD date set', 'Set the entry on duty date before marking onboarding complete.')
  const u = await p.updateHiringAction(h.id, { stage: 'Onboarding complete' })
  await log(p, h.areaId, 'Stage change', `${h.actionId}: onboarding complete for ${h.candidate}`, actor.name)
  return u
}

/** On or after the entry on duty date: put the selectee on the position. Their sign-in email lets them see it. */
export async function enterOnDuty(p: DataProvider, h: HiringAction, pos: Position, email: string, actor: Actor, roles: { role: RoleName }[]) {
  needHR(roles)
  need(h.stage === 'EOD date set' && h.entryOnDuty, 'Set the entry on duty date first.')
  need(h.entryOnDuty! <= today(), 'The entry on duty date has not arrived yet.')
  need(validEmail(email), 'Enter the candidate’s sign-in email so they can see their position.')
  await applyIncumbent(p, pos, { name: h.candidate, email }, actor, { allowMissingId: true })
  await log(p, h.areaId, 'Incumbent change', `${h.actionId}: ${h.candidate} entered on duty`, actor.name)
}

export const PRIORITY_RANK: Record<Priority, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 }
/** Approved rating wins; until someone approves one, the requestor's rating is used. */
export const effectivePriority = (h: Pick<HiringAction, 'requestedPriority' | 'approvedPriority'>): Priority | null => h.approvedPriority ?? h.requestedPriority

export async function setApprovedPriority(p: DataProvider, h: HiringAction, grade: number, v: Priority, actor: Actor, roles: { role: RoleName }[]) {
  need(approvesGrade(roles, grade), `Only the ${approverRoleFor(grade)} can approve the priority of a grade ${grade} position.`)
  const updated = await p.updateHiringAction(h.id, { approvedPriority: v, priorityBy: actor.name })
  await log(p, h.areaId, 'Stage change', `${h.actionId}: priority set to ${v}`, actor.name)
  return updated
}

export const setFunding = (p: DataProvider, pos: Position, v: Position['fundingStatus']) => p.updatePosition(pos.id, { fundingStatus: v })

// ---------- details ----------
export async function recordDetail(p: DataProvider, homeId: string, toId: string, areaId: string, actor: Actor) {
  need(homeId && toId && homeId !== toId, 'Choose two different positions.')
  const d = await p.createDetail({ homePositionId: homeId, detailedToId: toId, areaId, by: actor.name })
  await log(p, areaId, 'Detail', `Detail recorded between ${homeId} and ${toId}`, actor.name)
  return d
}

// ---------- roles ----------
export async function assignRole(p: DataProvider, d: { person: string; email: string; role: RoleName; areaId: string | null; allAreas: boolean }, actor: Actor, actorRoles: RoleAssignment[]) {
  // A data administrator for one area assigns roles in that area. Only a data administrator for all areas assigns roles in other areas or for all areas.
  need(d.allAreas ? actorRoles.some((r) => r.role === 'Data administrator' && r.allAreas) : actorRoles.some((r) => r.role === 'Data administrator' && roleAppliesIn(r, d.areaId ?? '')), d.allAreas ? 'Only a data administrator for all areas can assign a role for all areas.' : 'You can only assign roles in an area where you are a data administrator.')
  need(d.person.trim(), 'Enter the person’s name.')
  need(validEmail(d.email), 'Enter a valid sign-in email.')
  if (!d.allAreas) need(d.areaId, 'Choose an area or all areas.')
  const rows = await p.listRoleRows(null)
  need(!rows.some((r) => r.status === 'Active' && r.email.toLowerCase() === d.email.trim().toLowerCase() && r.role === d.role && (r.allAreas === d.allAreas) && r.areaId === (d.allAreas ? null : d.areaId)), 'That person already has this role.')
  const row = await p.createRoleRow({ person: d.person.trim(), email: d.email.trim().toLowerCase(), role: d.role, status: 'Active', areaId: d.allAreas ? null : d.areaId, allAreas: d.allAreas, startDate: today() })
  await log(p, d.areaId ?? '', 'Role assigned', `${d.role} assigned to ${d.person.trim()}`, actor.name)
  return row
}
export const endRole = (p: DataProvider, r: RoleRow) => p.updateRoleRow(r.id, { status: 'Ended' })

// ---------- labor ----------
export const DEFAULT_LABOR = { premium: 32, payStep: 5, tempPercent: 50, defaultPrep: 100 }
export type LaborAssumptions = Pick<LaborSetting, 'premium' | 'payStep' | 'tempPercent' | 'defaultPrep'>

export interface PositionCost {
  found: boolean; salary: number; premiumPct: number; total: number
  prepPct: number; fuelsPct: number; prepCost: number; fuelsCost: number
  funded: boolean   // false for a vacancy without approved funding. It never counts toward the budget.
}

/**
 * Same rules as the Excel workbook. Salary is the pay table rate at the pay step for the position's full performance grade
 * (latest rate year not after this year). Seasonal positions cost the temp percent of a year. Premium defaults to the area
 * premium unless the position overrides it. The Preparedness share is clamped to 0-100 and Fuels is always the remainder,
 * so the two can never exceed 100%.
 */
export function costPosition(pos: Position, rates: PayRate[], a: LaborAssumptions, year = new Date().getFullYear()): PositionCost {
  const rate = rates.filter((r) => r.plan === pos.payPlan && r.grade === pos.grade && r.step === a.payStep && r.year <= year).sort((x, y) => y.year - x.year)[0]
  const premiumPct = Number.isFinite(pos.premiumOverride as number) && pos.premiumOverride !== null ? Math.max(0, pos.premiumOverride as number) : a.premium
  const rawPrep = pos.prepPercent === null || pos.prepPercent === undefined || !Number.isFinite(pos.prepPercent) ? a.defaultPrep : pos.prepPercent
  const prepPct = Math.min(100, Math.max(0, rawPrep))
  const funded = pos.status === 'Filled' || pos.fundingStatus === 'Approved'
  if (!rate) return { found: false, salary: 0, premiumPct, total: 0, prepPct, fuelsPct: 100 - prepPct, prepCost: 0, fuelsCost: 0, funded }
  const salary = Math.round(rate.rate * (pos.employmentType === 'Seasonal' ? a.tempPercent / 100 : 1))
  const total = Math.round(salary * (1 + premiumPct / 100))
  const prepCost = Math.round(total * prepPct / 100)
  return { found: true, salary, premiumPct, total, prepPct, fuelsPct: 100 - prepPct, prepCost, fuelsCost: total - prepCost, funded }
}

export function setSplit(p: DataProvider, pos: Position, patch: { prepPercent?: number | null; premiumOverride?: number | null }) {
  if (patch.prepPercent !== undefined && patch.prepPercent !== null) need(patch.prepPercent >= 0 && patch.prepPercent <= 100, 'Preparedness % must be from 0 to 100.')
  if (patch.premiumOverride !== undefined && patch.premiumOverride !== null) need(patch.premiumOverride >= 0 && patch.premiumOverride <= 100, 'Premium % must be from 0 to 100.')
  return p.updatePosition(pos.id, patch)
}

export function validateAssumptions(a: LaborAssumptions) {
  need(a.premium >= 0 && a.premium <= 100, 'Premium must be from 0 to 100%.')
  need(a.defaultPrep >= 0 && a.defaultPrep <= 100, 'Default Preparedness % must be from 0 to 100.')
  need(a.tempPercent > 0 && a.tempPercent <= 100, 'Temp percent must be from 1 to 100.')
  need(Number.isInteger(a.payStep) && a.payStep >= 1 && a.payStep <= 10, 'Pay step must be a whole number from 1 to 10.')
}

// ---- geographic areas. Only a data administrator for all areas manages these.
const needAreaAdmin = (roles: { role: RoleName; allAreas: boolean }[]) => need(roles.some((r) => r.role === 'Data administrator' && r.allAreas), 'Only a data administrator for all areas can manage geographic areas.')
const cleanCode = (c: string) => c.trim().toUpperCase()

export async function addArea(p: DataProvider, d: { name: string; code: string }, roles: RoleAssignment[]) {
  needAreaAdmin(roles)
  need(d.name.trim(), 'Enter the area name.')
  need(/^[A-Za-z]{2,4}$/.test(d.code.trim()), 'Enter the area code, 2 to 4 letters, for example NR.')
  const areas = await p.listAreas()
  need(!areas.some((a) => a.name.trim().toLowerCase() === d.name.trim().toLowerCase()), 'An area with that name already exists.')
  need(!areas.some((a) => a.code.trim().toUpperCase() === cleanCode(d.code)), 'An area with that code already exists.')
  return p.createArea({ name: d.name.trim(), code: cleanCode(d.code) })
}

export async function updateArea(p: DataProvider, a: Area, patch: { name?: string; code?: string; enabled?: boolean }, roles: RoleAssignment[]) {
  needAreaAdmin(roles)
  const body: Partial<Area> = {}
  if (patch.name !== undefined) { need(patch.name.trim(), 'Enter the area name.'); body.name = patch.name.trim() }
  if (patch.code !== undefined) { need(/^[A-Za-z]{2,4}$/.test(patch.code.trim()), 'Enter the area code, 2 to 4 letters, for example NR.'); body.code = cleanCode(patch.code) }
  if (patch.enabled !== undefined) {
    if (!patch.enabled) need((await p.listAreas()).filter((x) => x.enabled !== false && x.id !== a.id).length > 0, 'At least one area must stay available.')
    body.enabled = patch.enabled
  }
  return p.updateArea(a.id, body)
}

// Units belong to one area. A data administrator for that area (or for all areas) manages them.
const needUnitAdmin = (roles: RoleAssignment[], areaId: string) => need(roles.some((r) => r.role === 'Data administrator' && roleAppliesIn(r, areaId)), 'Only a data administrator for this area can manage its units.')
const validUnit = async (p: DataProvider, areaId: string, name: string, code: string, selfId?: string) => {
  need(name.trim(), 'Enter the unit name.')
  need(/^[A-Za-z0-9]{2,6}$/.test(code.trim()), 'Enter the unit code, 2 to 6 letters or digits, for example YR.')
  const units = (await p.listUnits(areaId)).filter((u) => u.id !== selfId)
  need(!units.some((u) => u.name.trim().toLowerCase() === name.trim().toLowerCase()), 'That area already has a unit with that name.')
  need(!units.some((u) => (u.code ?? '').toUpperCase() === code.trim().toUpperCase()), 'That area already has a unit with that code.')
}
export async function addUnit(p: DataProvider, d: { name: string; code: string; areaId: string }, roles: RoleAssignment[]) {
  needUnitAdmin(roles, d.areaId)
  await validUnit(p, d.areaId, d.name, d.code)
  return p.createUnit({ name: d.name.trim(), code: d.code.trim().toUpperCase(), areaId: d.areaId })
}
/** Rename a unit or change its code. Position numbers already issued keep the old code. */
export async function editUnit(p: DataProvider, u: Unit, d: { name: string; code: string }, roles: RoleAssignment[]) {
  needUnitAdmin(roles, u.areaId)
  await validUnit(p, u.areaId, d.name, d.code, u.id)
  return p.updateUnit(u.id, { name: d.name.trim(), code: d.code.trim().toUpperCase() })
}
