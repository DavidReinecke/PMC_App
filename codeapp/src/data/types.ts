// Domain model. Mirrors the Dataverse tables in the Workforce Planner solution (prefix wfp_).
export type PayPlan = 'GS' | 'GW' | 'WG'
export type EmploymentType = 'Full time' | 'Career seasonal' | 'Seasonal'
export type PositionStatus = 'Filled' | 'Vacant'
export type FundingStatus = 'Approved' | 'Pending' | 'Not approved'

export interface Area { id: string; name: string; code: string; enabled?: boolean }
export interface Unit { id: string; name: string; areaId: string; code?: string; rosterOrgCodes?: string[] }   // Org codes from the weekly roster that belong to this unit. Needs a new Units column.

export interface Position {
  orgCode?: string           // roster Org code, for example WFNR9130000 (column wfp_orgcode)
  id: string                 // Dataverse row id
  positionId: string         // wfp_name, for example P-0001
  title: string
  areaId: string
  unitId: string
  unitName: string
  payPlan: PayPlan
  grade: number              // full performance grade
  series: string
  employmentType: EmploymentType
  status: PositionStatus
  incumbent: string
  incumbentEmail: string
  previousIncumbent: string
  supervisorId: string | null   // Position.id of the supervisor position. With no supervisor the position is a top position only when isTop is true, otherwise it is unassigned.
  removed?: boolean             // Removed from the organization by a data administrator. Hidden everywhere except the Removed positions list, where it can be restored. Needs a new column on Positions.
  customTitle?: string          // Shown instead of the OPM position title (title) when set. Belongs to the position. Needs a new column on Positions.
  isTop?: boolean               // Marked as a top position (reports to no one). Needs a new column on Positions.
  fundingStatus: FundingStatus
  vacantSince: string | null    // ISO date. Needs a new column on Positions.
  prepPercent?: number | null      // 0-100 share funded by Preparedness. null uses the area default. Needs a new column.
  premiumOverride?: number | null  // per-position premium %. null uses the area premium. Needs a new column.
  employeeId?: string              // Employee Common Id of the incumbent, from the weekly roster. Needs a new column.
  currentGrade?: string            // the incumbent's own pay plan and grade from the roster, for example GS-12. Needs a new column.
}

export type RoleName =
  | 'Budget' | 'GW11+ approver' | 'GS/GW 10- approver' | 'PMC member' | 'HR' | 'Data administrator' | 'Viewer'

export interface RoleAssignment { role: RoleName; areaId: string | null; allAreas: boolean }

export interface Person { name: string; email: string }

// ---- hiring ----
export const STAGES = ['Draft', 'PMC review', 'Cleared to advertise', 'Announced', 'Certificate issued', 'Interviews', 'Selection approval', 'Selection approved', 'EOD date set', 'Cancelled', 'Final offer letter sent', 'Offer accepted', 'Onboarding complete'] as const
export type Stage = (typeof STAGES)[number]

export const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'] as const
export type Priority = (typeof PRIORITIES)[number]

export interface HiringAction {
  id: string; actionId: string; positionId: string; areaId: string; stage: Stage
  candidate: string; proposedGrade: string; entryOnDuty: string | null   // ISO date
  requestedPriority: Priority | null   // rated by the requestor
  approvedPriority: Priority | null    // rated by PMC, a chief or a data administrator
  priorityBy: string
  notes?: string          // HR notes, one per line as "Name (date): text". Shown to the requestor. Cancellation reasons are added here too. Needs a new column on Hiring Actions.
  dutyLocation?: string   // where the selectee will work, given with the selection. Needs a new column on Hiring Actions.
  incentives?: string     // hiring incentives promised to the selectee, for approval. "None" when there are none. Needs a new column.
}

export type ApproverGroup = 'Supervisor' | 'Budget' | 'GW11+ approver' | 'GS/GW 10- approver'
export type Decision = 'Waiting' | 'Pending' | 'Approved' | 'Returned'
export interface SelectionStep {
  id: string; name: string; actionId: string; areaId: string; sequence: 1 | 2 | 3; group: ApproverGroup
  decision: Decision; decidedBy: string; decidedOn: string | null; comment: string; round: number
  supervisorEmail: string; positionText: string
}

export type EventType = 'Stage change' | 'Selection routed' | 'Approval' | 'Detail' | 'Incumbent change' | 'Role assigned'
export interface HiringEvent { id: string; summary: string; type: EventType; areaId: string; by: string; note: string; at: string }

export interface Detail { id: string; homePositionId: string; detailedToId: string; areaId: string; by: string }

// ---- requests ----
export type RequestType = 'Advertise vacancy' | 'Add position' | 'Fill with detailer' | 'Non-competitive reassignment'
/** Request types that put a named person into an existing vacant position without advertising it. */
export const PERSON_REQUEST_TYPES: RequestType[] = ['Fill with detailer', 'Non-competitive reassignment']
export type RequestStatus = 'Submitted' | 'Cleared' | 'Returned' | 'Withdrawn'
export interface PositionRequest {
  id: string; requestId: string; type: RequestType; positionId: string | null; unitId: string | null; areaId: string
  proposedTitle: string; payPlan: PayPlan; grade: number; employmentType: EmploymentType
  priority: Priority; justification: string; fundingSource: string; requestedBy: string; requestedByEmail: string; requestDate: string
  status: RequestStatus; decidedBy: string; decidedOn: string | null; pmcComment: string
  backupName?: string; backupEmail?: string   // covers for the requestor. Needs two new text columns in Dataverse.
  personName?: string; personEmail?: string   // Detailer or reassignee. Needs two new text columns in Dataverse.
  reportsToId?: string | null   // Add position requests: the Position.id the new position will report to. Needs a new text column in Dataverse.
}

export type UpdateType = 'Fill' | 'Change incumbent' | 'Vacate'
export type UpdateStatus = 'Pending' | 'Applied' | 'Rejected'
export interface IncumbentUpdate {
  id: string; updateId: string; positionId: string; areaId: string; type: UpdateType
  newIncumbent: string; newIncumbentEmail: string; effectiveDate: string | null; reason: string
  requestedBy: string; requestedByEmail: string; createdOn: string
  status: UpdateStatus; decidedBy: string; decidedOn: string | null; comment: string
}

// ---- roles and pay ----
export type AssignmentStatus = 'Active' | 'Ended'
export interface RoleRow { id: string; person: string; email: string; role: RoleName; status: AssignmentStatus; areaId: string | null; allAreas: boolean; startDate: string | null }
export interface PayRate { plan: PayPlan; grade: number; step: number; rate: number; year: number; wageArea: string }
export interface LaborSetting { id: string; areaId: string; premium: number; payStep: number; tempPercent: number; defaultPrep: number }
