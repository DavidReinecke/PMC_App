import type { Position } from '@/data/types'

export const NW = 220, NH = 92, GX = 14
const RG = 20, TOPGAP = 56
/** Width of the lane between grid columns. The connector lines run in these lanes, so they never cross a position box. */
const GG = 30
/** Vertical distance between tiers. Every position at the same reporting depth sits on the same tier. */
export const TIER = NH + TOPGAP

export interface Pt { x: number; y: number }
export type Link =
  /** A supervisor's direct reports in one row. A grid child contributes its lane x positions in `xs`. */
  | { kind: 'row'; pc: number; pb: number; bus: number; kids: { id: string; xs: number[]; y?: number; members?: string[] }[] }
  /** Leaf reports stacked in rows inside one tier. Lanes between the columns carry the lines, and a short stub reaches each box from the side. */
  | { kind: 'grid'; top: number; lanes: number[]; bottom: number; stubs: { id: string; lane: number; y: number; ex: number }[] }

/** Each reporting depth is one tier. A tier is as tall as the most rows any of its blocks needs. */
export interface Layout { pos: Record<string, Pt>; links: Link[]; w: number; h: number; tiers: { top: number; h: number }[] }

/** A supervisor with more than this many leaf reports gets them in a compact grid inside the same tier. */
export const GRID_MIN = 5
export const GRID_COLS = 3

interface Block { id: string; w: number; depth: number; kind: 'leaf' | 'row' | 'grid'
  leaves?: Block[]; gc?: number; bl?: Block[]; tw?: number }

export function buildTree(positions: Position[]) {
  const byId = new Map(positions.map((p) => [p.id, p]))
  const kids = new Map<string, string[]>()
  positions.forEach((p) => kids.set(p.id, []))
  positions.forEach((p) => { if (p.supervisorId && byId.has(p.supervisorId)) kids.get(p.supervisorId)!.push(p.id) })
  kids.forEach((list) => list.sort((a, b) => byId.get(a)!.positionId.localeCompare(byId.get(b)!.positionId)))
  const roots = positions.filter((p) => !p.supervisorId || !byId.has(p.supervisorId)).map((p) => p.id)
  return { byId, kids, roots }
}

