import type { Position } from './types'

/** The title shown for a position: its custom title when it has one, otherwise the OPM position title. */
export const displayTitle = (p: Pick<Position, 'title' | 'customTitle'>) => p.customTitle?.trim() || p.title
export const hasCustomTitle = (p: Pick<Position, 'title' | 'customTitle'>) => !!p.customTitle?.trim() && p.customTitle.trim() !== p.title
