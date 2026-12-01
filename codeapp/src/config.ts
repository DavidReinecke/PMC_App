// Geographic areas this app shows. Matched against each area's code or name, ignoring case.
//
// The app is limited to the Northern Rockies for now. Everything is still stored per geographic area,
// so adding another area later takes no data changes:
//   1. Add the area (row in the Geographic Area table) and its units and positions.
//   2. Add its code or name to this list, for example ['NR', 'Great Basin'].
//   3. Give the people who work there a Role Assignment for that area.
// With more than one area listed, chiefs and data administrators get an area picker in the header.
export const ENABLED_AREAS: string[] = ['Northern Rockies']

export const isEnabledArea = (a: { name: string; code: string }) =>
  ENABLED_AREAS.some((m) => {
    const x = m.trim().toLowerCase()
    return a.code.trim().toLowerCase() === x || a.name.trim().toLowerCase().includes(x)
  })

/** Org codes in the weekly roster start with WF plus the area code, for example WFNR for Northern Rockies. */
export const rosterPrefix = (areaCode: string) => `WF${areaCode.trim().toUpperCase()}`
