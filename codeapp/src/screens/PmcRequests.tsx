import { useMemo, useState } from 'react'
import { PERSON_REQUEST_TYPES, PRIORITIES, type PayPlan, type EmploymentType, type Priority, type PositionRequest, type RequestType } from '@/data/types'
import { approvesGrade, approverRoleFor } from '@/data/access'
import { approvalSummary, clearRequest, commentRequest, isRequestOwner, reassignRequest, returnRequest, setBackup, submitRequest, withdrawRequest, type RequestDraft } from '@/data/services'
import PersonPicker, { type PersonOpt } from '@/components/PersonPicker'
import SupervisorPicker, { positionLabel } from '@/components/SupervisorPicker'
import { Field, Modal, PriorityTag, Stat, Tag, daysSince, fmtDate, useAction, useLoad, type Ctx } from '@/ui/kit'

const STATUS_LABEL: Record<string, string> = { Cleared: 'Approved' }
const STATUS_TONE = { Submitted: 'info', Cleared: 'ok', Returned: 'warn', Withdrawn: 'mute' } as const
const NOT_YET = 'Funding not approved yet'
const blank: RequestDraft = { type: 'Advertise vacancy', positionId: null, unitId: null, proposedTitle: '', reportsToId: null, priority: 'Medium', payPlan: 'GS', grade: 11, employmentType: 'Full time', justification: '', fundingSource: '', personName: '', personEmail: '' }

export default function PmcRequests(c: Ctx) {
  const { data: rows, reload } = useLoad(() => c.provider.listRequests(c.areaId), [c.areaId], [] as PositionRequest[])
  const [status, setStatus] = useState<'Open' | 'History'>('Open')
  const [q, setQ] = useState(''); const [outcome, setOutcome] = useState('All outcomes'); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [onlyMine, setOnlyMine] = useState(false)
  const [sel, setSel] = useState<PositionRequest | null>(null)
  const [form, setForm] = useState<{ draft: RequestDraft; existing?: PositionRequest } | null>(null)
  const posName = (id: string | null) => { const p = c.positions.find((x) => x.id === id); return p ? `${p.positionId} · ${p.title}${p.unitName ? ` · ${p.unitName}` : ''}` : '—' }
  // Open = waiting for the PMC. Once decided (approved, returned or withdrawn) a request moves to History.
  const shown = useMemo(() => rows.filter((r) => {
    if (status === 'Open') return r.status === 'Submitted'
    const d = r.decidedOn ?? r.requestDate
    return r.status !== 'Submitted' && (outcome === 'All outcomes' || (STATUS_LABEL[r.status] ?? r.status) === outcome) && (!from || d >= from) && (!to || d <= to) &&
      (!onlyMine || isRequestOwner(r, c.user.email)) &&
      (!q || `${r.requestId} ${r.proposedTitle} ${posName(r.positionId)} ${r.requestedBy} ${r.personName ?? ''} ${r.personEmail ?? ''} ${r.decidedBy} ${r.pmcComment} ${r.justification}`.toLowerCase().includes(q.toLowerCase()))
  }).sort((a, b) => (status === 'History' ? (b.decidedOn ?? b.requestDate).localeCompare(a.decidedOn ?? a.requestDate) : b.requestDate.localeCompare(a.requestDate))), [rows, status, q, outcome, from, to, onlyMine]) // eslint-disable-line react-hooks/exhaustive-deps
  const sub = rows.filter((r) => r.status === 'Submitted')
  const oldest = sub.reduce((m, r) => Math.max(m, daysSince(r.requestDate)), 0)
  // Edit, withdraw and resubmit belong to the Requestor role. Acting as an approver shows only the approver's actions.
  const mine = (r: PositionRequest) => c.roles.length === 0 && isRequestOwner(r, c.user.email)
  async function done(msg: string) { await reload(); await c.reload(); c.notify(msg); setSel(null); setForm(null) }

  return (
    <div className="page">
      <div className="stats-row">
        <Stat label="Waiting for PMC" value={sub.length} tone={sub.length ? 'warn' : undefined} />
        <Stat label="Oldest waiting (days)" value={oldest} />
        <Stat label="Returned to requester" value={rows.filter((r) => r.status === 'Returned').length} />
        <Stat label="Approved" value={rows.filter((r) => r.status === 'Cleared').length} tone="ok" />
      </div>
      <div className="filters">
        <div className="seg">{(['Open', 'History'] as const).map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>{s === 'Open' ? `Open (${sub.length})` : 'History'}</button>)}</div>
        {status === 'History' && <>
          <input className="search" placeholder="Search request, position, requestor, approver or notes" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)}>{['All outcomes', 'Approved', 'Returned', 'Withdrawn'].map((o) => <option key={o}>{o}</option>)}</select>
          <label className="inl">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="inl">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <label className="inl"><input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} /> Only mine</label>
          {(q || from || to || onlyMine || outcome !== 'All outcomes') && <button className="btn small" onClick={() => { setQ(''); setFrom(''); setTo(''); setOnlyMine(false); setOutcome('All outcomes') }}>Clear</button>}
        </>}
        <span className="mute">{shown.length} requests</span>
        {c.access.canRequest && <button className="btn pri push" onClick={() => setForm({ draft: blank })}>New request</button>}
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Request</th><th>Type</th><th>Position</th><th>Priority</th><th>Requested by</th><th>Date</th><th>Status</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} tabIndex={0} onClick={() => setSel(r)} onKeyDown={(e) => e.key === 'Enter' && setSel(r)}>
                <td className="mono">{r.requestId}</td><td>{r.type}</td>
                <td>{r.type === 'Add position' ? `New: ${r.proposedTitle}` : <>{posName(r.positionId)}{r.personName && <div className="mute small">{r.personName}</div>}</>}</td>
                <td>{PERSON_REQUEST_TYPES.includes(r.type) ? <span className="mute">—</span> : <PriorityTag approved={null} requested={r.priority} />}</td><td>{r.requestedBy}</td><td>{fmtDate(r.requestDate)}</td><td><Tag tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status] ?? r.status}</Tag></td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={7} className="empty">{status === 'Open' ? 'No requests are waiting for the PMC. Decided requests are under History.' : 'No past requests match.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {sel && <Detail c={c} r={sel} mine={mine(sel)} posName={posName} onClose={() => setSel(null)} onDone={done} onEdit={() => { setForm({ existing: sel, draft: { type: sel.type, positionId: sel.positionId, unitId: sel.unitId, proposedTitle: sel.proposedTitle, reportsToId: sel.reportsToId ?? null, priority: sel.priority, payPlan: sel.payPlan, grade: sel.grade, employmentType: sel.employmentType, justification: sel.justification, fundingSource: sel.fundingSource, personName: sel.personName ?? '', personEmail: sel.personEmail ?? '' } }); setSel(null) }} />}
      {form && <RequestForm c={c} init={form.draft} existing={form.existing} onClose={() => setForm(null)} onDone={done} />}
    </div>
  )
}

