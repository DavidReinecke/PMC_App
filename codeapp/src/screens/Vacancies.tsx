import { approvesGrade, approverRoleFor } from '@/data/access'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PERSON_REQUEST_TYPES, PRIORITIES, type FundingStatus, type HiringAction, type HiringEvent, type Priority, type PositionRequest, type SelectionStep, type Stage } from '@/data/types'
import { ADVANCE_STAGES, PRIORITY_RANK, SELECTION_STAGES, addHiringNote, cancelAnnouncement, effectivePriority, canWorkAction, groupLabel, isRequestOwner, recordDetail, requestForAction, returnedStep, setApprovedPriority, setEntryOnDuty, setPostStage, completeOnboarding, isOnboardingDone, enterOnDuty, isOnboarded, PRE_STAGES, POST_STAGES, POST_SETTABLE, setFunding, setStage, submitSelection, today } from '@/data/services'
import { displayTitle } from '@/data/titles'
import { Field, Modal, PriorityTag, Tag, daysSince, fmtDate, useAction, useLoad, type Ctx } from '@/ui/kit'

export const STAGE_TONE: Record<Stage, 'info' | 'warn' | 'ok' | 'mute'> = {
  Draft: 'mute', 'PMC review': 'mute', 'Cleared to advertise': 'info', Announced: 'info', 'Certificate issued': 'info',
  Interviews: 'warn', 'Selection approval': 'warn', 'Selection approved': 'ok', 'Final offer letter sent': 'info', 'Offer accepted': 'ok', 'EOD date set': 'ok', 'Onboarding complete': 'mute', Cancelled: 'mute',
}

