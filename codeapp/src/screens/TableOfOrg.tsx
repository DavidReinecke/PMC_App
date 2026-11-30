import { useMemo, useState } from 'react'
import type { Detail, HiringAction, Position } from '@/data/types'
import { invalidSupervisors, setSupervisor } from '@/data/services'
import { Tag, useAction, type Ctx } from '@/ui/kit'
import { compareUnits } from '@/data/sort'
import { STAGE_TONE } from './Vacancies'

interface Props extends Ctx { details: Detail[]; hiring: HiringAction[]; selectedId: string | null; onSelect: (id: string) => void }
const daysSince = (iso: string | null) => (iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000)) : 0)
const label = (p: Position) => `${p.positionId} · ${p.title} — ${p.status === 'Filled' ? p.incumbent : 'Vacant'}`

/** Choose who a position reports to. Positions that would make a loop are left out. */
function SupervisorSelect({ positions, exclude, value, onPick, onCancel, autoFocus }: {
  positions: Position[]; exclude: Set<string>; value: string; onPick: (id: string | null) => void; onCancel?: () => void; autoFocus?: boolean
}) {
  const groups = useMemo(() => {
    const m = new Map<string, Position[]>()
    for (const p of positions) if (!exclude.has(p.id)) m.set(p.unitName || 'No unit', [...(m.get(p.unitName || 'No unit') ?? []), p])
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([unit, list]) => [unit, list.sort((a, b) => a.positionId.localeCompare(b.positionId))] as const)
  }, [positions, exclude])
  return (
    <select autoFocus={autoFocus} value={value} onClick={(e) => e.stopPropagation()} onBlur={onCancel}
      onChange={(e) => onPick(e.target.value === '' ? null : e.target.value === '__none' ? null : e.target.value)} aria-label="Reports to">
      <option value="" disabled={!!value}>{value ? 'Choose a supervisor…' : 'Choose a supervisor…'}</option>
      <option value="__none">— Top position (reports to no one) —</option>
      {groups.map(([unit, list]) => <optgroup key={unit} label={unit}>{list.map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}</optgroup>)}
    </select>
  )
}