export function computeLayout(rootId: string, kids: Map<string, string[]>, open: Set<string>): Layout {
  const pos: Record<string, Pt> = {}
  const links: Link[] = []
  const lanesOf: Record<string, number[]> = {}
  const need: number[] = []   // height each tier needs
  const visible = (id: string) => (open.has(id) ? kids.get(id) ?? [] : [])
  const want = (depth: number, h: number) => { need[depth] = Math.max(need[depth] ?? 0, h) }

  function build(id: string, depth: number): Block {
    want(depth, NH)
    const ks = visible(id)
    if (!ks.length) return { id, w: NW, depth, kind: 'leaf' }
    let bl = ks.map((k) => build(k, depth + 1))
    const leaves = bl.filter((b) => b.kind === 'leaf')
    if (leaves.length > GRID_MIN) {
      const gc = Math.min(GRID_COLS, Math.ceil(leaves.length / 2))
      const gr = Math.ceil(leaves.length / gc)
      want(depth + 1, gr * NH + (gr - 1) * RG)
      const grid: Block = { id: `grid:${id}`, kind: 'grid', depth: depth + 1, w: gc * NW + (gc - 1) * GG, leaves, gc }
      bl = [...bl.filter((b) => b.kind !== 'leaf'), grid]
    }
    const tw = bl.reduce((a, b) => a + b.w, 0) + (bl.length - 1) * GX
    return { id, kind: 'row', depth, w: Math.max(NW, tw), bl, tw }
  }

  const root = build(rootId, 0)
  const tiers: { top: number; h: number }[] = []
  let y = 0
  need.forEach((h, d) => { tiers[d] = { top: y, h }; y += h + TOPGAP })
  const topOf = (d: number) => tiers[d].top

  function place(b: Block, x0: number) {
    const spine = x0 + b.w / 2
    const y0 = topOf(b.depth)
    if (b.kind === 'leaf') { pos[b.id] = { x: spine - NW / 2, y: y0 }; return }
    if (b.kind === 'grid') {
      const gc = b.gc!, gr = Math.ceil(b.leaves!.length / gc)
      // lanes sit between columns. Columns 0 and 1 use the first lane, column 2 the second, and so on
      const lanes = Array.from({ length: gc - 1 }, (_, i) => x0 + (i + 1) * NW + i * GG + GG / 2)
      const stubs: { id: string; lane: number; y: number; ex: number }[] = []
      b.leaves!.forEach((k, i) => {
        const r = Math.floor(i / gc), c = i % gc
        const x = x0 + c * (NW + GG), yy = y0 + r * (NH + RG)
        pos[k.id] = { x, y: yy }
        const lane = c === 0 ? 0 : c - 1 === 0 ? 0 : c - 1
        stubs.push({ id: k.id, lane: lanes[Math.min(lane, lanes.length - 1)], y: yy + NH / 2, ex: c === 0 ? x + NW : x })
      })
      lanesOf[b.id] = lanes
      links.push({ kind: 'grid', top: y0 - TOPGAP / 2, lanes, bottom: y0 + (gr - 1) * (NH + RG) + NH / 2, stubs })
      return
    }
    pos[b.id] = { x: spine - NW / 2, y: y0 }
    let rx = x0 + (b.w - b.tw!) / 2
    b.bl!.forEach((k) => { place(k, rx); rx += k.w + GX })
    const bus = topOf(b.depth + 1) - TOPGAP / 2
    links.push({ kind: 'row', pc: spine, pb: y0 + NH, bus, kids: b.bl!.map((k) => k.kind === 'grid' ? { id: k.id, xs: lanesOf[k.id], y: bus, members: k.leaves!.map((l) => l.id) } : { id: k.id, xs: [pos[k.id].x + NW / 2] }) })
  }
  place(root, 0)
  const last = tiers[tiers.length - 1]
  return { pos, links, w: root.w, h: last.top + last.h, tiers }
}

/** SVG path data for every connector. Highlighted paths trace the line from the top to one selected position. */
export function linkPaths(layout: Layout, onPath: Set<string>): { d: string; on: boolean }[] {
  const out: { d: string; on: boolean }[] = []
  const hi: { d: string; on: boolean }[] = []
  const gridOf = new Map<string, Extract<Link, { kind: 'grid' }>>()
  layout.links.forEach((L) => { if (L.kind === 'grid') L.stubs.forEach((s) => gridOf.set(s.id, L)) })
  for (const L of layout.links) {
    if (L.kind === 'row') {
      const xs = [...L.kids.flatMap((k) => k.xs), L.pc]
      out.push({ d: `M${L.pc} ${L.pb}V${L.bus}`, on: false }, { d: `M${Math.min(...xs)} ${L.bus}H${Math.max(...xs)}`, on: false })
      for (const k of L.kids) {
        if (k.members) continue   // a grid draws its own drops from the bus
        out.push({ d: `M${k.xs[0]} ${L.bus}V${layout.pos[k.id].y}`, on: false })
        if (onPath.has(k.id)) hi.push({ d: `M${L.pc} ${L.pb}V${L.bus}H${k.xs[0]}V${layout.pos[k.id].y}`, on: true })
      }
      for (const k of L.kids) if (k.members) for (const m of k.members) if (onPath.has(m)) {
        const g = gridOf.get(m)!, st = g.stubs.find((s) => s.id === m)!, q = layout.pos[m]
        hi.push({ d: `M${L.pc} ${L.pb}V${L.bus}H${st.lane}V${st.y}H${st.ex}`, on: true }); void q
      }
    } else {
      for (const lane of L.lanes) out.push({ d: `M${lane} ${L.top}V${L.bottom}`, on: false })
      for (const s of L.stubs) out.push({ d: `M${s.lane} ${s.y}H${s.ex}`, on: false })
    }
  }
  return [...out, ...hi]
}
