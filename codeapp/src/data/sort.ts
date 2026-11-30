/** GA Staff always comes before every other unit. Everything else is alphabetical. */
export const FIRST_UNIT = 'GA Staff'
export const compareUnits = (a: string, b: string) =>
  a === FIRST_UNIT ? (b === FIRST_UNIT ? 0 : -1) : b === FIRST_UNIT ? 1 : a.localeCompare(b)
