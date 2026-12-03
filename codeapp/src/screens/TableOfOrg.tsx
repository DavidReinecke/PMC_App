import { orgName } from '@/data/orgCodes'
import { useEffect, useMemo, useState } from 'react'
import type { Detail, HiringAction } from '@/data/types'
import { invalidSupervisors, selectedPeople, setCustomTitle, setSupervisor } from '@/data/services'
import { displayTitle, hasCustomTitle } from '@/data/titles'
import { UNASSIGNED, isUnassigned, reportState } from '@/data/reporting'
import { Tag, fmtDate, useAction, type Ctx } from '@/ui/kit'
import SupervisorPicker, { positionLabel } from '@/components/SupervisorPicker'
import { compareUnits } from '@/data/sort'
import { STAGE_TONE } from './Vacancies'

interface Props extends Ctx { details: Detail[]; hiring: HiringAction[]; selectedId: string | null; onSelect: (id: string) => void; preset?: 'unassigned' | ''; onPresetUsed?: () => void }
const daysSince = (iso: string | null) => (iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000)) : 0)
export default function TableOfOrg(c: Props) {
  const { positions, units, details, hiring, selectedId, onSelect, access } = c
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'All' | 'Filled' | 'Vacant'>('All')
  const [unit, setUnit] = useState('All units')
  const [title, setTitle] = useState('All titles')
  const [rep, setRep] = useState<'All' | 'Unassigned' | 'Top'>(c.preset === 'unassigned' ? 'Unassigned' : 'All')
  useEffect(() => { if (c.preset === 'unassigned') { setRep('Unassigned'); c.onPresetUsed?.() } }, [c.preset]) // eslint-disable-line react-hooks/exhaustive-deps
  const [editingTitle, setEditingTitle] = useState<string | null>(null)   // position id whose custom title is being edited
  const [titleDraft, setTitleDraft] = useState('')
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
  // The person selected for a position, with their entry on duty date, until HR marks onboarding complete
  const selected = useMemo(() => selectedPeople(hiring), [hiring])
  // The hiring action in progress for each vacant position
  const stageOf = useMemo(() => new Map(hiring.map((h) => [h.positionId, h.stage] as const)), [hiring])

  // Titles that exist in the chosen unit, with how many positions carry each
  const titleOptions = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of positions) if (unit === 'All units' || p.unitName === unit) m.set(displayTitle(p), (m.get(displayTitle(p)) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [positions, unit])
  const effTitle = title === 'All titles' || titleOptions.some(([t]) => t === title) ? title : 'All titles'
  const rows = useMemo(() => positions.filter((p) => {
    const boss = p.supervisorId ? byId.get(p.supervisorId) : undefined
    return (status === 'All' || p.status === status) &&
      (rep === 'All' || (rep === 'Unassigned' ? isUnassigned(p) : !!p.isTop && !p.supervisorId)) &&
      (unit === 'All units' || p.unitName === unit) &&
      (effTitle === 'All titles' || displayTitle(p) === effTitle) &&
      (!q || `${p.positionId} ${p.orgCode ?? ''} ${orgName(p.orgCode)} ${p.title} ${p.customTitle ?? ''} ${p.incumbent} ${selected.get(p.id)?.candidate ?? ''} ${p.employeeId ?? ''} ${(detailers.get(p.id) ?? []).join(' ')} ${boss ? `${boss.positionId} ${boss.title} ${boss.customTitle ?? ''} ${boss.incumbent}` : ''}`.toLowerCase().includes(q.toLowerCase()))
  }).sort((x, y) => x.positionId.localeCompare(y.positionId)), [positions, byId, detailers, q, status, unit, effTitle, rep])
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
        if (reportState(pos) === supervisorId) continue
        const updated = await setSupervisor(c.provider, pos, supervisorId, cur)
        cur = cur.map((x) => (x.id === updated.id ? updated : x)); moved++
      }
    })
    if (moved) await c.reload()
    if (ok) {
      const sup = supervisorId && supervisorId !== UNASSIGNED ? byId.get(supervisorId) : null
      c.notify(moved ? `${moved} position${moved > 1 ? 's' : ''} now ${sup ? `report${moved > 1 ? '' : 's'} to ${sup.positionId} ${displayTitle(sup)}` : supervisorId === UNASSIGNED ? 'unassigned (left off the org chart)' : 'at the top of the organization'}.` : 'No change.')
      setEditing(null); setChecked(new Set()); setBulkKey((k) => k + 1)
    }
  }
  async function saveTitle(id: string, text: string) {
    const pos = positions.find((x) => x.id === id)!
    if (await a.run(() => setCustomTitle(c.provider, pos, text, c.roles))) { await c.reload(); c.notify(text.trim() && text.trim() !== pos.title ? `${pos.positionId} is now titled “${text.trim()}”.` : `${pos.positionId} shows its OPM title again.`); setEditingTitle(null) }
  }
  const checkedList = positions.filter((p) => checked.has(p.id))
  const bulkExclude = useMemo(() => { const s = new Set<string>(); for (const p of checkedList) for (const id of invalidSupervisors(p, positions)) s.add(id); return s }, [checkedList, positions]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page">
      <div className="filters">
        <input className="search" placeholder="Search position, title, person or supervisor" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Unit">{unitNames.map((u) => <option key={u}>{u}</option>)}</select>
        <select value={effTitle} onChange={(e) => setTitle(e.target.value)} aria-label="Title"><option>All titles</option>{titleOptions.map(([t, n]) => <option key={t} value={t}>{t} ({n})</option>)}</select>
        <select value={rep} onChange={(e) => setRep(e.target.value as 'All' | 'Unassigned' | 'Top')} aria-label="Reports to"><option value="All">Reports to: any</option><option value="Unassigned">Unassigned ({positions.filter(isUnassigned).length})</option><option value="Top">Top positions</option></select>
        <div className="seg" role="group" aria-label="Status">
          {(['All', 'Filled', 'Vacant'] as const).map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>{s}</button>)}
        </div>
        <span className="mute">{rows.length} of {positions.length} positions</span>
      </div>
      {canEdit && checked.size > 0 && (
        <div className="bulkbar">
          <b>{checked.size} selected</b>
          <span>Move to report to</span>
          <SupervisorPicker key={bulkKey} positions={positions} exclude={bulkExclude} onPick={(id) => { if (window.confirm(`Move ${checked.size} position${checked.size > 1 ? 's' : ''} to report to ${id === UNASSIGNED ? 'no one yet (unassigned, left off the org chart)' : id ? positionLabel(byId.get(id)!) : 'no one (top positions)'}?`)) move([...checked], id) }} />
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
                  <td onClick={(e) => { if (editingTitle === p.id) e.stopPropagation() }}>
                    {editingTitle === p.id ? (
                      <div className="titleedit">
                        <input autoFocus value={titleDraft} placeholder={p.title} aria-label={`Custom title for ${p.positionId}`} maxLength={120}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') saveTitle(p.id, titleDraft); else if (e.key === 'Escape') { e.stopPropagation(); setEditingTitle(null) } }} />
                        <button className="btn small pri" disabled={a.busy} onClick={() => saveTitle(p.id, titleDraft)}>Save</button>
                        {hasCustomTitle(p) && <button className="btn small" disabled={a.busy} onClick={() => saveTitle(p.id, '')}>Use OPM title</button>}
                        <button className="btn small" disabled={a.busy} onClick={() => setEditingTitle(null)}>Cancel</button>
                        <span className="eid">OPM title: {p.title}</span>
                      </div>
                    ) : (
                      <>{displayTitle(p)}{hasCustomTitle(p) && <span className="eid">OPM title: {p.title}</span>}
                        {access.isDA && <button className="btn small linkish" disabled={a.busy} onClick={(e) => { e.stopPropagation(); setTitleDraft(p.customTitle ?? ''); setEditingTitle(p.id) }}>{hasCustomTitle(p) ? 'Edit title' : 'Custom title'}</button>}</>
                    )}
                  </td>
                  <td>{p.status === 'Filled' ? <>{p.incumbent}<span className={'eid' + (p.employeeId ? '' : ' none')}>{p.employeeId ? `ID ${p.employeeId}` : 'No Employee Common Id'}</span></> : <><span className="vacant-text">Vacant</span>{detailers.get(p.id) ? <span className="detailer"> - Detailer {detailers.get(p.id)!.join(', ')}</span> : p.previousIncumbent ? <span className="vacant-text"> · was {p.previousIncumbent}</span> : null}</>}{selected.get(p.id) && <div className="selected small"><b>Selected:</b> {selected.get(p.id)!.candidate} · {selected.get(p.id)!.entryOnDuty ? `EOD ${fmtDate(selected.get(p.id)!.entryOnDuty)}` : 'EOD date not set'}</div>}</td>
                  <td className="reports" onClick={(e) => { if (editing === p.id) e.stopPropagation() }}>
                    {editing === p.id ? (
                      <SupervisorPicker autoFocus positions={positions} exclude={invalidSupervisors(p, positions)} onPick={(id) => move([p.id], id)} onCancel={() => { if (!a.busy) setEditing(null) }} />
                    ) : (
                      <div className="repline">
                        <span>{boss ? <>{boss.positionId} · {displayTitle(boss)}<div className="mute small">{boss.status === 'Filled' ? boss.incumbent : 'Vacant'}</div></> : p.isTop ? <span className="mute">— Top position —</span> : <Tag tone="warn">Unassigned</Tag>}</span>
                        {canEdit && <button className="btn small" disabled={a.busy} onClick={(e) => { e.stopPropagation(); setEditing(p.id) }}>Change</button>}
                      </div>
                    )}
                  </td>
                  <td>{p.unitName}{p.orgCode && <span className="orgcode" title={orgName(p.orgCode) || 'Org code'}>{p.orgCode}</span>}</td>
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
