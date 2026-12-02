// Northern Rockies org codes from the FPPS Organizational Code Update (WFS_NR_Org_codes.xlsx).
// Each row: [org code, description, org code it reports to]. The roster's Org column holds these codes.
// To change the structure, edit this list and publish the app.
const ROWS: [string, string, string][] = [
  ['WFNR0000000', "Northern Rockies GA", 'WFHQ2100000'],
  ['WFNR1000000', "NR GA Chief's Office", 'WFHQ2100000'],
  ['WFNR100D100', "Northern Rockies Coordination Center", 'WFNR1000000'],
  ['WFNR2000000', "NR Operations", 'WFNR1000000'],
  ['WFNR2100000', "AC Ops-West", 'WFNR1000000'],
  ['WFNR9110000', "Bitterroot Range Unit", 'WFNR2100000'],
  ['WFNR9120000', "Triple Divide Unit", 'WFNR2100000'],
  ['WFNR912M100', "Triple Divide Suppression Module", 'WFNR9120000'],
  ['WFNR9130000', "Yellowstone River Unit", 'WFNR2100000'],
  ['WFNR913C100', "Billings Veteran Crew", 'WFNR9130000'],
  ['WFNR913H100', "Big Sky Helitack", 'WFNR9130000'],
  ['WFNR913H200', "Billings Helitack", 'WFNR9130000'],
  ['WFNR913H300', "Crow Helitack", 'WFNR9130000'],
  ['WFNR913H400', "Yellowstone Helitack", 'WFNR9130000'],
  ['WFNR913F100', "Yellowstone WFM", 'WFNR9130000'],
  ['WFNR913D100', "Billings Dispatch Center", 'WFNR9130000'],
  ['WFNR913T100', "Billings Airtanker Base", 'WFNR9130000'],
  ['WFNR2200000', "AC Ops-East", 'WFNR2000000'],
  ['WFNR9210000', "Missouri Breaks Unit", 'WFNR2200000'],
  ['WFNR921D100', "Lewistown Dispatch Center", 'WFNR9210000'],
  ['WFNR921F100', "Woodhawk WFM", 'WFNR9210000'],
  ['WFNR9220000', "Tongue River Unit", 'WFNR2200000'],
  ['WFNR922D100', "Miles City Dispatch Center", 'WFNR9220000'],
  ['WFNR922M100', "Miles Town Suppression Module", 'WFNR9220000'],
  ['WFNR9230000', "Northern Plains Unit", 'WFNR2200000'],
  ['WFNR3000000', "NR Programs", 'WFNR1000000'],
  ['WFNR3200000', "Northern Rockies Training Center", 'WFNR3000000'],
  ['WFNR4000000', "NR Aviation", 'WFNR1000000'],
  ['WFNR5000000', "NR Support Services", 'WFNR1000000'],
  ['WFNR500S100', "Billings Fire Cache", 'WFNR5000000'],
]

export interface OrgCode { code: string; name: string; parent: string | null; depth: number }

const byCode = new Map<string, OrgCode>()
ROWS.forEach(([code, name, parent]) => byCode.set(code, { code, name, parent: ROWS.some((r) => r[0] === parent) ? parent : null, depth: 0 }))
byCode.forEach((o) => { let d = 0, c = o.parent; while (c && d < 20) { d++; c = byCode.get(c)?.parent ?? null } o.depth = d })

export const ORG_CODES: OrgCode[] = ROWS.map(([c]) => byCode.get(c)!)
export const orgName = (code?: string | null) => (code ? byCode.get(code)?.name ?? '' : '')
export const orgLabel = (code: string) => (byCode.has(code) ? `${byCode.get(code)!.name} (${code})` : code)

/** True when code is the org itself or any org under it. */
export function isUnderOrg(code: string | undefined | null, ancestor: string): boolean {
  let c: string | null | undefined = code, n = 0
  while (c && n++ < 20) { if (c === ancestor) return true; c = byCode.get(c)?.parent }
  return false
}

/** Orgs for a dropdown: only those that have a position at or below them, in top-down order, with their depth. */
export function orgOptions(used: (string | undefined)[]): OrgCode[] {
  const codes = new Set(used.filter(Boolean) as string[])
  const has = (o: OrgCode) => [...codes].some((c) => isUnderOrg(c, o.code))
  const kids = (p: string | null) => ORG_CODES.filter((o) => o.parent === p)
  const out: OrgCode[] = []
  const walk = (o: OrgCode, depth: number) => { if (!has(o)) return; out.push({ ...o, depth }); kids(o.code).forEach((k) => walk(k, depth + 1)) }
  kids(null).forEach((o) => walk(o, 0))
  // codes on positions that are not in the list still get an entry
  codes.forEach((c) => { if (!byCode.has(c)) out.push({ code: c, name: 'Not in the org code list', parent: null, depth: 0 }) })
  return out
}
