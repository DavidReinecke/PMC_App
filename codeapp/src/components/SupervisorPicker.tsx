import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Position } from '@/data/types'
import { UNASSIGNED } from '@/data/reporting'
import { displayTitle } from '@/data/titles'

export const positionLabel = (p: Position) => `${p.positionId} · ${displayTitle(p)} — ${p.status === 'Filled' && p.incumbent ? p.incumbent : 'Vacant'}`
const LIMIT = 40

interface Props {
  positions: Position[]
  /** Positions that cannot be chosen (the position itself and everyone below it). */
  exclude: Set<string>
  onPick: (id: string | null) => void
  onCancel?: () => void
  autoFocus?: boolean
  placeholder?: string
  allowTop?: boolean
  /** Offer "Unassigned" (picked as UNASSIGNED). A position with no supervisor and not marked top stays off the org chart. */
  allowUnassigned?: boolean
}

/** Type a position number, title or person's name to find a supervisor, then click or press Enter. */
export default function SupervisorPicker({ positions, exclude, onPick, onCancel, autoFocus, placeholder = 'Search by position number, title or name…', allowTop = true, allowUnassigned = true }: Props) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(!!autoFocus)
  const [hi, setHi] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [rect, setRect] = useState<{ top: number; left: number; width: number; maxH: number } | null>(null)

  const { rows, total } = useMemo(() => {
    const tokens = q.toLowerCase().split(/\s+/).filter(Boolean)
    const scored: { p: Position; s: number }[] = []
    for (const p of positions) {
      if (exclude.has(p.id)) continue
      const hay = `${p.positionId} ${p.title} ${p.customTitle ?? ''} ${p.incumbent} ${p.unitName} ${p.status === 'Vacant' ? 'vacant' : ''}`.toLowerCase()
      if (!tokens.every((t) => hay.includes(t))) continue
      const id = p.positionId.toLowerCase(), who = p.incumbent.toLowerCase()
      const s = tokens.some((t) => id.startsWith(t)) ? 0 : tokens.some((t) => who.split(/\s+/).some((w) => w.startsWith(t))) ? 1 : 2
      scored.push({ p, s })
    }
    scored.sort((a, b) => a.s - b.s || a.p.positionId.localeCompare(b.p.positionId))
    return { rows: scored.slice(0, LIMIT).map((x) => x.p), total: scored.length }
  }, [positions, exclude, q])
  const leads = q.trim() ? [] : [
    ...(allowUnassigned ? [{ key: 'un', label: '— Unassigned (no one yet, left off the org chart) —', v: UNASSIGNED as string | null }] : []),
    ...(allowTop ? [{ key: 'top', label: '— Top position (reports to no one) —', v: null as string | null }] : []),
  ]
  const count = rows.length + leads.length
  useEffect(() => { setHi(0) }, [q])

  // The list floats above the table so a scrolling table cannot clip it
  const place = () => {
    const r = input.current?.getBoundingClientRect(); if (!r) return
    const below = window.innerHeight - r.bottom - 8, above = r.top - 8
    // Open upwards when there is little room below the box
    if (below < 200 && above > below) { const h = Math.min(300, above); setRect({ top: r.top - h - 2, left: r.left, width: Math.max(r.width, 340), maxH: h }) }
    else setRect({ top: r.bottom + 2, left: r.left, width: Math.max(r.width, 340), maxH: Math.max(120, Math.min(300, below)) })
  }
  useLayoutEffect(() => {
    if (!open) return
    place()
    window.addEventListener('scroll', place, true); window.addEventListener('resize', place)
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place) }
  }, [open])
  useEffect(() => { if (autoFocus) input.current?.focus() }, [autoFocus])

  function pick(i: number) {
    if (i < leads.length) onPick(leads[i].v); else { const p = rows[i - leads.length]; if (p) onPick(p.id) }
    setQ(''); setOpen(false)
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, count - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (open && count) pick(hi) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); onCancel?.() }
  }

  return (
    <div className="sp" ref={box} onClick={(e) => e.stopPropagation()}
      onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) { setOpen(false); onCancel?.() } }}>
      <input ref={input} type="text" role="combobox" aria-expanded={open} aria-autocomplete="list" aria-label="Search for a supervisor"
        placeholder={placeholder} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} onKeyDown={onKey} />
      {open && rect && (
        <ul className="sp-list" role="listbox" style={{ top: rect.top, left: rect.left, width: rect.width, maxHeight: rect.maxH }}>
          {leads.map((l, i) => <li key={l.key} role="option" aria-selected={hi === i} className={'sp-top' + (hi === i ? ' on' : '')} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setHi(i)} onClick={() => pick(i)}>{l.label}</li>)}
          {rows.map((p, i) => {
            const idx = i + leads.length
            return (
              <li key={p.id} role="option" aria-selected={hi === idx} className={hi === idx ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setHi(idx)} onClick={() => pick(idx)}>
                <span className="mono">{p.positionId}</span> <span>{displayTitle(p)}</span>
                <span className={p.status === 'Filled' && p.incumbent ? 'sp-who' : 'sp-who vacant-text'}>{p.status === 'Filled' && p.incumbent ? p.incumbent : 'Vacant'}</span>
                <span className="mute small"> {p.unitName}</span>
              </li>
            )
          })}
          {!rows.length && <li className="sp-empty">No position matches “{q}”.</li>}
          {total > LIMIT && <li className="sp-empty">Showing {LIMIT} of {total}. Keep typing to narrow it down.</li>}
        </ul>
      )}
    </div>
  )
}
