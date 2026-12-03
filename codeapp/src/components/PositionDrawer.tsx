import { orgCodesForPrefix, orgName } from '@/data/orgCodes'
import { useEffect, useState } from 'react'
import type { HiringAction, Position } from '@/data/types'
import { descendantIds, type Access } from '@/data/access'
import { UNASSIGNED, reportState } from '@/data/reporting'
import { displayTitle, hasCustomTitle } from '@/data/titles'
import SupervisorPicker, { positionLabel } from './SupervisorPicker'

interface Props {
  position: Position
  all: Position[]
  access: Access
  onSelect: (id: string) => void
  onClose: () => void
  onSetIncumbent: (p: Position, name: string | null, email: string, employeeId: string) => Promise<void>
  /** Data administrators only. Pass null to make the position a top position, or UNASSIGNED to say no one is assigned yet. */
  onSetSupervisor?: (p: Position, supervisorId: string | null) => Promise<void>
  /** Data administrators only. An empty title goes back to the OPM position title. */
  onSetCustomTitle?: (p: Position, title: string) => Promise<void>
  onSetOrgCode?: (p: Position, code: string) => Promise<void>
  onRequestUpdate?: (p: Position) => void
  /** The person selected for this position, until HR marks onboarding complete */
  selectedPerson?: HiringAction
  /** WF plus the area code. The org code list shows only this area's orgs. */
  orgPrefix?: string
  /** Budget and data administrators, vacant positions. An occupied position is always Approved. */
  onSetFunding?: (p: Position, v: Position['fundingStatus']) => Promise<void>
  /** Data administrators only, vacant positions. Throws with the reason when the position cannot be removed. */
  onRemove?: (p: Position) => Promise<void>
}

const daysSince = (iso: string | null) => (iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000)) : 0)

