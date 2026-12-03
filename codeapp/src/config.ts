// Which geographic areas the app shows is managed in the app itself, on the Areas tab, by a data administrator for all areas.

/** Org codes in the weekly roster start with WF plus the area code, for example WFNR for Northern Rockies. */
export const rosterPrefix = (areaCode: string) => `WF${areaCode.trim().toUpperCase()}`