/** Says in plain words what approving does, and what it did once approved. */
function WhatHappens({ r }: { r: PositionRequest }) {
  if (r.status !== 'Submitted' && r.status !== 'Cleared') return null
  const text =
    r.type === 'Add position'
      ? 'Adds the position to the Table of Organization in the chosen unit as a vacant position, reporting to the position the requestor named, with funding status Pending. Nothing is advertised. When it is ready to fill, the requestor submits a separate Advertise vacancy request.'
      : r.type === 'Advertise vacancy'
        ? 'Opens a hiring action at Cleared to advertise on Vacancies & Hiring. The requestor is emailed to submit the request in HRSD.'
        : `Opens a hiring action for ${r.personName || 'the person'} at Selection approved, under Onboarding on Vacancies & Hiring, so HR can track the paperwork and entry on duty date. The requestor is emailed to submit the request in HRSD with the selectee's resume, most recent SF-50, most recent EPAP and a Statement of Specialized Experience.`
  return <p className="mute small"><b>{r.status === 'Cleared' ? 'What approval did:' : 'What approving does:'}</b> {text}</p>
}

function Detail({ c, r, mine, posName, onClose, onDone, onEdit }: { c: Ctx; r: PositionRequest; mine: boolean; posName: (id: string | null) => string; onClose: () => void; onDone: (m: string) => void | Promise<void>; onEdit: () => void }) {
  const [comment, setComment] = useState('')
  const [approved, setApproved] = useState<Priority>(r.priority)
  const a = useAction()
  const actor = { name: c.user.name, email: c.user.email }
  const open = r.status === 'Submitted'
  const [who, setWho] = useState<null | 'reassign' | 'backup'>(null)
  const w = useAction()
  const canManage = r.status !== 'Withdrawn' && (c.access.isDA || (c.roles.length === 0 && r.requestedByEmail.toLowerCase() === c.user.email.toLowerCase()))
  const people = useMemo<PersonOpt[]>(() => {
    const m = new Map<string, PersonOpt>()
    for (const p of c.positions) if (p.status === 'Filled' && p.incumbent && p.incumbentEmail) m.set(p.incumbentEmail.toLowerCase(), { name: p.incumbent, email: p.incumbentEmail.toLowerCase(), note: `${p.positionId} ${p.title}` })
    return [...m.values()].sort((x, y) => x.name.localeCompare(y.name))
  }, [])
  const canDecide = approvesGrade(c.roles, r.grade)
  const need = approverRoleFor(r.grade)
  return (
    <Modal title={`${r.requestId} · ${r.type}`} onClose={onClose}>
      <dl className="grid">
        <div><dt>Status</dt><dd><Tag tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status] ?? r.status}</Tag></dd></div>
        <div><dt>Requested by</dt><dd>{r.requestedBy}<div className="mute small">{r.requestedByEmail}</div></dd></div>
        <div><dt>{r.type === 'Add position' ? 'Proposed title' : 'Position'}</dt><dd>{r.type === 'Add position' ? r.proposedTitle : posName(r.positionId)}</dd></div>
        {r.type === 'Add position' && <div><dt>Unit</dt><dd>{c.units.find((u) => u.id === r.unitId)?.name ?? '—'}</dd></div>}
        {r.type === 'Add position' && r.status === 'Cleared' && r.positionId && <div><dt>Position created</dt><dd>{posName(r.positionId)}</dd></div>}
        {r.type === 'Add position' && <div><dt>Will report to</dt><dd>{r.reportsToId ? posName(r.reportsToId) : <span className="noid">not given</span>}</dd></div>}
        {PERSON_REQUEST_TYPES.includes(r.type) && <div><dt>{r.type === 'Fill with detailer' ? 'Detailer' : 'Person to reassign'}</dt><dd>{r.personName}<div className="mute small">{r.personEmail}</div></dd></div>}
        {!PERSON_REQUEST_TYPES.includes(r.type) && <div><dt>Requested priority</dt><dd><PriorityTag approved={null} requested={r.priority} plain /></dd></div>}
        <div><dt>Grade</dt><dd>{r.payPlan}-{r.grade}</dd></div>
        <div><dt>Employment type</dt><dd>{r.employmentType}</dd></div>
        {r.fundingSource && <div><dt>Funding source</dt><dd>{r.fundingSource}</dd></div>}
        <div><dt>Date</dt><dd>{fmtDate(r.requestDate)}</dd></div>
      </dl>
      <div className="whoblk">
        <h3 className="h3">Requestor and backup</h3>
        <p>Requestor: <b>{r.requestedBy}</b> <span className="mute small">{r.requestedByEmail}</span><br />Backup: {r.backupEmail ? <><b>{r.backupName}</b> <span className="mute small">{r.backupEmail}</span></> : <span className="mute">none</span>}</p>
        <p className="mute small">The requestor and the backup can edit the request, move its hiring action forward and make the requestor approval step.</p>
        {canManage && !who && (
          <div className="row">
            <button className="btn small" onClick={() => setWho('reassign')}>Reassign request…</button>
            <button className="btn small" onClick={() => setWho('backup')}>{r.backupEmail ? 'Change backup…' : 'Add backup…'}</button>
            {r.backupEmail && <button className="btn small" disabled={w.busy} onClick={async () => { if (await w.run(() => setBackup(c.provider, r, null, actor, c.roles))) onDone(`Backup removed from ${r.requestId}.`) }}>Remove backup</button>}
          </div>
        )}
        {who && <PersonPicker people={people} exclude={who === 'reassign' ? [r.requestedByEmail] : [r.requestedByEmail, r.backupEmail ?? '']} busy={w.busy} onCancel={() => setWho(null)}
          onPick={async (person) => {
            const ok = await w.run(() => (who === 'reassign' ? reassignRequest(c.provider, r, person, actor, c.roles) : setBackup(c.provider, r, person, actor, c.roles)))
            if (ok) onDone(who === 'reassign' ? `${r.requestId} reassigned to ${person.name}.` : `${person.name} is now the backup on ${r.requestId}.`)
          }} />}
        {w.err && canManage && <div className="err">{w.err}</div>}
      </div>
      <h3 className="h3">Justification</h3><p className="memo">{r.justification}</p>
      {r.pmcComment && <><h3 className="h3">Comments{r.decidedBy ? ` · decided by ${r.decidedBy}, ${fmtDate(r.decidedOn)}` : ''}</h3><p className="memo" style={{ whiteSpace: 'pre-wrap' }}>{r.pmcComment}</p></>}
      {(open || r.status === 'Returned') && c.access.canPMC && !canDecide && (
        <>
          <Field label="Add a comment" wide><textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
          {a.err && <div className="err">{a.err}</div>}
          <div className="row"><button className="btn pri" disabled={a.busy} onClick={async () => { if (await a.run(() => commentRequest(c.provider, r, comment, actor))) onDone(`Comment added to ${r.requestId}.`) }}>Add comment</button></div>
          {open && <p className="mute small">Only the {need} can approve or return a grade {r.grade} request.</p>}
        </>
      )}
      <WhatHappens r={r} />
      {open && canDecide && (
        <>
          {!PERSON_REQUEST_TYPES.includes(r.type) && <Field label="Approved priority (used when you approve)"><select value={approved} onChange={(e) => setApproved(e.target.value as Priority)}>{PRIORITIES.map((x) => <option key={x}>{x}</option>)}</select></Field>}
          <Field label="Comment (required to return)" wide><textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
          {a.err && <div className="err">{a.err}</div>}
          <div className="row">
            <button className="btn pri" disabled={a.busy} onClick={async () => { let msg = '', newPos: string | null = null; if (await a.run(async () => { const res = await clearRequest(c.provider, r, comment, approved, actor, c.roles); msg = await approvalSummary(c.provider, res); if (r.type === 'Add position') newPos = res.positionId })) { await onDone(msg || `${r.requestId} approved.`); if (newPos) c.openPosition?.(newPos) } }}>Approve</button>
            <button className="btn" disabled={a.busy || !comment.trim()} title="Enter a comment to add it without deciding" onClick={async () => { if (await a.run(() => commentRequest(c.provider, r, comment, actor))) onDone(`Comment added to ${r.requestId}.`) }}>Comment only</button>
            <button className="btn" disabled={a.busy} onClick={async () => { if (await a.run(() => returnRequest(c.provider, r, comment, actor, c.roles))) onDone(`${r.requestId} returned to ${r.requestedBy}.`) }}>Return</button>
          </div>
        </>
      )}
      {(r.status === 'Submitted' || r.status === 'Returned') && mine && (
        <>
          {a.err && !c.access.canPMC && !canDecide && <div className="err">{a.err}</div>}
          <div className="row top">
            <button className="btn" onClick={onEdit}>{r.status === 'Returned' ? 'Edit and resubmit' : 'Edit'}</button>
            <button className="btn danger" disabled={a.busy} onClick={async () => { if (await a.run(() => withdrawRequest(c.provider, r))) onDone(`${r.requestId} withdrawn.`) }}>Withdraw</button>
          </div>
        </>
      )}
    </Modal>
  )
}

