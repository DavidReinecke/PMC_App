// Extra sample rows so every screen has something to show. All names and numbers are made up.
import type { Detail, HiringAction, HiringEvent, IncumbentUpdate, LaborSetting, PayRate, PositionRequest, RoleRow, SelectionStep } from './types'

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
const A = 'area-nr'

export const HIRING: HiringAction[] = [
  { id: 'HA-0001', actionId: 'HA-0001', positionId: 'P-0007', areaId: A, stage: 'Cleared to advertise', candidate: '', proposedGrade: '', entryOnDuty: null, requestedPriority: 'High', approvedPriority: 'High', priorityBy: 'Riley Quinn' },
  { id: 'HA-0002', actionId: 'HA-0002', positionId: 'P-0010', areaId: A, stage: 'Announced', candidate: '', proposedGrade: '', entryOnDuty: null, requestedPriority: 'Medium', approvedPriority: 'High', priorityBy: 'Riley Quinn' },
  { id: 'HA-0003', actionId: 'HA-0003', positionId: 'P-0008', areaId: A, stage: 'Interviews', candidate: 'Morgan Reed', proposedGrade: 'GS-13 Step 4', dutyLocation: 'Billings, MT', incentives: 'Recruitment incentive, 15% of base pay', notes: 'Riley HR (2026-11-20): Certificate issued Nov 12. Interviews close Nov 25.', entryOnDuty: null, requestedPriority: 'Critical', approvedPriority: 'Critical', priorityBy: 'Riley Quinn' },
  { id: 'HA-0004', actionId: 'HA-0004', positionId: 'P-0009', areaId: A, stage: 'Selection approval', candidate: 'Jamie Foster', proposedGrade: 'GS-13 Step 2', dutyLocation: 'Billings, MT', incentives: 'Relocation incentive, 10% of base pay, 12 month service agreement', entryOnDuty: null, requestedPriority: 'Medium', approvedPriority: 'Medium', priorityBy: 'Riley Quinn' },
  { id: 'HA-0006', actionId: 'HA-0006', positionId: 'P-0011', areaId: A, stage: 'Selection approved', candidate: 'Jordan Ellis', proposedGrade: 'GS-13 Step 3', dutyLocation: 'Hamilton, MT', incentives: 'None', entryOnDuty: null, requestedPriority: 'High', approvedPriority: 'High', priorityBy: 'Riley Quinn' },
  { id: 'HA-0005', actionId: 'HA-0005', positionId: 'P-0015', areaId: A, stage: 'EOD date set', candidate: 'Avery Lindqvist', proposedGrade: 'GS-13 Step 1', entryOnDuty: day(21), requestedPriority: 'Low', approvedPriority: null, priorityBy: '' },
]

export const STEPS: SelectionStep[] = [
  { id: 'S-0a', name: 'HA-0003 · Step 1', actionId: 'HA-0003', areaId: A, sequence: 1, group: 'Supervisor', decision: 'Approved', decidedBy: 'Sam Delgado', decidedOn: day(-6), comment: '', round: 1, supervisorEmail: 'sam.delgado@example.gov', positionText: 'Coordinator - Fire Operations' },
  { id: 'S-0b', name: 'HA-0003 · Step 2', actionId: 'HA-0003', areaId: A, sequence: 2, group: 'Budget', decision: 'Approved', decidedBy: 'Wen Li', decidedOn: day(-5), comment: '', round: 1, supervisorEmail: 'sam.delgado@example.gov', positionText: 'Coordinator - Fire Operations' },
  { id: 'S-0c', name: 'HA-0003 · Step 3', actionId: 'HA-0003', areaId: A, sequence: 3, group: 'GW11+ approver', decision: 'Returned', decidedBy: 'Dana Whitfield', decidedOn: day(-4), comment: 'The recruitment incentive is more than we can approve for this grade. Lower it or choose someone else.', round: 1, supervisorEmail: 'sam.delgado@example.gov', positionText: 'Coordinator - Fire Operations' },
  { id: 'S-1', name: 'HA-0004 · Step 1', actionId: 'HA-0004', areaId: A, sequence: 1, group: 'Supervisor', decision: 'Approved', decidedBy: 'Sam Delgado', decidedOn: day(-3), comment: 'Strong fit.', round: 1, supervisorEmail: 'sam.delgado@example.gov', positionText: 'GA Center Manager' },
  { id: 'S-2', name: 'HA-0004 · Step 2', actionId: 'HA-0004', areaId: A, sequence: 2, group: 'Budget', decision: 'Pending', decidedBy: '', decidedOn: null, comment: '', round: 1, supervisorEmail: 'sam.delgado@example.gov', positionText: 'GA Center Manager' },
  { id: 'S-3', name: 'HA-0004 · Step 3', actionId: 'HA-0004', areaId: A, sequence: 3, group: 'GW11+ approver', decision: 'Waiting', decidedBy: '', decidedOn: null, comment: '', round: 1, supervisorEmail: 'sam.delgado@example.gov', positionText: 'GA Center Manager' },
]

