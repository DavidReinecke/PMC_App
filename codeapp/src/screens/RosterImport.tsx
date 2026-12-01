import { useEffect, useMemo, useState } from 'react'
import type { EmploymentType, PayPlan, Position } from '@/data/types'
import { applyRosterImport, parseRoster, planImport, type ImportResult, type NewAssignment, type ParsedRoster, type RosterPerson } from '@/data/roster'
import { invalidSupervisors, normId } from '@/data/services'
import { rosterPrefix } from '@/config'
import SupervisorPicker, { positionLabel } from '@/components/SupervisorPicker'
import { Tag, useAction, useLoad, type Ctx } from '@/ui/kit'

interface Draft {
  mode: 'create' | 'fill'; fillPositionId: string; title: string; unitId: string
  supervisorId: string | null | undefined      // undefined means not chosen yet. null means a top position.
  payPlan: PayPlan; grade: number; employmentType: EmploymentType
}
const PLANS: PayPlan[] = ['GS', 'GW', 'WG']
const gradeNum = (g: string) => parseInt(g.split('-')[1] ?? '', 10) || 0
const newDraft = (person: RosterPerson, unitId: string): Draft => ({
  mode: 'create', fillPositionId: '', title: person.title, unitId, supervisorId: undefined,
  payPlan: (PLANS as string[]).includes(person.plan) ? (person.plan as PayPlan) : 'WG', grade: gradeNum(person.grade), employmentType: 'Full time',
})
const complete = (d: Draft) => !!d.title.trim() && d.supervisorId !== undefined && (d.mode === 'fill' ? !!d.fillPositionId : !!d.unitId && d.grade > 0)