export default function PositionDrawer({ position: p, all, access, onSelect, onClose, onSetIncumbent, onSetSupervisor, onSetCustomTitle, onSetOrgCode, onRequestUpdate, onSetFunding, selectedPerson, onRemove, orgPrefix }: Props) {
  const vac = p.status === 'Vacant'
  const reports = all.filter((x) => x.supervisorId === p.id).sort((a, b) => a.positionId.localeCompare(b.positionId))
  const sibs = p.supervisorId ? all.filter((x) => x.supervisorId === p.supervisorId).sort((a, b) => a.positionId.localeCompare(b.positionId)) : [p]
  const unassigned = !p.supervisorId && !p.isTop
  const i = sibs.findIndex((x) => x.id === p.id)
  const boss = all.find((x) => x.id === p.supervisorId)
  const days = daysSince(p.vacantSince)

  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [empId, setEmpId] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleText, setTitleText] = useState('')
  const canEditTitle = access.isDA && !!onSetCustomTitle
  async function saveTitle(text: string) {
    if (!onSetCustomTitle) return
    setBusy(true); setErr('')
    try { await onSetCustomTitle(p, text); setEditingTitle(false) }
    catch (e) { setErr(e instanceof Error ? e.message : 'The title could not be saved.') }
    finally { setBusy(false) }
  }
  useEffect(() => { setEditingTitle(false); setTitleText(p.customTitle ?? '') }, [p.id, p.customTitle])
  async function remove() {
    if (!onRemove) return
    if (!window.confirm(`Remove ${p.positionId} ${displayTitle(p)} from the organization?\n\nIt disappears from the org chart, the Table of Organization and the vacancy lists.\n\nThis cannot be undone. To bring a position back, add a new one.`)) return
    setBusy(true); setErr('')
    try { await onRemove(p) }
    catch (e) { setErr(e instanceof Error ? e.message : 'The position could not be removed.') }
    finally { setBusy(false) }
  }
  const [editingSup, setEditingSup] = useState(false)
  const [supId, setSupId] = useState<string | null>(UNASSIGNED)
  const canEditSup = access.canEditReports && !!onSetSupervisor
  // A position cannot report to itself or to anyone below it, which would make a loop.
  const supBlocked = descendantIds(new Set([p.id]), all)
  async function saveSup() {
    if (!onSetSupervisor) return
    setBusy(true); setErr('')
    try { await onSetSupervisor(p, supId); setEditingSup(false) }
    catch (e) { setErr(e instanceof Error ? e.message : 'The change could not be saved.') }
    finally { setBusy(false) }
  }
  useEffect(() => { setEditingSup(false); setSupId(reportState(p)) }, [p.id, p.supervisorId, p.isTop]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setEditing(false); setErr(''); setName(p.incumbent); setEmail(p.incumbentEmail); setEmpId(p.employeeId ?? '') }, [p.id, p.incumbent, p.incumbentEmail, p.employeeId])

  async function save(vacate: boolean) {
    if (!vacate && (!name.trim() || !/^\S+@\S+\.\S+$/.test(email))) { setErr('Enter a name and a valid sign-in email.'); return }
    if (!vacate && !/^\d{1,12}$/.test(empId.trim())) { setErr('Enter the Employee Common Id (numbers only).'); return }
    setBusy(true); setErr('')
    try { await onSetIncumbent(p, vacate ? null : name.trim(), email.trim(), empId.trim()); setEditing(false) }
    catch (e) { setErr(e instanceof Error ? e.message : 'The change could not be saved.') }
    finally { setBusy(false) }
  }

  return (
    <aside className="drawer" aria-live="polite">
      <div className="dh">
        <button className="ib" aria-label="Previous report" disabled={i <= 0} onClick={() => onSelect(sibs[i - 1].id)}>‹</button>
        <button className="ib" aria-label="Next report" disabled={i >= sibs.length - 1} onClick={() => onSelect(sibs[i + 1].id)}>›</button>
        <span className="count">{p.supervisorId ? `${i + 1} of ${sibs.length} reports` : unassigned ? 'Unassigned (not on the org chart)' : 'Top of the organization'}</span>
        <button className="ib" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="dscroll">
        <span className={`pill ${vac ? 'vac' : 'fil'}`}>● {vac ? `Vacant${days ? ` · ${days} days` : ''}` : 'Filled'}</span>
        <div className="dt">
          <h2>{displayTitle(p)}</h2>
          {hasCustomTitle(p) && <div className="mute small">OPM position title: {p.title}</div>}
          {canEditTitle && !editingTitle && <button className="btn small" onClick={() => { setErr(''); setTitleText(p.customTitle ?? ''); setEditingTitle(true) }}>{hasCustomTitle(p) ? 'Edit custom title' : 'Add custom title'}</button>}
          {editingTitle && (
            <div className="titleedit"><input autoFocus value={titleText} placeholder={p.title} maxLength={120} aria-label="Custom title" onChange={(e) => setTitleText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveTitle(titleText) }} />
              <button className="btn small pri" disabled={busy} onClick={() => saveTitle(titleText)}>Save</button>
              {hasCustomTitle(p) && <button className="btn small" disabled={busy} onClick={() => saveTitle('')}>Use OPM title</button>}
              <button className="btn small" disabled={busy} onClick={() => setEditingTitle(false)}>Cancel</button>
              <div className="mute small">Shown on the org chart and tables instead of the OPM title ({p.title}). It stays with the position when the person changes.</div></div>)}
          <div className={'nm' + (vac ? ' v' : '')}>{vac ? '— Position currently vacant —' : p.incumbent}</div>
          {!vac && p.incumbentEmail && <div className="mute small">{p.incumbentEmail}</div>}
          {!vac && <div className="mute small">{p.employeeId ? <>Employee Common Id <span className="mono">{p.employeeId}</span></> : <span className="noid">No Employee Common Id yet</span>}{p.currentGrade ? ` · current grade ${p.currentGrade}` : ''}</div>}
          {vac && p.previousIncumbent && <div className="mute small">Previously {p.previousIncumbent}</div>}
        </div>
        <div className="sec">
          <h3>Position details</h3>
          <dl className="grid">
            <div><dt>Position ID</dt><dd className="mono">{p.positionId}</dd></div>
            <div><dt>Unit</dt><dd>{p.unitName}</dd></div>
            <div className="span2"><dt>Org code</dt><dd>{access.isDA && onSetOrgCode ? (
              <select className="orgsel" aria-label="Org code" value={p.orgCode ?? ''} onChange={async (e) => { setErr(''); try { await onSetOrgCode(p, e.target.value) } catch (x) { setErr(x instanceof Error ? x.message : 'The org code could not be saved.') } }}>
                <option value="">Not set</option>
                {orgCodesForPrefix(orgPrefix ?? '').map((o) => <option key={o.code} value={o.code}>{'\u00a0\u00a0'.repeat(o.depth)}{o.name} ({o.code})</option>)}
              </select>) : p.orgCode ? <>{orgName(p.orgCode)} <span className="orgcode">{p.orgCode}</span></> : '—'}</dd></div>
            <div><dt>Pay plan and grade</dt><dd>{p.payPlan}-{p.grade}</dd></div>
            {p.series && <div><dt>Series</dt><dd>{p.series}</dd></div>}
            <div><dt>Employment type</dt><dd>{p.employmentType}</dd></div>
            {selectedPerson && <div><dt>Selected</dt><dd>{selectedPerson.candidate} · {selectedPerson.entryOnDuty ? `EOD ${new Date(selectedPerson.entryOnDuty + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}` : 'EOD date not set'}</dd></div>}
            <div><dt>Funding</dt><dd>{vac && onSetFunding
              ? <select value={p.fundingStatus} onChange={async (e) => { setErr(''); try { await onSetFunding(p, e.target.value as Position['fundingStatus']) } catch (x) { setErr(x instanceof Error ? x.message : String(x)) } }}>{['Approved', 'Pending', 'Not approved'].map((f) => <option key={f}>{f}</option>)}</select>
              : p.fundingStatus}</dd></div>
            <div><dt>Reports to</dt><dd>{boss ? `${boss.positionId} · ${displayTitle(boss)}` : unassigned ? <span className="noid">Unassigned</span> : 'None (top position)'}
              {canEditSup && !editingSup && <> <button className="btn" onClick={() => { setErr(''); setSupId(reportState(p)); setEditingSup(true) }}>Change</button></>}</dd></div>
          </dl>
        </div>
        <div className="sec">
          <h3>Direct reports ({reports.length})</h3>
          {reports.length === 0 ? <div className="mute">No direct reports.</div> : (
            <div className="reps">
              {reports.map((r) => (
                <button key={r.id} className={`rep ${r.status === 'Vacant' ? 'vac' : 'fil'}`} onClick={() => onSelect(r.id)}>
                  <span className="b" />
                  <span className="m"><div>{displayTitle(r)}{r.unitName !== 'Area Office' ? ` · ${r.unitName}` : ''}</div><div>{r.status === 'Vacant' ? 'Vacant' : r.incumbent} · {r.payPlan}-{r.grade}</div></span>
                  <span className="s">{r.status === 'Vacant' ? (daysSince(r.vacantSince) ? `${daysSince(r.vacantSince)} d` : 'Vacant') : ''}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {editingSup && (
          <div className="sec">
            <h3>Change who this position reports to</h3>
            <div className="selbox">{supId === UNASSIGNED ? 'Unassigned (left off the org chart)' : supId ? (() => { const x = all.find((y) => y.id === supId); return x ? positionLabel(x) : '—' })() : 'None (top position)'}</div>
            <SupervisorPicker positions={all} exclude={supBlocked} onPick={(id) => setSupId(id)} />
            {err && <div className="err">{err}</div>}
            <div className="row">
              <button className="btn pri" disabled={busy || supId === reportState(p)} onClick={saveSup}>Save</button>
              <button className="btn" disabled={busy} onClick={() => setEditingSup(false)}>Cancel</button>
            </div>
          </div>
        )}
        {editing && (
          <div className="sec">
            <h3>{vac ? 'Fill this position' : 'Change incumbent'}</h3>
            <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field"><span>Sign-in email</span><input value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="field"><span>Employee Common Id</span><input inputMode="numeric" value={empId} onChange={(e) => setEmpId(e.target.value)} /></label>
            {err && <div className="err">{err}</div>}
            <div className="row">
              <button className="btn pri" disabled={busy} onClick={() => save(false)}>Save</button>
              <button className="btn" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
              {!vac && <button className="btn danger" disabled={busy} onClick={() => save(true)}>Vacate</button>}
            </div>
          </div>
        )}
      </div>
      {!editing && access.canEditInc && (
        <div className="df"><button className="btn pri" onClick={() => { setName(vac ? '' : p.incumbent); setEmail(vac ? '' : p.incumbentEmail); setEmpId(vac ? '' : p.employeeId ?? ''); setEditing(true) }}>{vac ? 'Fill position' : 'Edit incumbent'}</button></div>
      )}
      {!editing && access.isDA && vac && onRemove && (
        <div className="df"><button className="btn danger" disabled={busy} onClick={remove}>Remove position</button><span className="mute small">Vacant positions only. This cannot be undone.</span>{err && <div className="err">{err}</div>}</div>
      )}
      {!editing && !access.canEditInc && onRequestUpdate && (
        <div className="df"><button className="btn pri" onClick={() => onRequestUpdate(p)}>Request an incumbent change</button></div>
      )}
    </aside>
  )
}