export const REQUESTS: PositionRequest[] = [
  { id: 'R-1', requestId: 'REQ-0001', type: 'Advertise vacancy', positionId: 'P-0012', unitId: null, areaId: A, proposedTitle: '', payPlan: 'GS', grade: 13, employmentType: 'Full time', priority: 'Critical', justification: 'Unit has no chief for the coming season.', fundingSource: 'Base 2610', requestedBy: 'Sam Delgado', requestedByEmail: 'sam.delgado@example.gov', requestDate: day(-5), status: 'Submitted', decidedBy: '', decidedOn: null, pmcComment: '' },
  { id: 'R-2', requestId: 'REQ-0002', type: 'Add position', positionId: null, reportsToId: 'P-0015', unitId: 'unit-yellowstone-unit', areaId: A, proposedTitle: 'Fuels Technician', payPlan: 'GS', grade: 5, employmentType: 'Seasonal', priority: 'Medium', justification: 'New prescribed fire module.', fundingSource: 'Fuels program', requestedBy: 'Hannah Okafor', requestedByEmail: 'hannah.okafor@example.gov', requestDate: day(-2), status: 'Submitted', decidedBy: '', decidedOn: null, pmcComment: '' },
  { id: 'R-3', requestId: 'REQ-0003', type: 'Advertise vacancy', positionId: 'P-0018', unitId: null, areaId: A, proposedTitle: '', payPlan: 'GS', grade: 11, employmentType: 'Full time', priority: 'Low', justification: 'Backlog of contract actions.', fundingSource: 'Base 2610', requestedBy: 'Priya Nandakumar', requestedByEmail: 'priya.nandakumar@example.gov', requestDate: day(-14), status: 'Returned', decidedBy: 'Riley Quinn', decidedOn: day(-10), pmcComment: 'Funding is still pending. Resubmit once approved.' },
  { id: 'R-4', requestId: 'REQ-0004', type: 'Advertise vacancy', positionId: 'P-0007', unitId: null, areaId: A, proposedTitle: '', payPlan: 'GS', grade: 11, employmentType: 'Full time', priority: 'High', justification: 'Approved earlier this season.', fundingSource: 'Preparedness 100% / Fuels 0%', requestedBy: 'Colby Reyes', requestedByEmail: 'colby.reyes@example.gov', requestDate: day(-60), status: 'Cleared', decidedBy: 'Riley Quinn', decidedOn: day(-57), pmcComment: '' },
  { id: 'R-5', requestId: 'REQ-0005', type: 'Advertise vacancy', positionId: 'P-0010', unitId: null, areaId: A, proposedTitle: '', payPlan: 'GS', grade: 13, employmentType: 'Full time', priority: 'High', justification: 'Approved earlier this season.', fundingSource: 'Preparedness 100% / Fuels 0%', requestedBy: 'Colby Reyes', requestedByEmail: 'colby.reyes@example.gov', requestDate: day(-55), status: 'Cleared', decidedBy: 'Riley Quinn', decidedOn: day(-52), pmcComment: '' },
  { id: 'R-6', requestId: 'REQ-0006', type: 'Advertise vacancy', positionId: 'P-0008', unitId: null, areaId: A, proposedTitle: '', payPlan: 'GS', grade: 13, employmentType: 'Full time', priority: 'High', justification: 'Approved earlier this season.', fundingSource: 'Preparedness 100% / Fuels 0%', requestedBy: 'Sam Delgado', requestedByEmail: 'sam.delgado@example.gov', requestDate: day(-50), status: 'Cleared', decidedBy: 'Riley Quinn', decidedOn: day(-47), pmcComment: '', backupName: 'Colby Reyes', backupEmail: 'colby.reyes@example.gov' },
  { id: 'R-7', requestId: 'REQ-0007', type: 'Advertise vacancy', positionId: 'P-0009', unitId: null, areaId: A, proposedTitle: '', payPlan: 'GS', grade: 13, employmentType: 'Full time', priority: 'High', justification: 'Approved earlier this season.', fundingSource: 'Preparedness 100% / Fuels 0%', requestedBy: 'Sam Delgado', requestedByEmail: 'sam.delgado@example.gov', requestDate: day(-45), status: 'Cleared', decidedBy: 'Riley Quinn', decidedOn: day(-42), pmcComment: '' },
  { id: 'R-8', requestId: 'REQ-0008', type: 'Advertise vacancy', positionId: 'P-0015', unitId: null, areaId: A, proposedTitle: '', payPlan: 'GS', grade: 13, employmentType: 'Full time', priority: 'High', justification: 'Approved earlier this season.', fundingSource: 'Preparedness 100% / Fuels 0%', requestedBy: 'Hannah Okafor', requestedByEmail: 'hannah.okafor@example.gov', requestDate: day(-40), status: 'Cleared', decidedBy: 'Riley Quinn', decidedOn: day(-37), pmcComment: '' },
]