export default function RosterImport(c: Ctx) {
  const { data: areas } = useLoad(() => c.provider.listAreas(), [], [] as { id: string; code: string; name: string }[])
  const area = areas.find((a) => a.id === c.areaId)
  const [parsed, setParsed] = useState<ParsedRoster | null>(null)
  const [fileName, setFileName] = useState('')
  const [reading, setReading] = useState(false)
  const [readErr, setReadErr] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const a = useAction()

  const plan = useMemo(() => (parsed ? planImport(parsed.people, c.positions, c.units) : null), [parsed, c.positions, c.units])
  const [updOn, setUpdOn] = useState<Set<string>>(new Set())
  const [matchOn, setMatchOn] = useState<Set<string>>(new Set())
  const [typedIds, setTypedIds] = useState<Record<string, string>>({})
  const [vacate, setVacate] = useState<Set<string>>(new Set())
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [open, setOpen] = useState('')
  const [remember, setRemember] = useState(true)
  useEffect(() => {
    if (!plan) return
    setUpdOn(new Set(plan.updates.map((u) => u.position.id)))
    setMatchOn(new Set(plan.matches.filter((m) => m.how === 'email').map((m) => m.position.id)))
    setTypedIds({}); setVacate(new Set()); setOpen('')
    setDrafts(Object.fromEntries(plan.newPeople.map((n) => [n.person.employeeId, newDraft(n.person, n.suggestedUnitId)])))
  }, [plan])

  async function onFile(f: File | undefined) {
    if (!f) return
    setReadErr(''); setParsed(null); setResult(null); setFileName(f.name)
    const code = area?.code ?? (await c.provider.listAreas()).find((x) => x.id === c.areaId)?.code
    if (!code) { setReadErr('This area has no code, so the roster Org codes cannot be matched to it. Add the code (for example NR) to the area.'); return }
    setReading(true)
    try {
      const { default: readXlsxFile } = await import('read-excel-file')
      const rows = (await readXlsxFile(f)) as unknown[][]
      const p = parseRoster(rows, [rosterPrefix(code)])
      if (p.problems.length && !p.people.length) setReadErr(p.problems[0]); else setParsed(p)
    } catch (e) { setReadErr(`The file could not be read as an Excel workbook (.xlsx). ${e instanceof Error ? e.message : ''}`) }
    finally { setReading(false) }
  }

  // People who get an Employee Common Id from a confirmed or typed match leave the "not on the TO" list
  const byRosterId = useMemo(() => new Map((parsed?.people ?? []).map((p) => [normId(p.employeeId), p])), [parsed])
  const idsToSet = useMemo(() => {
    if (!plan) return []
    const out: { position: Position; person: RosterPerson }[] = []
    for (const m of plan.matches) {
      const person = m.person && matchOn.has(m.position.id) ? m.person : !m.person ? byRosterId.get(normId(typedIds[m.position.id] ?? '')) : undefined
      if (person) out.push({ position: m.position, person })
    }
    return out
  }, [plan, matchOn, typedIds, byRosterId])
  const claimed = useMemo(() => new Set(idsToSet.map((x) => normId(x.person.employeeId))), [idsToSet])
  const newList = (plan?.newPeople ?? []).filter((n) => !claimed.has(normId(n.person.employeeId)))
  const ready = newList.filter((n) => drafts[n.person.employeeId] && complete(drafts[n.person.employeeId]))
  const updates = (plan?.updates ?? []).filter((u) => updOn.has(u.position.id))
  const vacList = (plan?.missing ?? []).filter((p) => vacate.has(p.id))
  const total = updates.length + idsToSet.length + vacList.length + ready.length

  const toggle = (set: Set<string>, id: string) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n }
  const setDraft = (id: string, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))

  async function apply() {
    if (!plan) return
    if (!window.confirm(`Apply the roster import?\n\n${updates.length} updated, ${idsToSet.length} Employee Common Ids set, ${ready.length} people added to the TO, ${vacList.length} positions vacated.`)) return
    const assign: NewAssignment[] = ready.map((n) => { const d = drafts[n.person.employeeId]; return { person: n.person, mode: d.mode, fillPositionId: d.fillPositionId, title: d.title, unitId: d.unitId, supervisorId: d.supervisorId ?? null, payPlan: d.payPlan, grade: d.grade, employmentType: d.employmentType } })
    let res: ImportResult | null = null
    const ok = await a.run(async () => { res = await applyRosterImport(c.provider, c.areaId, { updates, ids: idsToSet, vacate: vacList, assign, rememberUnits: remember }, c.positions, c.units, { name: c.user.name, email: c.user.email }, c.roles) })
    if (ok && res) { setResult(res); setParsed(null); setFileName(''); await c.reload(); c.notify('Roster imported.') }
  }

  const vacantPositions = c.positions.filter((p) => p.status === 'Vacant').sort((x, y) => x.positionId.localeCompare(y.positionId))

  return (
    <div className="page">
      <section className="card">
        <div className="ch"><div><h2>Import the weekly roster</h2>
          <div className="mute">Choose the roster workbook (.xlsx). It is read in your browser. Only {area?.name ?? 'this area'} rows are used, and pay, retirement and other personal columns are never read or saved.</div></div></div>
        <div className="row"><input type="file" accept=".xlsx" aria-label="Roster file" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} /></div>
        {reading && <p className="mute">Reading {fileName}…</p>}
        {readErr && <div className="err">{readErr}</div>}
        {parsed && <p className="mute">{fileName}: {parsed.totalRows.toLocaleString()} rows, {parsed.people.length} for this area, {parsed.otherAreaRows.toLocaleString()} for other areas (ignored).{parsed.problems.length ? ` ${parsed.problems.length} problem${parsed.problems.length > 1 ? 's' : ''}: ${parsed.problems.slice(0, 3).join(' ')}` : ''}</p>}
        {result && <div className="banner ok2"><span>Done: {result.updated} updated, {result.idsSet} Employee Common Ids set, {result.added} added, {result.filled} vacant positions filled, {result.vacated} vacated{result.unitsRemembered ? `, ${result.unitsRemembered} unit matches saved` : ''}.</span></div>}
      </section>

      {plan && (
        <>
          {plan.notes.map((n, i) => <div key={i} className="err">{n}</div>)}

          <section className="card">
            <div className="ch"><h2>Updates to people already on the TO <span className="mute">({plan.updates.length})</span></h2><span className="mute small">{plan.unchanged} people are already up to date</span></div>
            {!plan.updates.length ? <p className="mute">Nothing to update.</p> : (
              <div className="tablewrap"><table>
                <thead><tr><th /><th>Position</th><th>Person</th><th>Changes</th></tr></thead>
                <tbody>{plan.updates.map((u) => (
                  <tr key={u.position.id}>
                    <td className="chk"><input type="checkbox" aria-label={`Apply updates for ${u.person.name}`} checked={updOn.has(u.position.id)} onChange={() => setUpdOn(toggle(updOn, u.position.id))} /></td>
                    <td><span className="mono">{u.position.positionId}</span> {u.position.title}</td><td>{u.person.name}<span className="eid">ID {u.person.employeeId}</span></td>
                    <td>{u.changes.map((ch) => <div key={ch.field}><b>{ch.field}</b>: {ch.from ? <>{ch.from} → </> : null}{ch.to}</div>)}</td>
                  </tr>))}</tbody>
              </table></div>)}
          </section>

          {plan.matches.length > 0 && (
            <section className="card">
              <div className="ch"><h2>People on the TO without an Employee Common Id <span className="mute">({plan.matches.length})</span></h2><span className="mute small">Confirm the matches the app found, or type the id</span></div>
              <div className="tablewrap"><table>
                <thead><tr><th /><th>Position</th><th>On the TO</th><th>Roster match</th></tr></thead>
                <tbody>{plan.matches.map((m) => {
                  const typed = typedIds[m.position.id] ?? ''
                  const found = !m.person && typed ? byRosterId.get(normId(typed)) : undefined
                  return (
                    <tr key={m.position.id}>
                      <td className="chk">{m.person && <input type="checkbox" aria-label={`Confirm ${m.person.name}`} checked={matchOn.has(m.position.id)} onChange={() => setMatchOn(toggle(matchOn, m.position.id))} />}</td>
                      <td><span className="mono">{m.position.positionId}</span> {m.position.title}</td>
                      <td>{m.position.incumbent}<span className="eid">{m.position.incumbentEmail}</span></td>
                      <td>{m.person
                        ? <><b>{m.person.name}</b> <span className="mono">ID {m.person.employeeId}</span> <Tag tone={m.how === 'email' ? 'ok' : 'warn'}>{m.how === 'email' ? 'matched by email' : 'matched by name only'}</Tag><span className="eid">{m.person.orgDesc} · {m.person.grade}</span></>
                        : <><input className="idin" inputMode="numeric" placeholder="Type Employee Common Id" aria-label={`Employee Common Id for ${m.position.positionId}`} value={typed} onChange={(e) => setTypedIds({ ...typedIds, [m.position.id]: e.target.value })} />
                            {typed && (found ? <span className="eid">Roster: {found.name} · {found.orgDesc}</span> : <span className="eid none">That id is not on the roster.</span>)}
                            {!typed && <span className="eid none">No roster match found.</span>}</>}</td>
                    </tr>)
                })}</tbody>
              </table></div>
            </section>
          )}

          <section className="card">
            <div className="ch"><h2>On the roster but not on the TO <span className="mute">({newList.length})</span></h2><span className="mute small">{ready.length} ready · {newList.length - ready.length} left for the next import</span></div>
            {!newList.length ? <p className="mute">Everyone on the roster is on the TO.</p> : (
              <>
                <p className="mute small">For each person, either add a new position or fill a vacant one, then choose who it reports to. People you do not finish are left alone and show up again next time. {remember ? '' : ''}</p>
                <label className="inl"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember which unit each roster Org belongs to</label>
                <div className="tablewrap"><table>
                  <thead><tr><th>Person</th><th>Roster</th><th>Assignment</th><th /></tr></thead>
                  <tbody>{newList.map((n) => {
                    const d = drafts[n.person.employeeId]; if (!d) return null
                    const isOpen = open === n.person.employeeId
                    const boss = d.supervisorId ? c.positions.find((x) => x.id === d.supervisorId) : null
                    const unit = c.units.find((u) => u.id === d.unitId)
                    return [
                      <tr key={n.person.employeeId}>
                        <td>{n.person.name}<span className="eid">ID {n.person.employeeId}</span></td>
                        <td>{n.person.title}<span className="eid">{n.person.orgDesc} · {n.person.grade}</span></td>
                        <td>{complete(d)
                          ? <><Tag tone="ok">Ready</Tag> {d.mode === 'fill' ? `Fill ${c.positions.find((x) => x.id === d.fillPositionId)?.positionId}` : `New position in ${unit?.name}`}<span className="eid">Reports to {boss ? positionLabel(boss) : 'no one (top position)'}</span></>
                          : <Tag tone="warn">Needs assignment</Tag>}</td>
                        <td><button className="btn small" onClick={() => setOpen(isOpen ? '' : n.person.employeeId)}>{isOpen ? 'Close' : 'Assign…'}</button></td>
                      </tr>,
                      isOpen && (
                        <tr key={n.person.employeeId + 'e'}><td colSpan={4}>
                          <div className="formgrid">
                            <label className="field"><span>Position</span><select value={d.mode} onChange={(e) => { const mode = e.target.value as Draft['mode']; setDraft(n.person.employeeId, { mode, fillPositionId: '', supervisorId: undefined }) }}><option value="create">Add a new position</option><option value="fill">Fill an existing vacant position</option></select></label>
                            {d.mode === 'fill'
                              ? <label className="field"><span>Vacant position</span><select value={d.fillPositionId} onChange={(e) => { const v = vacantPositions.find((x) => x.id === e.target.value); setDraft(n.person.employeeId, { fillPositionId: e.target.value, title: v?.title ?? d.title, supervisorId: v ? v.supervisorId : undefined }) }}><option value="">Choose…</option>{vacantPositions.map((v) => <option key={v.id} value={v.id}>{v.positionId} · {v.title} · {v.unitName}</option>)}</select></label>
                              : <>
                                  <label className="field"><span>Title</span><input value={d.title} onChange={(e) => setDraft(n.person.employeeId, { title: e.target.value })} /></label>
                                  <label className="field"><span>Unit</span><select value={d.unitId} onChange={(e) => setDraft(n.person.employeeId, { unitId: e.target.value })}><option value="">Choose…</option>{c.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
                                  <label className="field"><span>Position pay plan</span><select value={d.payPlan} onChange={(e) => setDraft(n.person.employeeId, { payPlan: e.target.value as PayPlan })}>{PLANS.map((p) => <option key={p}>{p}</option>)}</select></label>
                                  <label className="field"><span>Full performance grade</span><input type="number" min={1} max={15} value={d.grade || ''} onChange={(e) => setDraft(n.person.employeeId, { grade: Number(e.target.value) })} /></label>
                                  <label className="field"><span>Employment type</span><select value={d.employmentType} onChange={(e) => setDraft(n.person.employeeId, { employmentType: e.target.value as EmploymentType })}><option>Full time</option><option>Career seasonal</option><option>Seasonal</option></select></label>
                                </>}
                          </div>
                          <div className="whoblk"><b>Reports to</b>: {d.supervisorId === undefined ? <span className="noid">not chosen</span> : d.supervisorId === null ? 'no one (top position)' : (() => { const b = c.positions.find((x) => x.id === d.supervisorId); return b ? positionLabel(b) : '—' })()}
                            <SupervisorPicker positions={c.positions} exclude={d.mode === 'fill' && d.fillPositionId ? invalidSupervisors(c.positions.find((x) => x.id === d.fillPositionId)!, c.positions) : new Set()} onPick={(id) => setDraft(n.person.employeeId, { supervisorId: id })} />
                          </div>
                          {newList.filter((o) => o.person.orgCode === n.person.orgCode && o.person.employeeId !== n.person.employeeId).length > 0 && (
                            <button className="btn small" onClick={() => setDrafts((all) => Object.fromEntries(Object.entries(all).map(([k, v]) => { const o = newList.find((x) => x.person.employeeId === k); return [k, o && o.person.orgCode === n.person.orgCode && v.mode === 'create' && d.mode === 'create' ? { ...v, unitId: d.unitId, supervisorId: d.supervisorId } : v] })))}>
                              Use this unit and supervisor for everyone else in {n.person.orgDesc}</button>)}
                        </td></tr>),
                    ]
                  })}</tbody>
                </table></div>
              </>)}
          </section>

          {plan.missing.length > 0 && (
            <section className="card">
              <div className="ch"><h2>On the TO but not on the roster <span className="mute">({plan.missing.length})</span></h2><span className="mute small">Tick the ones who have left so their positions become vacant</span></div>
              <div className="tablewrap"><table>
                <thead><tr><th>Vacate</th><th>Position</th><th>Incumbent</th></tr></thead>
                <tbody>{plan.missing.map((p) => (
                  <tr key={p.id}><td className="chk"><input type="checkbox" aria-label={`Vacate ${p.positionId}`} checked={vacate.has(p.id)} onChange={() => setVacate(toggle(vacate, p.id))} /></td>
                    <td><span className="mono">{p.positionId}</span> {p.title}</td><td>{p.incumbent}<span className="eid">ID {p.employeeId}</span></td></tr>))}</tbody>
              </table></div>
            </section>
          )}

          <div className="bulkbar">
            <span><b>{total}</b> changes ready: {updates.length} updates, {idsToSet.length} ids set, {ready.length} added, {vacList.length} vacated</span>
            {a.err && <span className="err">{a.err}</span>}
            <button className="btn pri push" disabled={!total || a.busy} onClick={apply}>Apply import</button>
          </div>
        </>
      )}
    </div>
  )
}