function Recruitment(c: Ctx) {
  const { data, reload } = useLoad(async () => {
    const [h, d, s] = await Promise.all([c.provider.listHiringActions(c.areaId), c.provider.listDetails(c.areaId), c.provider.listSteps(c.areaId)])
    return { h, d, s }
  }, [c.areaId, c.positions], { h: [] as HiringAction[], d: [], s: [] as SelectionStep[] })
  const { data: reqs } = useLoad(() => c.provider.listRequests(c.areaId), [c.areaId, c.positions], [] as PositionRequest[])
  const isMine = (h: HiringAction) => { const r = requestForAction(h, reqs); return c.roles.length === 0 && !!r && isRequestOwner(r, c.user.email) }
  const [scope, setScope] = useState<'all' | 'mine'>('all')
  const scopeSet = useRef(false)
  const [q, setQ] = useState('')
  const [stage, setStageFilter] = useState('All stages')
  const [prio, setPrio] = useState('All priorities')
  const [selId, setSelId] = useState<string | null>(null)
  const pos = (id: string) => c.positions.find((p) => p.id === id)
  const myCount = data.h.filter(isMine).length
  const returnedMine = data.h.filter((h) => isMine(h) && returnedStep(h, data.s))
  const readyMine = data.h.filter((h) => isMine(h) && SELECTION_STAGES.includes(h.stage) && !returnedStep(h, data.s))
  // People who are requestors on something start on their own actions
  useEffect(() => { if (!scopeSet.current && data.h.length && reqs.length) { scopeSet.current = true; if (myCount > 0 && !c.roles.some((r) => r.role === 'Data administrator')) setScope('mine') } }, [data.h, reqs]) // eslint-disable-line react-hooks/exhaustive-deps
  const dutyOptions = useMemo(() => [...new Set(data.h.map((h) => h.dutyLocation?.trim()).filter(Boolean) as string[])].sort(), [data.h])
  const rows = useMemo(() => data.h.filter((h) => {
    const p = pos(h.positionId)
    return (scope === 'all' || isMine(h)) && (stage === 'All stages' ? PRE_STAGES.includes(h.stage) : h.stage === stage) && (prio === 'All priorities' || effectivePriority(h) === prio) && (!q || `${h.actionId} ${p?.positionId ?? ""} ${p?.title} ${p?.customTitle ?? ''} ${p?.unitName} ${h.candidate}`.toLowerCase().includes(q.toLowerCase()))
  }).sort((a, b) => (PRIORITY_RANK[effectivePriority(a) ?? 'Low'] - PRIORITY_RANK[effectivePriority(b) ?? 'Low']) || (pos(a.positionId)?.vacantSince ?? '').localeCompare(pos(b.positionId)?.vacantSince ?? '')), [data.h, q, stage, prio, c.positions]) // eslint-disable-line react-hooks/exhaustive-deps
  const sel = data.h.find((h) => h.id === selId) ?? null
  const detailedIn = (positionId: string) => data.d.filter((d) => d.homePositionId === positionId).map((d) => pos(d.detailedToId)?.incumbent).filter(Boolean)
  const withoutAction = c.positions.filter((p) => p.status === 'Vacant' && !data.h.some((h) => h.positionId === p.id && h.stage !== 'Cancelled'))
  async function changed(msg: string) { await reload(); await c.reload(); c.notify(msg) }

  return (
    <div className="page">
      <div className="filters">
        <input className="search" placeholder="Search action, position, unit or candidate" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={stage} onChange={(e) => setStageFilter(e.target.value)}>{['All stages', 'Cleared to advertise', 'Announced', 'Certificate issued', 'Interviews', 'Selection approval', 'Cancelled'].map((s) => <option key={s}>{s}</option>)}</select>
        <select value={prio} onChange={(e) => setPrio(e.target.value)}>{['All priorities', ...PRIORITIES].map((s) => <option key={s}>{s}</option>)}</select>
        <div className="seg" role="group" aria-label="Whose actions"><button className={scope === 'mine' ? 'on' : ''} onClick={() => setScope('mine')}>My requests ({myCount})</button><button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>All</button></div>
        <span className="mute">{rows.length} hiring actions · {withoutAction.length} vacancies not yet cleared</span>
      </div>
      {returnedMine.length > 0 && <div className="banner"><span><b>{returnedMine.length}</b> of your selection{returnedMine.length > 1 ? 's were' : ' was'} returned for changes. Open {returnedMine.length > 1 ? 'one' : 'it'} to change the incentives, make a new selection or cancel the announcement.</span>{scope !== 'mine' && <button className="btn small" onClick={() => setScope('mine')}>Show my requests</button>}</div>}
      {readyMine.length > 0 && <div className="banner"><span><b>{readyMine.length}</b> of your hiring action{readyMine.length > 1 ? 's are' : ' is'} ready for a selection. Open {readyMine.length > 1 ? 'one' : 'it'} and use <b>Make your selection</b>.</span>{scope !== 'mine' && <button className="btn small" onClick={() => setScope('mine')}>Show my requests</button>}</div>}
      <div className="tablewrap">
        <table>
          <thead><tr><th>Priority</th><th>Action</th><th>Position</th><th>Unit</th><th>Grade</th><th>Requestor</th><th>Stage</th><th>Candidate</th><th>Vacant</th><th>Funding</th><th>Detail</th></tr></thead>
          <tbody>
            {rows.map((h) => { const p = pos(h.positionId); const dt = detailedIn(h.positionId); return (
              <tr key={h.id} tabIndex={0} className={selId === h.id ? 'sel' : ''} onClick={() => setSelId(h.id)} onKeyDown={(e) => e.key === 'Enter' && setSelId(h.id)}>
                <td><PriorityTag approved={h.approvedPriority} requested={h.requestedPriority} /></td><td className="mono">{h.actionId}</td><td>{p ? <>{displayTitle(p)}<div className="mute small mono">{p.positionId}</div></> : ''}</td><td>{p?.unitName}</td><td>{p ? `${p.payPlan}-${p.grade}` : ''}</td><td>{requestForAction(h, reqs)?.requestedBy ?? '—'}</td>
                <td><Tag tone={STAGE_TONE[h.stage]}>{h.stage}</Tag>{returnedStep(h, data.s) ? <> <Tag tone="bad">{isMine(h) ? 'Returned to you' : 'Returned'}</Tag></> : isMine(h) && SELECTION_STAGES.includes(h.stage) && <> <Tag tone="warn">Your selection</Tag></>}</td><td>{h.candidate || '—'}</td>
                <td>{p?.status === 'Vacant' ? `${daysSince(p.vacantSince)} d` : '—'}</td><td>{p?.status === 'Vacant' ? p.fundingStatus : '—'}</td>
                <td>{dt.length ? <Tag tone="info">Detailed in: {dt.join(', ')}</Tag> : ''}</td>
              </tr>) })}
            {!rows.length && <tr><td colSpan={11} className="empty">{scope === 'mine' ? 'None of your requests has a hiring action yet. Switch to All to see everyone\'s.' : 'No hiring actions yet. Clear a PMC request to open one.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {sel && pos(sel.positionId) && <ActionModal c={c} h={sel} steps={data.s.filter((x) => x.actionId === sel.id)} dutyOptions={dutyOptions} details={data.d.filter((d) => d.homePositionId === sel.positionId)} onClose={() => setSelId(null)} onChanged={changed} />}
    </div>
  )
}

const PRE_FLOW: Stage[] = ['Cleared to advertise', 'Announced', 'Certificate issued', 'Interviews', 'Selection approval']
const POST_FLOW: Stage[] = ['Selection approved', 'Final offer letter sent', 'Offer accepted', 'EOD date set', 'Onboarding complete']
const noteLines = (t?: string) => (t ?? '').split('\n').map((x) => x.trim()).filter(Boolean)

function ActionModal({ c, h, steps, details, dutyOptions, onClose, onChanged }: { c: Ctx; h: HiringAction; steps: SelectionStep[]; details: { id: string; detailedToId: string }[]; dutyOptions: string[]; onClose: () => void; onChanged: (m: string) => Promise<void> }) {
  const p = c.positions.find((x) => x.id === h.positionId)!
  const actor = { name: c.user.name, email: c.user.email }
  const a = useAction()
  const [stage, setStageV] = useState<Stage>(h.stage)
  const [cand, setCand] = useState(h.candidate); const [grade, setGrade] = useState(h.proposedGrade || `${p.payPlan}-${p.grade} Step 1`)
  const [duty, setDuty] = useState(h.dutyLocation ?? '')
  const [incMode, setIncMode] = useState<'' | 'none' | 'yes'>(h.incentives ? (h.incentives === 'None' ? 'none' : 'yes') : '')
  const [incText, setIncText] = useState(h.incentives && h.incentives !== 'None' ? h.incentives : '')
  const [path, setPath] = useState<'' | 'incentives' | 'new' | 'cancel'>('')
  const [cancelWhy, setCancelWhy] = useState('')
  const [note, setNote] = useState('')
  const [eod, setEod] = useState(h.entryOnDuty ?? today())
  const [detTo, setDetTo] = useState('')
  const [candEmail, setCandEmail] = useState('')
  const { data: reqs, loading } = useLoad(() => c.provider.listRequests(c.areaId), [c.areaId], [] as PositionRequest[])
  const editable = !loading && canWorkAction(h, reqs, c.user.email, c.roles)
  const owner = requestForAction(h, reqs)
  const { data: history } = useLoad(() => c.provider.listEventsFor(h.areaId, [h.actionId, owner?.requestId ?? ''].filter(Boolean)), [h.id, h.stage, h.notes, h.entryOnDuty, h.approvedPriority, h.candidate, owner?.requestId, loading], [] as HiringEvent[])
  // A detail or reassignment request already names the person and their email
  useEffect(() => { if (owner?.personEmail && !candEmail) setCandEmail(owner.personEmail) }, [owner?.personEmail]) // eslint-disable-line react-hooks/exhaustive-deps
  const boss = c.positions.find((x) => x.id === p.supervisorId)
  const advance = ADVANCE_STAGES.includes(h.stage)
  const canSelect = SELECTION_STAGES.includes(h.stage)
  const returned = returnedStep(h, steps)
  const incentives = incMode === 'none' ? 'None' : incMode === 'yes' ? incText.trim() : ''
  const FLOW = POST_STAGES.includes(h.stage) ? POST_FLOW : PRE_FLOW
  const at = FLOW.indexOf(h.stage)
  const onboarded = isOnboarded(h, p)
  const notes = noteLines(h.notes)
  const choose = (v: 'incentives' | 'new' | 'cancel') => {
    setPath(v)
    if (v === 'new') { setCand(''); setGrade(`${p.payPlan}-${p.grade} Step 1`) } else { setCand(h.candidate); setGrade(h.proposedGrade || `${p.payPlan}-${p.grade} Step 1`) }
  }
  const route = () => a.run(() => submitSelection(c.provider, h, p, cand, grade, duty, incentives, actor, c.roles)).then(async (ok) => { if (ok) { await onChanged(`${h.actionId} routed for approval.`); onClose() } })
  const incentivesEditor = (
    <div className="blk"><h3 className="h3">Hiring incentives promised</h3>
      <div className="row"><label className="inl"><input type="radio" name="inc" checked={incMode === 'none'} onChange={() => setIncMode('none')} /> None promised</label>
        <label className="inl"><input type="radio" name="inc" checked={incMode === 'yes'} onChange={() => setIncMode('yes')} /> Yes, list them</label></div>
      {incMode === 'yes' && <textarea className="inc" aria-label="Incentives promised" placeholder="For example: relocation incentive of 10% of base pay with a 12 month service agreement; student loan repayment" value={incText} onChange={(e) => setIncText(e.target.value)} />}
      <p className="mute small">List anything promised to the selectee that needs approval: relocation, recruitment or retention incentive, student loan repayment, a pay setting above Step 1, and so on.</p>
    </div>)
  const cancelBlock = (
    <div className="blk"><h3 className="h3">Cancel the announcement</h3>
      <p className="mute small">The hiring action is closed and the position stays vacant. You can request it again later.</p>
      <textarea className="inc" aria-label="Reason for cancelling" placeholder="Why is the announcement being cancelled?" value={cancelWhy} onChange={(e) => setCancelWhy(e.target.value)} />
      <div className="row"><button className="btn bad" disabled={a.busy} onClick={async () => { if (!window.confirm(`Cancel ${h.actionId}? The position stays vacant.`)) return; if (await a.run(() => cancelAnnouncement(c.provider, h, cancelWhy, actor, c.roles))) { await onChanged(`${h.actionId} was cancelled.`); onClose() } }}>Cancel the announcement</button></div>
    </div>)

  return (
    <Modal title={`${h.actionId} · ${p.positionId} · ${displayTitle(p)}`} onClose={onClose}>
      {h.stage === 'Cancelled' ? <p><Tag tone="mute">Cancelled</Tag></p> : <div className="stagebar" aria-label="Where this hiring action is">{FLOW.map((f, i) => <span key={f} className={i === at ? 'cur' : i < at ? 'done' : ''}>{i < at ? '✓ ' : ''}{f}</span>)}</div>}
      <dl className="grid">
        <div><dt>Position</dt><dd>{p.positionId} · {p.unitName}</dd></div>
        <div><dt>Grade</dt><dd>{p.payPlan}-{p.grade} · {p.employmentType}</dd></div>
        <div><dt>Stage</dt><dd>{h.stage}</dd></div>
        <div><dt>Reports to</dt><dd>{boss ? displayTitle(boss) : '—'}</dd></div>
        {h.candidate && <div><dt>Selected candidate</dt><dd>{h.candidate} · {h.proposedGrade}</dd></div>}
        {h.dutyLocation && <div><dt>Duty location</dt><dd>{h.dutyLocation}</dd></div>}
        {h.incentives && !POST_STAGES.includes(h.stage) && <div><dt>Hiring incentives promised</dt><dd>{h.incentives}</dd></div>}
        {h.entryOnDuty && <div><dt>Entry on duty</dt><dd>{fmtDate(h.entryOnDuty)}</dd></div>}
      </dl>
      {a.err && <div className="err top">{a.err}</div>}
      <p className="mute small">Requestor: {loading ? 'checking…' : owner ? <>{owner.requestedBy}{owner.backupName ? `, backup ${owner.backupName}` : ''}</> : 'none on file'}.{!loading && !editable && (owner ? ' Only the requestor, their backup or a data administrator can make the selection. Change the requestor from the PMC tab.' : ' No approved request is linked to this position, so only a data administrator can make the selection.')}</p>

      <Approvals owner={owner} steps={steps} />
      <History events={history} />

      {notes.length > 0 && (
        <div className="blk"><h3 className="h3">Notes</h3>
          <ul className="notelist">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </div>)}

      {editable && returned && (
        <div className="workpanel">
          <h3 className="h3">Your selection was returned</h3>
          <p>Returned by <b>{returned.decidedBy}</b> ({groupLabel(returned.group)}), {fmtDate(returned.decidedOn)}: <i>“{returned.comment}”</i></p>
          <p className="mute small">Choose what to do next.</p>
          <div className="choices">
            <label className="inl"><input type="radio" name="path" checked={path === 'incentives'} onChange={() => choose('incentives')} /> Change the incentives for {h.candidate || 'the selectee'}</label>
            <label className="inl"><input type="radio" name="path" checked={path === 'new'} onChange={() => choose('new')} /> Make a new selection</label>
            <label className="inl"><input type="radio" name="path" checked={path === 'cancel'} onChange={() => choose('cancel')} /> Cancel the announcement</label>
          </div>
          {path === 'incentives' && (
            <>
              <div className="formgrid">
                <Field label="Selected candidate"><input value={cand} readOnly /></Field>
                <Field label="Grade and step"><input value={grade} readOnly /></Field>
                <Field label="Duty location (city, state)"><input list="duty-locations" value={duty} onChange={(e) => setDuty(e.target.value)} /></Field>
              </div>
              {incentivesEditor}
              <button className="btn pri" disabled={a.busy} onClick={route}>Resubmit for approval</button>
            </>)}
          {path === 'new' && (
            <>
              <div className="formgrid">
                <Field label="New selected candidate"><input value={cand} onChange={(e) => setCand(e.target.value)} /></Field>
                <Field label="Grade and step (for example GS-12 Step 3)"><input value={grade} onChange={(e) => setGrade(e.target.value)} /></Field>
                <Field label="Duty location (city, state)"><input list="duty-locations" value={duty} placeholder="Billings, MT" onChange={(e) => setDuty(e.target.value)} /></Field>
              </div>
              {incentivesEditor}
              <button className="btn pri" disabled={a.busy} onClick={route}>Route for approval</button>
            </>)}
          {path === 'cancel' && cancelBlock}
          <datalist id="duty-locations">{dutyOptions.map((d) => <option key={d} value={d} />)}</datalist>
        </div>
      )}

      {editable && advance && !returned && (
        <div className="workpanel">
          <h3 className="h3">Make your selection</h3>
          {canSelect ? (
            <>
              <p className="mute small">The selection goes to approval with the duty location and every hiring incentive you promised. Approvers approve only what is listed here.</p>
              <div className="formgrid">
                <Field label="Selected candidate"><input value={cand} onChange={(e) => setCand(e.target.value)} /></Field>
                <Field label="Grade and step (for example GS-12 Step 3)"><input value={grade} onChange={(e) => setGrade(e.target.value)} /></Field>
                <Field label="Duty location (city, state)"><input list="duty-locations" value={duty} placeholder="Billings, MT" onChange={(e) => setDuty(e.target.value)} /><datalist id="duty-locations">{dutyOptions.map((d) => <option key={d} value={d} />)}</datalist></Field>
              </div>
              {incentivesEditor}
              <button className="btn pri" disabled={a.busy} onClick={route}>Route for approval</button>
            </>
          ) : (
            <p className="mute small">HR moves the announcement along. You can submit your selection once HR sets the stage to <b>Certificate issued</b> or <b>Interviews</b>.</p>
          )}
          <div className="row"><button className="btn small" onClick={() => setPath(path === 'cancel' ? '' : 'cancel')}>{path === 'cancel' ? 'Keep the announcement' : 'Cancel the announcement…'}</button></div>
          {path === 'cancel' && cancelBlock}
        </div>
      )}

      {h.stage === 'Selection approval' && <p className="mute top">Waiting on approvals. Track the steps on the PMC tab, under Selection approvals.</p>}

      {c.access.canStage && h.stage !== 'Cancelled' && (
        <div className="workpanel hr">
          <h3 className="h3">HR</h3>
          {advance && (
            <div className="blk"><h3 className="h3">Stage</h3>
              <div className="row">
                <select value={stage} onChange={(e) => setStageV(e.target.value as Stage)}>{ADVANCE_STAGES.map((s) => <option key={s}>{s}</option>)}</select>
                <button className="btn" disabled={a.busy || stage === h.stage} onClick={async () => { if (await a.run(() => setStage(c.provider, h, stage, actor, c.roles))) await onChanged(`${h.actionId} is now ${stage}.`) }}>Update stage</button>
              </div>
              <p className="mute small">The stage moves to Selection approval by itself when the requestor submits a selection, and on to Selection approved or back to Interviews as approvers decide.</p>
            </div>)}
          <div className="blk"><h3 className="h3">Add a note for the requestor</h3>
            <textarea className="inc" aria-label="HR note" placeholder="For example: certificate of eligibles issued Dec 4; interviews to be completed by Dec 15" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="row"><button className="btn" disabled={a.busy || !note.trim()} onClick={async () => { if (await a.run(() => addHiringNote(c.provider, h, note, actor, c.roles))) { setNote(''); await onChanged('Note added.') } }}>Add note</button></div>
          </div>
          {POST_STAGES.includes(h.stage) && !onboarded && !isOnboardingDone(h) && (
            <>
              {h.stage !== 'EOD date set' && (
                <div className="blk"><h3 className="h3">Stage after selection</h3>
                  <div className="row">
                    <select aria-label="Stage after selection" value={stage} onChange={(e) => setStageV(e.target.value as Stage)}>{POST_SETTABLE.map((s) => <option key={s}>{s}</option>)}</select>
                    <button className="btn" disabled={a.busy || stage === h.stage || !POST_SETTABLE.includes(stage)} onClick={async () => { if (await a.run(() => setPostStage(c.provider, h, stage, actor, c.roles))) await onChanged(`${h.actionId} is now ${stage}.`) }}>Update stage</button>
                  </div>
                </div>)}
              <div className="blk"><h3 className="h3">Entry on duty</h3>
                <div className="formgrid"><Field label="Entry on duty date"><input type="date" value={eod} onChange={(e) => setEod(e.target.value)} /></Field></div>
                <div className="row"><button className="btn pri" disabled={a.busy} onClick={async () => { if (await a.run(() => setEntryOnDuty(c.provider, h, eod, actor, c.roles))) await onChanged(`Entry on duty set for ${fmtDate(eod)}. The stage is now EOD date set.`) }}>{h.entryOnDuty ? 'Change entry on duty date' : 'Set entry on duty date'}</button></div>
                <p className="mute small">Setting the date moves the action to <b>EOD date set</b>. The requestor sees the date.</p>
              </div>
              {h.stage === 'EOD date set' && h.entryOnDuty && h.entryOnDuty <= today() && (
                <div className="blk"><h3 className="h3">Entered on duty</h3>
                  <div className="formgrid"><Field label="Candidate sign-in email"><input value={candEmail} onChange={(e) => setCandEmail(e.target.value)} /></Field></div>
                  <div className="row"><button className="btn pri" disabled={a.busy} onClick={async () => { if (await a.run(() => enterOnDuty(c.provider, h, p, candEmail, actor, c.roles))) { await onChanged(`${p.positionId} is now filled by ${h.candidate}.`); onClose() } }}>Put {h.candidate} on the position</button></div>
                  <p className="mute small">The date has arrived. This fills the position so the person shows on the Table of Organization.</p>
                </div>)}
            </>)}
          {h.stage === 'EOD date set' && (
            <div className="blk"><h3 className="h3">Onboarding</h3>
              <div className="row"><button className="btn pri" disabled={a.busy} onClick={async () => { if (window.confirm(`Mark onboarding complete for ${h.candidate}? ${h.actionId} leaves the Onboarding list and stays in History.`) && await a.run(() => completeOnboarding(c.provider, h, actor, c.roles))) await onChanged(`${h.actionId}: onboarding is complete. It is now in History.`) }}>Mark onboarding complete</button></div>
              <p className="mute small">{onboarded ? `${h.candidate} is on the position. ` : ''}Completing removes this person from the active Onboarding list. They stay in History.</p>
            </div>)}
          {isOnboardingDone(h) && <p className="mute small">Onboarding is complete for {h.candidate}. This action is in History.</p>}
        </div>
      )}

      <div className="blk"><h3 className="h3">Hiring priority</h3>
        <div className="row">
          <span>Requested: <PriorityTag approved={null} requested={h.requestedPriority} plain /></span>
          <select value={h.approvedPriority ?? ''} disabled={!approvesGrade(c.roles, p.grade) || a.busy} onChange={async (e) => { const v = e.target.value as Priority; if (await a.run(() => setApprovedPriority(c.provider, h, p.grade, v, actor, c.roles))) await onChanged(`${h.actionId} priority: ${v}.`) }}>
            <option value="" disabled>Approved: not set</option>{PRIORITIES.map((x) => <option key={x}>{x}</option>)}
          </select>
          {!approvesGrade(c.roles, p.grade) && <span className="mute small">Only the {approverRoleFor(p.grade)} (or a data administrator) sets the approved priority for grade {p.grade}.</span>}
        </div>
        {h.priorityBy && h.approvedPriority && <p className="mute small">Set by {h.priorityBy}.</p>}
      </div>

      {p.status === 'Vacant' && (
        <div className="blk"><h3 className="h3">Funding</h3>
          <div className="row">
            <select value={p.fundingStatus} disabled={!c.access.canFund || a.busy} onChange={async (e) => { const v = e.target.value as FundingStatus; if (await a.run(() => setFunding(c.provider, p, v))) await onChanged(`Funding for ${p.positionId}: ${v}.`) }}>
              {['Approved', 'Pending', 'Not approved'].map((f) => <option key={f}>{f}</option>)}
            </select>
            {!c.access.canFund && <span className="mute small">Only Budget or a data administrator can change funding.</span>}
          </div>
        </div>
      )}

      {p.status === 'Vacant' && c.access.canDetail && (
        <div className="blk"><h3 className="h3">Detail</h3>
          {details.map((d) => <div key={d.id} className="row between"><span>{c.positions.find((x) => x.id === d.detailedToId)?.incumbent || d.detailedToId} is detailed in</span>
            <button className="btn small" disabled={a.busy} onClick={async () => { if (await a.run(() => c.provider.deleteDetail(d.id))) await onChanged('Detail removed.') }}>Remove</button></div>)}
          <div className="row"><select value={detTo} onChange={(e) => setDetTo(e.target.value)}><option value="">Detail a person in…</option>
            {c.positions.filter((x) => x.status === 'Filled' && x.id !== p.id).map((x) => <option key={x.id} value={x.id}>{x.incumbent} · {x.title}</option>)}</select>
            <button className="btn" disabled={a.busy || !detTo} onClick={async () => { if (await a.run(() => recordDetail(c.provider, p.id, detTo, p.areaId, actor))) { setDetTo(''); await onChanged('Detail recorded.') } }}>Record</button></div>
        </div>
      )}
    </Modal>
  )
}


/** Everything after a selection is approved: offer letter, acceptance, entry on duty. */
function Onboarding(c: Ctx) {
  const { data, reload } = useLoad(async () => {
    const [h, d, st] = await Promise.all([c.provider.listHiringActions(c.areaId), c.provider.listDetails(c.areaId), c.provider.listSteps(c.areaId)])
    return { h, d, st }
  }, [c.areaId, c.positions], { h: [] as HiringAction[], d: [], st: [] as SelectionStep[] })
  const { data: reqs } = useLoad(() => c.provider.listRequests(c.areaId), [c.areaId, c.positions], [] as PositionRequest[])
  const isMine = (h: HiringAction) => { const r = requestForAction(h, reqs); return c.roles.length === 0 && !!r && isRequestOwner(r, c.user.email) }
  const [scope, setScope] = useState<'all' | 'mine'>('all')
  const [q, setQ] = useState('')
  const [stage, setStageFilter] = useState('All stages')
  const [hist, setHist] = useState(false)   // false: people still onboarding. true: History, onboarding marked complete by HR
  const [selId, setSelId] = useState<string | null>(null)
  const pos = (id: string) => c.positions.find((p) => p.id === id)
  const rows = useMemo(() => data.h.filter((h) => {
    const p = pos(h.positionId)
    return POST_STAGES.includes(h.stage) && isOnboardingDone(h) === hist && (scope === 'all' || isMine(h)) && (stage === 'All stages' || h.stage === stage) &&
      (!q || `${h.actionId} ${p?.positionId ?? ""} ${p?.title} ${p?.customTitle ?? ''} ${p?.unitName} ${h.candidate} ${h.dutyLocation ?? ''}`.toLowerCase().includes(q.toLowerCase()))
  }).sort((a, b) => (a.entryOnDuty ?? '9999').localeCompare(b.entryOnDuty ?? '9999') || a.actionId.localeCompare(b.actionId)), [data.h, q, stage, scope, hist, c.positions, reqs]) // eslint-disable-line react-hooks/exhaustive-deps
  const sel = data.h.find((h) => h.id === selId) ?? null
  const needDate = data.h.filter((h) => (h.stage === 'Selection approved' || h.stage === 'Final offer letter sent' || h.stage === 'Offer accepted') && !h.entryOnDuty).length
  const dueIn = data.h.filter((h) => h.stage === 'EOD date set' && h.entryOnDuty && h.entryOnDuty <= today() && !isOnboarded(h, pos(h.positionId))).length
  const isHR = c.access.canStage
  const dutyOptions = useMemo(() => [...new Set(data.h.map((h) => h.dutyLocation?.trim()).filter(Boolean) as string[])].sort(), [data.h])
  const myCount = data.h.filter((h) => POST_STAGES.includes(h.stage) && isMine(h)).length
  async function changed(msg: string) { await reload(); await c.reload(); c.notify(msg) }
  const until = (iso: string | null) => { if (!iso) return ''; const n = Math.round((new Date(iso + 'T00:00:00').getTime() - new Date(today() + 'T00:00:00').getTime()) / 86400000); return n > 0 ? `in ${n} d` : n === 0 ? 'today' : `${-n} d ago` }

  return (
    <div className="page">
      <div className="filters">
        <input className="search" placeholder="Search action, position, unit or selectee" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={stage} onChange={(e) => setStageFilter(e.target.value)} aria-label="Stage">{['All stages', ...(hist ? ['Onboarding complete'] : POST_STAGES.filter((x) => x !== 'Onboarding complete'))].map((s) => <option key={s}>{s}</option>)}</select>
        <div className="seg" role="group" aria-label="Whose actions"><button className={scope === 'mine' ? 'on' : ''} onClick={() => setScope('mine')}>My requests ({myCount})</button><button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>All</button></div>
        <div className="seg" role="group" aria-label="Onboarding view"><button className={!hist ? 'on' : ''} onClick={() => { setHist(false); setStageFilter('All stages') }}>Onboarding</button><button className={hist ? 'on' : ''} onClick={() => { setHist(true); setStageFilter('All stages') }}>History</button></div>
        <span className="mute">{rows.length} {hist ? 'completed' : 'onboarding'}</span>
      </div>
      {isHR && needDate > 0 && <div className="banner"><span><b>{needDate}</b> approved selection{needDate > 1 ? 's have' : ' has'} no entry on duty date yet.</span></div>}
      {isHR && dueIn > 0 && <div className="banner"><span><b>{dueIn}</b> selectee{dueIn > 1 ? 's have' : ' has'} reached the entry on duty date. Open {dueIn > 1 ? 'one' : 'it'} and put the person on the position.</span></div>}
      <div className="tablewrap">
        <table>
          <thead><tr><th>Action</th><th>Position</th><th>Unit</th><th>Grade</th><th>Requestor</th><th>Selectee</th><th>Duty location</th><th>Stage</th><th>Entry on duty</th></tr></thead>
          <tbody>
            {rows.map((h) => { const p = pos(h.positionId); const onb = isOnboarded(h, p); return (
              <tr key={h.id} tabIndex={0} className={selId === h.id ? 'sel' : ''} onClick={() => setSelId(h.id)} onKeyDown={(e) => e.key === 'Enter' && setSelId(h.id)}>
                <td className="mono">{h.actionId}</td><td>{p ? <>{displayTitle(p)}<div className="mute small mono">{p.positionId}</div></> : ''}</td><td>{p?.unitName}</td><td>{p ? `${p.payPlan}-${p.grade}` : ''}</td>
                <td>{requestForAction(h, reqs)?.requestedBy ?? '—'}</td>
                <td>{h.candidate}<div className="mute small">{h.proposedGrade}</div></td><td>{h.dutyLocation || '—'}</td>
                <td><Tag tone={STAGE_TONE[h.stage]}>{h.stage}</Tag>{onb && <> <Tag tone="ok">On duty</Tag></>}{(() => { const t = requestForAction(h, reqs)?.type; return t && PERSON_REQUEST_TYPES.includes(t) ? <div className="mute small">{t}</div> : null })()}</td>
                <td>{h.entryOnDuty ? <>{fmtDate(h.entryOnDuty)}<div className="mute small">{onb ? '' : until(h.entryOnDuty)}</div></> : <span className="mute">Not set</span>}</td>
              </tr>) })}
            {!rows.length && <tr><td colSpan={10} className="empty">{hist ? 'No onboarding has been marked complete yet.' : scope === 'mine' ? 'None of your selections is waiting to onboard. Switch to All to see everyone\'s.' : 'Nobody is onboarding yet. A selection shows here once every approver has approved it.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {sel && pos(sel.positionId) && <ActionModal c={c} h={sel} steps={data.st.filter((x) => x.actionId === sel.id)} dutyOptions={dutyOptions} details={data.d.filter((d) => d.homePositionId === sel.positionId)} onClose={() => setSelId(null)} onChanged={changed} />}
    </div>
  )
}

export default function Vacancies(c: Ctx) {
  const [view, setView] = useState<'recruit' | 'onboard'>('recruit')
  return (
    <div>
      <div className="page" style={{ paddingBottom: 0 }}>
        <div className="seg" role="tablist" aria-label="Hiring phase">
          <button role="tab" aria-selected={view === 'recruit'} className={view === 'recruit' ? 'on' : ''} onClick={() => setView('recruit')}>Recruitment (before selection)</button>
          <button role="tab" aria-selected={view === 'onboard'} className={view === 'onboard' ? 'on' : ''} onClick={() => setView('onboard')}>Onboarding (after selection)</button>
        </div>
      </div>
      {view === 'recruit' ? <Recruitment {...c} /> : <Onboarding {...c} />}
    </div>
  )
}

const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) }

/** Who approved what: the PMC decision on the request, then each selection approval step. */
function Approvals({ owner, steps }: { owner: PositionRequest | undefined; steps: SelectionStep[] }) {
  const decided = [...steps].filter((s) => s.decision === 'Approved' || s.decision === 'Returned').sort((a, b) => a.round - b.round || a.sequence - b.sequence)
  const waiting = [...steps].filter((s) => s.decision === 'Pending' || s.decision === 'Waiting')
  const req = owner && (owner.status === 'Cleared' || owner.status === 'Returned') && owner.decidedBy ? owner : null
  if (!req && !decided.length && !waiting.length) return null
  const maxRound = Math.max(1, ...steps.map((s) => s.round))
  return (
    <div className="blk"><h3 className="h3">Approvals</h3>
      <ul className="notelist">
        {req && <li><b>{req.decidedBy}</b> {req.status === 'Cleared' ? 'approved' : 'returned'} {req.requestId} ({req.type.toLowerCase()}{req.priority && req.type === 'Advertise vacancy' ? `, ${req.priority.toLowerCase()} priority` : ''}){req.decidedOn ? ` on ${fmtDate(req.decidedOn)}` : ''}.{req.pmcComment ? <span className="mute"> “{req.pmcComment.split('\n').pop()}”</span> : null}</li>}
        {decided.map((s) => <li key={s.id}><b>{s.decidedBy || 'An approver'}</b> {s.decision === 'Approved' ? 'approved' : 'returned'} selection step {s.sequence} ({groupLabel(s.group)}){maxRound > 1 ? `, round ${s.round}` : ''}{s.decidedOn ? ` on ${fmtDate(s.decidedOn)}` : ''}.{s.comment ? <span className="mute"> “{s.comment}”</span> : null}</li>)}
        {waiting.filter((s) => s.round === maxRound).map((s) => <li key={s.id} className="mute">Selection step {s.sequence} ({groupLabel(s.group)}): {s.decision === 'Pending' ? 'waiting for an approver' : 'not started'}.</li>)}
      </ul>
    </div>
  )
}

/** Every change recorded for this hiring action and its request, newest first. */
function History({ events }: { events: HiringEvent[] }) {
  if (!events.length) return null
  return (
    <details className="blk"><summary className="h3" style={{ cursor: 'pointer' }}>Update history ({events.length})</summary>
      <ul className="notelist">
        {events.map((e) => <li key={e.id}><span className="mute">{when(e.at)}</span> · {e.summary} <span className="mute">— {e.by || 'unknown'}{e.note ? ` · “${e.note}”` : ''}</span></li>)}
      </ul>
    </details>
  )
}