export const UPDATES: IncumbentUpdate[] = [
  { id: 'U-1', updateId: 'INC-0001', positionId: 'P-0006', areaId: A, type: 'Fill', newIncumbent: 'Chris Lowell', newIncumbentEmail: 'chris.lowell@example.gov', effectiveDate: day(7), reason: 'Selected through the internal announcement.', requestedBy: 'Marcus Hale', requestedByEmail: 'marcus.hale@example.gov', createdOn: day(-1), status: 'Pending', decidedBy: '', decidedOn: null, comment: '' },
]

export const ROLE_ROWS: RoleRow[] = [
  { id: 'RR-1', person: 'Pat Sample', email: 'pat.sample@example.gov', role: 'Data administrator', status: 'Active', areaId: null, allAreas: true, startDate: '2026-01-05' },
  { id: 'RR-2', person: 'Dana Whitfield', email: 'dana.whitfield@example.gov', role: 'GW11+ approver', status: 'Active', areaId: A, allAreas: false, startDate: '2026-01-05' },
  { id: 'RR-3', person: 'Marcus Hale', email: 'marcus.hale@example.gov', role: 'GW11+ approver', status: 'Active', areaId: A, allAreas: false, startDate: '2026-01-05' },
  { id: 'RR-4', person: 'Priya Nandakumar', email: 'priya.nandakumar@example.gov', role: 'GS/GW 10- approver', status: 'Active', areaId: A, allAreas: false, startDate: '2026-01-05' },
  { id: 'RR-5', person: 'Wen Li', email: 'wen.li@example.gov', role: 'Budget', status: 'Active', areaId: A, allAreas: false, startDate: '2026-02-01' },
  { id: 'RR-6', person: 'Riley Quinn', email: 'riley.quinn@example.gov', role: 'PMC member', status: 'Active', areaId: A, allAreas: false, startDate: '2026-02-01' },
  { id: 'RR-8', person: 'Casey Whitmore', email: 'casey.whitmore@example.gov', role: 'HR', status: 'Active', areaId: A, allAreas: false, startDate: '2026-03-01' },
  { id: 'RR-7', person: 'Jordan Pike', email: 'jordan.pike@example.gov', role: 'PMC member', status: 'Ended', areaId: A, allAreas: false, startDate: '2025-03-01' },
]

export const EVENTS: HiringEvent[] = []
export const DETAILS: Detail[] = []
export const LABOR: LaborSetting[] = [{ id: 'L-1', areaId: A, premium: 32, payStep: 5, tempPercent: 50, defaultPrep: 100 }]

// A few sample splits so the Preparedness / Fuels columns have something to show.
export const SAMPLE_SPLITS: Record<string, { prepPercent?: number; premiumOverride?: number }> = {
  'P-0019': { prepPercent: 60 }, 'P-0020': { prepPercent: 100 }, 'P-0021': { prepPercent: 40 }, 'P-0022': { prepPercent: 0 }, 'P-0026': { prepPercent: 50, premiumOverride: 28 },
}

// Placeholder pay table. Real rates come from the Pay Rates table in Dataverse.
export const PAY_RATES: PayRate[] = [
  ...Array.from({ length: 11 }, (_, i): PayRate => {
    const grade = i + 5
    return { plan: 'GS', grade, step: 5, rate: Math.round(36000 * Math.pow(1.13, i) / 10) * 10, year: 2026, wageArea: 'Rest of U.S.' }
  }),
  ...[3, 4, 5, 6, 7, 8, 9, 10].map((g): PayRate => ({ plan: 'WG', grade: g, step: 5, rate: 41000 + g * 1500, year: 2026, wageArea: 'Placeholder' })),
  ...[3, 4, 5, 6, 7, 8, 9].map((g): PayRate => ({ plan: 'GW', grade: g, step: 5, rate: 42000 + g * 1700, year: 2026, wageArea: 'Placeholder' })),
]
