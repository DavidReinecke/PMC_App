import type { Position, RoleAssignment, RoleName } from './types'

// Same rules as the canvas app's OnStart formulas.
export interface Access {
  isDAAll: boolean; isDA: boolean; isChief: boolean; isBudget: boolean; isPMC: boolean; isSup: boolean
  canSeeAll: boolean; canEditInc: boolean; canDetail: boolean; canEditHiring: boolean
  canFund: boolean; canPMC: boolean; canRequest: boolean; canEditReports: boolean
}

/** Grades 11 and above go to the GW11+ approver. Grade 10 and below go to the GS/GW 10- approver. */
export const APPROVER_SPLIT = 11
export const approverRoleFor = (grade: number): RoleName => (grade >= APPROVER_SPLIT ? 'GW11+ approver' : 'GS/GW 10- approver')
/** True when one of the roles may approve a selection or vacancy announcement at this grade. Data administrators may approve any. */
export const approvesGrade = (roles: { role: RoleName }[], grade: number) => roles.some((r) => r.role === 'Data administrator' || r.role === approverRoleFor(grade))

export function computeAccess(roles: RoleAssignment[], myPositions: Position[], allPositions: Position[]): Access {
  const has = (f: (r: RoleAssignment) => boolean) => roles.some(f)
  const isDAAll = has((r) => r.role === 'Data administrator' && r.allAreas)
  const isDA = has((r) => r.role === 'Data administrator')
  const isChief = has((r) => r.role === 'GW11+ approver' || r.role === 'GS/GW 10- approver')   // holds either approver role
  const isBudget = has((r) => r.role === 'Budget')
  const isPMC = has((r) => r.role === 'PMC member')
  const mine = new Set(myPositions.map((p) => p.id))
  const isSup = allPositions.some((p) => p.supervisorId !== null && mine.has(p.supervisorId))
  const canPMC = isPMC || isDA || isChief
  return {
    isDAAll, isDA, isChief, isBudget, isPMC, isSup,
    canSeeAll: isChief || isDAAll,
    canEditInc: isDA || isChief,
    canDetail: isSup || isDA || isChief,
    canEditHiring: isSup || isDA,
    canFund: isBudget || isDA,
    canPMC,
    canRequest: isSup || canPMC,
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