function RequestForm({ c, init, existing, onClose, onDone }: { c: Ctx; init: RequestDraft; existing?: PositionRequest; onClose: () => void; onDone: (m: string) => void }) {
  const [d, setD] = useState(init)
  const a = useAction()
  // Funding is split between Preparedness and Fuels. Fuels is always the remainder, so the two cannot pass 100.
  const [prep, setPrep] = useState<number | null>(() => { const m = /Preparedness\s+(\d{1,3})%/i.exec(init.fundingSource); return m ? Math.min(100, Number(m[1])) : null })
  const [fundErr, setFundErr] = useState('')
  const pct = (v: string) => (v === '' ? null : Math.max(0, Math.min(100, Math.round(Number(v)))))
  const setPrepPct = (v: number | null) => { setPrep(v); setFundErr(''); setD((x) => ({ ...x, fundingSource: v === null ? '' : `Preparedness ${v}% / Fuels ${100 - v}%` })) }
  const set = <K extends keyof RequestDraft>(k: K, v: RequestDraft[K]) => setD((x) => ({ ...x, [k]: v }))
  const isPerson = PERSON_REQUEST_TYPES.includes(d.type)
  const vacant = c.positions.filter((p) => d.type === 'Fill with detailer' || p.status === 'Vacant').sort((x, y) => x.positionId.localeCompare(y.positionId))
  return (
    <Modal title={existing ? `Edit ${existing.requestId}` : 'New PMC request'} onClose={onClose}>
      <div className="formgrid">
        <Field label="Request type"><select value={d.type} disabled={!!existing} onChange={(e) => { const t = e.target.value as RequestType; setD((x) => ({ ...x, type: t, positionId: t !== 'Fill with detailer' && c.positions.find((p) => p.id === x.positionId)?.status === 'Filled' ? null : x.positionId })) }}><option>Advertise vacancy</option><option>Add position</option><option>Fill with detailer</option><option>Non-competitive reassignment</option></select></Field>
        {d.type !== 'Add position'
          ? <Field label={d.type === 'Fill with detailer' ? 'Position to fill (vacant or occupied)' : 'Vacant position'}><select value={d.positionId ?? ''} onChange={(e) => { const p = vacant.find((x) => x.id === e.target.value); setD((x) => ({ ...x, positionId: e.target.value || null, ...(p ? { payPlan: p.payPlan, grade: p.grade, employmentType: p.employmentType } : {}) })) }}><option value="">Choose…</option>{vacant.map((p) => <option key={p.id} value={p.id}>{p.positionId} · {p.title} · {p.unitName}{p.status === 'Filled' ? ` · ${p.incumbent}` : ' · Vacant'}</option>)}</select></Field>
          : <>
              <Field label="Unit"><select value={d.unitId ?? ''} onChange={(e) => set('unitId', e.target.value || null)}><option value="">Choose…</option>{c.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
              <Field label="Proposed title" wide><input value={d.proposedTitle} onChange={(e) => set('proposedTitle', e.target.value)} /></Field>
              <Field label="Who will this position report to?" wide>
                <div>
                  <div className="selbox">{d.reportsToId ? (() => { const x = c.positions.find((y) => y.id === d.reportsToId); return x ? positionLabel(x) : '—' })() : <span className="noid">Not chosen</span>}</div>
                  <SupervisorPicker positions={c.positions} exclude={new Set()} allowTop={false} allowUnassigned={false} onPick={(id) => set('reportsToId', id)} />
                </div>
              </Field>
            </>}
        <Field label="Pay plan"><select value={d.payPlan} onChange={(e) => set('payPlan', e.target.value as PayPlan)}><option>GS</option><option>GW</option><option>WG</option></select></Field>
        <Field label="Full performance grade"><input type="number" min={1} max={15} value={d.grade} onChange={(e) => set('grade', Number(e.target.value))} /></Field>
        <Field label="Employment type"><select value={d.employmentType} onChange={(e) => set('employmentType', e.target.value as EmploymentType)}><option>Full time</option><option>Career seasonal</option><option>Seasonal</option></select></Field>
        {isPerson && <>
          <Field label={`Name of the person to ${d.type === 'Fill with detailer' ? 'detail' : 'reassign'}`}><input value={d.personName ?? ''} onChange={(e) => set('personName', e.target.value)} placeholder="First Last" /></Field>
          <Field label="Their email address"><input type="email" value={d.personEmail ?? ''} onChange={(e) => set('personEmail', e.target.value)} placeholder="name@doi.gov" /></Field>
        </>}
        {!isPerson && <Field label="Hiring priority"><select value={d.priority} onChange={(e) => set('priority', e.target.value as Priority)}>{PRIORITIES.map((x) => <option key={x}>{x}</option>)}</select></Field>}
        {d.type === 'Add position' && (
        <Field label="Funding source (Preparedness and Fuels, must total 100%)" wide>
          <label className="inl"><input type="checkbox" checked={d.fundingSource === NOT_YET} onChange={(e) => { setFundErr(''); if (e.target.checked) { setPrep(null); setD((x) => ({ ...x, fundingSource: NOT_YET })) } else setPrepPct(null) }} /> Funding is not approved yet (the position is still added)</label>
          {d.fundingSource !== NOT_YET && <div className="row">
            <label className="inl">Preparedness % <input type="number" min={0} max={100} step={1} value={prep ?? ''} onChange={(e) => setPrepPct(pct(e.target.value))} /></label>
            <label className="inl">Fuels % <input type="number" min={0} max={100} step={1} value={prep === null ? '' : 100 - prep} onChange={(e) => { const f = pct(e.target.value); setPrepPct(f === null ? null : 100 - f) }} /></label>
          </div>}
        </Field>
        )}
        <Field label="Justification memo" wide><textarea rows={4} value={d.justification} onChange={(e) => set('justification', e.target.value)} /></Field>
      </div>
      {fundErr && <div className="err">{fundErr}</div>}
      {a.err && <div className="err">{a.err}</div>}
      <div className="row">
        <button className="btn pri" disabled={a.busy} onClick={async () => { if (d.type === 'Add position' && prep === null && d.fundingSource !== NOT_YET) { setFundErr('Enter the Preparedness and Fuels percentages. They must total 100%.'); return } if (await a.run(() => submitRequest(c.provider, c.areaId, d, { name: c.user.name, email: c.user.email }, existing))) onDone(existing ? 'Request resubmitted.' : 'Request submitted to the PMC.') }}>{existing ? 'Resubmit' : 'Submit'}</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  )
}