export default function TableOfOrg(c: Props) {
  const { positions, units, details, hiring, selectedId, onSelect, access } = c
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'All' | 'Filled' | 'Vacant'>('All')
  const [unit, setUnit] = useState('All units')
  const [editing, setEditing] = useState<string | null>(null)     // position id whose Reports to is being changed
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [bulkKey, setBulkKey] = useState(0)
  const a = useAction()
  const byId = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions])

  // People detailed into a vacant position, by the vacant position's id
  const detailers = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const d of details) {
      const who = byId.get(d.detailedToId)?.incumbent
      if (who) m.set(d.homePositionId, [...(m.get(d.homePositionId) ?? []), who])
    }
    return m
  }, [details, byId])
  // The hiring action in progress for each vacant position
  const stageOf = useMemo(() => new Map(hiring.map((h) => [h.positionId, h.stage] as const)), [hiring])

  const rows = useMemo(() => positions.filter((p) => {
    const boss = p.supervisorId ? byId.get(p.supervisorId) : undefined
    return (status === 'All' || p.status === status) &&
      (unit === 'All units' || p.unitName === unit) &&
      (!q || `${p.positionId} ${p.title} ${p.incumbent} ${(detailers.get(p.id) ?? []).join(' ')} ${boss ? `${boss.positionId} ${boss.title} ${boss.incumbent}` : ''}`.toLowerCase().includes(q.toLowerCase()))
  }).sort((x, y) => x.positionId.localeCompare(y.positionId)), [positions, byId, detailers, q, status, unit])
  const unitNames = ['All units', ...Array.from(new Set([...units.map((u) => u.name), ...positions.map((p) => p.unitName)])).sort(compareUnits)]

  const canEdit = access.canEditReports
  const allShownChecked = rows.length > 0 && rows.every((p) => checked.has(p.id))
  const toggle = (id: string) => setChecked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  /** Move one or more positions under a new supervisor. Each move is checked against the table as it stands. */
  async function move(ids: string[], supervisorId: string | null) {
    let cur = positions
    let moved = 0
    const ok = await a.run(async () => {
      for (const id of ids) {
        const pos = cur.find((x) => x.id === id)!
        if (pos.supervisorId === supervisorId) continue
        const updated = await setSupervisor(c.provider, pos, supervisorId, cur)
        cur = cur.map((x) => (x.id === updated.id ? updated : x)); moved++
      }
    })
    if (moved) await c.reload()
    if (ok) {
      const sup = supervisorId ? byId.get(supervisorId) : null
      c.notify(moved ? `${moved} position${moved > 1 ? 's' : ''} now ${sup ? `report${moved > 1 ? '' : 's'} to ${sup.positionId} ${sup.title}` : 'at the top of the organization'}.` : 'No change.')
      setEditing(null); setChecked(new Set()); setBulkKey((k) => k + 1)
    }
  }
  const checkedList = positions.filter((p) => checked.has(p.id))
  const bulkExclude = useMemo(() => { const s = new Set<string>(); for (const p of checkedList) for (const id of invalidSupervisors(p, positions)) s.add(id); return s }, [checkedList, positions]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page">
      <div className="filters">
        <input className="search" placeholder="Search position, title, person or supervisor" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={unit} onChange={(e) => setUnit(e.target.value)}>{unitNames.map((u) => <option key={u}>{u}</option>)}</select>
        <div className="seg" role="group" aria-label="Status">
          {(['All', 'Filled', 'Vacant'] as const).map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>{s}</button>)}
        </div>
        <span className="mute">{rows.length} of {positions.length} positions</span>
      </div>
      {canEdit && checked.size > 0 && (
        <div className="bulkbar">
          <b>{checked.size} selected</b>
          <span>Move to report to</span>
          <SupervisorSelect key={bulkKey} positions={positions} exclude={bulkExclude} value="" onPick={(id) => { if (window.confirm(`Move ${checked.size} position${checked.size > 1 ? 's' : ''} to report to ${id ? label(byId.get(id)!) : 'no one (top positions)'}?`)) move([...checked], id) }} />
          <button className="btn small" onClick={() => setChecked(new Set())}>Clear selection</button>
        </div>
      )}
      {a.err && <div className="err">{a.err}</div>}
      {canEdit && <p className="mute small tohint">Click Change in the Reports to column to move one position. Tick several rows to move them together, for example when a supervisor leaves.</p>}
      <div className="tablewrap">
        <table>
          <thead><tr>
            {canEdit && <th className="chk"><input type="checkbox" aria-label="Select all shown" checked={allShownChecked} onChange={() => setChecked(allShownChecked ? new Set() : new Set(rows.map((p) => p.id)))} /></th>}
            <th>Position</th><th>Title</th><th>Incumbent</th><th>Reports to</th><th>Unit</th><th>Grade</th><th>Type</th><th>Funding</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((p) => {
              const boss = p.supervisorId ? byId.get(p.supervisorId) : undefined
              return (
                <tr key={p.id} className={selectedId === p.id ? 'sel' : ''} onClick={() => onSelect(p.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onSelect(p.id) }}>
                  {canEdit && <td className="chk" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${p.positionId}`} checked={checked.has(p.id)} onChange={() => toggle(p.id)} /></td>}
                  <td className="mono">{p.positionId}</td>
                  <td>{p.title}</td>
                  <td>{p.status === 'Filled' ? p.incumbent : <><span className="vacant-text">Vacant</span>{detailers.get(p.id) ? <span className="detailer"> - Detailer {detailers.get(p.id)!.join(', ')}</span> : p.previousIncumbent ? <span className="vacant-text"> · was {p.previousIncumbent}</span> : null}</>}</td>
                  <td className="reports" onClick={(e) => { if (editing === p.id) e.stopPropagation() }}>
                    {editing === p.id ? (
                      <SupervisorSelect autoFocus positions={positions} exclude={invalidSupervisors(p, positions)} value="" onPick={(id) => move([p.id], id)} onCancel={() => { if (!a.busy) setEditing(null) }} />
                    ) : (
                      <div className="repline">
                        <span>{boss ? <>{boss.positionId} · {boss.title}<div className="mute small">{boss.status === 'Filled' ? boss.incumbent : 'Vacant'}</div></> : <span className="mute">— Top position —</span>}</span>
                        {canEdit && <button className="btn small" disabled={a.busy} onClick={(e) => { e.stopPropagation(); setEditing(p.id) }}>Change</button>}
                      </div>
                    )}
                  </td>
                  <td>{p.unitName}</td>
                  <td>{p.payPlan}-{p.grade}</td>
                  <td>{p.employmentType}</td>
                  <td>{p.status === 'Vacant' ? p.fundingStatus : '—'}</td>
                  <td><span className={`pill-s ${p.status === 'Vacant' ? 'vac' : 'fil'}`}>{p.status}{p.status === 'Vacant' && daysSince(p.vacantSince) ? ` · ${daysSince(p.vacantSince)} d` : ''}</span>
                    {p.status === 'Vacant' && stageOf.get(p.id) && <div className="stage-line"><Tag tone={STAGE_TONE[stageOf.get(p.id)!]}>{stageOf.get(p.id)}</Tag></div>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
