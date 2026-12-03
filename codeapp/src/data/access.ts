import type { Position, RoleAssignment, RoleName } from './types'

// Same rules as the canvas app's OnStart formulas.
export interface Access {
  isDAAll: boolean; isDA: boolean; isChief: boolean; isBudget: boolean; isPMC: boolean; isHR: boolean; canStage: boolean
  canEditInc: boolean; canDetail: boolean
  canFund: boolean; canPMC: boolean; canRequest: boolean; canEditReports: boolean
}

/** Grades 11 and above go to the GW11+ approver. Grade 10 and below go to the GS/GW 10- approver. */
export const APPROVER_SPLIT = 11
export const approverRoleFor = (grade: number): RoleName => (grade >= APPROVER_SPLIT ? 'GW11+ approver' : 'GS/GW 10- approver')
/** True when one of the roles may approve a selection or vacancy announcement at this grade. Data administrators may approve any. */
export const approvesGrade = (roles: { role: RoleName }[], grade: number) => roles.some((r) => r.role === 'Data administrator' || r.role === approverRoleFor(grade))

export function computeAccess(roles: RoleAssignment[]): Access {
  const has = (f: (r: RoleAssignment) => boolean) => roles.some(f)
  const isDAAll = has((r) => r.role === 'Data administrator' && r.allAreas)
  const isDA = has((r) => r.role === 'Data administrator')
  const isChief = has((r) => r.role === 'GW11+ approver' || r.role === 'GS/GW 10- approver')   // holds either approver role
  const isBudget = has((r) => r.role === 'Budget')
  const isPMC = has((r) => r.role === 'PMC member')
  const isHR = has((r) => r.role === 'HR')
  const canPMC = isPMC || isDA || isChief
  return {
    isDAAll, isDA, isChief, isBudget, isPMC, isHR,
    canStage: isHR || isDA,   // only HR (and data administrators) move a hiring action between stages, add notes and set the entry on duty date
    canEditInc: isDA || isChief,
    canDetail: isDA || isChief,
    canFund: isBudget || isDA,
    canPMC,
    // Requestor actions (raise a request, edit it, move its hiring action) belong to the Requestor role. Acting in another role
    // shows only that role's actions. Data administrators keep them.
    canRequest: roles.length === 0 || isDA,
    canEditReports: isDA,   // only data administrators change who reports to whom
  }
}

/** Position ids at or below any of the given positions in the reporting line. */
export function descendantIds(rootIds: Set<string>, all: Position[]): Set<string> {
  const out = new Set(rootIds)
  let grew = true
  while (grew) {
    grew = false
    for (const p of all) if (p.supervisorId && out.has(p.supervisorId) && !out.has(p.id)) { out.add(p.id); grew = true }
  }
  return out
}

/** True when the role assignment applies in that geographic area. */
export const roleAppliesIn = (r: RoleAssignment, areaId: string) => r.allAreas || r.areaId === areaId

/**
 * The geographic areas a person may look at. A role for one area shows only that area. A role for all areas shows every area.
 * Someone with no role (an ordinary requestor) may look at any area, because anyone can raise a request and there is no sensitive data.
 */
export function visibleAreaIds(roles: RoleAssignment[], allAreaIds: string[]): string[] {
  if (!roles.length || roles.some((r) => r.allAreas)) return allAreaIds
  const mine = new Set(roles.map((r) => r.areaId))
  return allAreaIds.filter((id) => mine.has(id))
}
