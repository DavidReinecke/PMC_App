import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Area, Detail, HiringAction, Person, Position, RoleAssignment, Unit } from './data/types'
import type { DataProvider } from './data/provider'
import { createSampleProvider } from './data/sampleProvider'
import { createDataverseProvider } from './data/dataverseProvider'
import { begin, trackProvider } from './ui/busy'
import { UNASSIGNED } from './data/reporting'
import LoadingOverlay from './components/LoadingOverlay'
import { computeAccess, roleAppliesIn, visibleAreaIds } from './data/access'
import { getHostUser } from './host'
import { rosterPrefix } from './config'
import OrgChart from './components/OrgChart'
import PositionDrawer from './components/PositionDrawer'
import TableOfOrg from './screens/TableOfOrg'
import Pmc from './screens/Pmc'
import RosterImport from './screens/RosterImport'
import Incumbents from './screens/Incumbents'
import Vacancies from './screens/Vacancies'
import Labor from './screens/Labor'
import Roles from './screens/Roles'
import Areas from './screens/Areas'
import Units from './screens/Units'
import { applyIncumbent, selectedPeople, removePosition, setFunding, setCustomTitle, setOrgCode, setSupervisor } from './data/services'
import type { Ctx } from './ui/kit'

type Tab = 'chart' | 'toe' | 'vac' | 'labor' | 'pmc' | 'inc' | 'roster' | 'roles' | 'units' | 'areas'
const TABS: { id: Tab; label: string }[] = [
  { id: 'chart', label: 'Org Chart' },
  { id: 'toe', label: 'Tables of Organization' },
  { id: 'vac', label: 'Vacancies & Hiring' },
  { id: 'labor', label: 'Labor Estimate' },
  { id: 'pmc', label: 'PMC' },
  { id: 'inc', label: 'Incumbents' },
  { id: 'roster', label: 'Roster Import' },
  { id: 'roles', label: 'Role Assignments' },
  { id: 'units', label: 'Units' },
  { id: 'areas', label: 'Areas' },
]

// "Preview as" choices, shown only with sample data so every role's view can be tried
/** The area to open first: the one the person's role is for, else the first area they may see. */
function homeArea(roles: RoleAssignment[], areas: Area[]): string {
  const vis = new Set(visibleAreaIds(roles, areas.map((a) => a.id)))
  return (roles.find((r) => !r.allAreas && r.areaId && vis.has(r.areaId))?.areaId ?? areas.find((a) => vis.has(a.id))?.id) || ''
}

const PREVIEWS: { label: string; person: Person; roles: RoleAssignment[] }[] = [
  { label: 'Data administrator, all areas', person: { name: 'Pat Sample', email: 'pat.sample@example.gov' }, roles: [{ role: 'Data administrator', areaId: null, allAreas: true }] },
  { label: 'GW11+ approver', person: { name: 'Dana Whitfield', email: 'dana.whitfield@example.gov' }, roles: [{ role: 'GW11+ approver', areaId: 'area-nr', allAreas: false }] },
  { label: 'GS/GW 10- approver', person: { name: 'Priya Nandakumar', email: 'priya.nandakumar@example.gov' }, roles: [{ role: 'GS/GW 10- approver', areaId: 'area-nr', allAreas: false }] },
  { label: 'PMC member', person: { name: 'Riley Quinn', email: 'riley.quinn@example.gov' }, roles: [{ role: 'PMC member', areaId: 'area-nr', allAreas: false }] },
  { label: 'Approver + PMC member + Budget (several roles)', person: { name: 'Jordan Ellis', email: 'jordan.ellis@example.gov' }, roles: [{ role: 'GW11+ approver', areaId: 'area-nr', allAreas: false }, { role: 'PMC member', areaId: 'area-nr', allAreas: false }, { role: 'Budget', areaId: 'area-nr', allAreas: false }] },
  { label: 'HR', person: { name: 'Casey Whitmore', email: 'casey.whitmore@example.gov' }, roles: [{ role: 'HR', areaId: 'area-nr', allAreas: false }] },
  { label: 'Requestor (any employee, no role)', person: { name: 'Colby Reyes', email: 'colby.reyes@example.gov' }, roles: [] },
  { label: 'Requestor with a hiring action (Sam Delgado)', person: { name: 'Sam Delgado', email: 'sam.delgado@example.gov' }, roles: [] },
  { label: 'Viewer, all areas (awareness)', person: { name: 'Avery Lane', email: 'avery.lane@example.gov' }, roles: [{ role: 'Viewer', areaId: null, allAreas: true }] },
  { label: 'GW11+ approver, Great Basin only', person: { name: 'Gale Moreno', email: 'gale.moreno@example.gov' }, roles: [{ role: 'GW11+ approver', areaId: 'area-gb', allAreas: false }] },
  { label: 'Data administrator, Great Basin only', person: { name: 'Dee Alvarez', email: 'dee.alvarez@example.gov' }, roles: [{ role: 'Data administrator', areaId: 'area-gb', allAreas: false }] },
  { label: 'Employee, no role', person: { name: 'Taylor Brooks', email: 'taylor.brooks@example.gov' }, roles: [] },
]

export default function App() {
  const [host, setHost] = useState<Person | null | undefined>(undefined)
  const [preview, setPreview] = useState(0)
  const [tab, setTab] = useState<Tab>('chart')
  const [toPreset, setToPreset] = useState<'unassigned' | ''>('')
  const [areas, setAreas] = useState<Area[]>([])
  const [areaId, setAreaId] = useState('')
  const [units, setUnits] = useState<Unit[]>([])
  const [positions, setPositions] = useState<Position[]>([])
  const [details, setDetails] = useState<Detail[]>([])
  const [hiring, setHiring] = useState<HiringAction[]>([])
  const [allRoles, setRoles] = useState<RoleAssignment[]>([])
  const [roleKey, setRoleKey] = useState('')   // which role they are acting as. Empty means their highest role.
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [incPrefill, setIncPrefill] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [dark, setDark] = useState(() => !window.matchMedia?.('(prefers-color-scheme: light)').matches)

  useEffect(() => { getHostUser().then(setHost) }, [])
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light' }, [dark])

  const user = host ?? PREVIEWS[preview].person
  // Hosted in Power Apps the app reads and writes Dataverse. On a laptop, or when src/generated is
  // not there, it runs on sample data.
  const [dv, setDv] = useState<DataProvider | null | undefined>(undefined)
  const [loadError, setLoadError] = useState('')
  const [setupMode, setSetupMode] = useState(false)
  useEffect(() => {
    if (!host) { setDv(host === null ? null : undefined); return }
    let live = true
    const end = begin()
    createDataverseProvider(host).then((p) => { if (live) setDv(p) }).catch((e) => { if (live) { setLoadError(String(e?.message ?? e)); setDv(null) } }).finally(end)
    return () => { live = false; end() }
  }, [host])

  const provider: DataProvider = useMemo(
    () => trackProvider(dv ?? createSampleProvider(user, host ? [{ role: 'Data administrator', areaId: null, allAreas: true }] : PREVIEWS[preview].roles)),
    [dv, user, host, preview],
  )
  const ready = host === null || (host !== undefined && dv !== undefined)
  // Hosted in Power Apps the app must never show sample data as if it were real.
  const blocked = !!host && dv === null

  useEffect(() => {
    if (!ready || blocked) return
    let live = true
    ;(async () => {
      try {
        const [a, r] = await Promise.all([provider.listAreas(), provider.getRoles(user.email)])
        let roles = r
        let setup = false
        // Before anyone has a role, the first person in acts as setup administrator so they can add themselves.
        if (provider.kind === 'dataverse' && r.length === 0) {
          const rows = await provider.listRoleRows(null)
          if (!rows.some((x) => x.status === 'Active')) { roles = [{ role: 'Data administrator', areaId: null, allAreas: true }]; setup = true }
        }
        if (!live) return
        // Only the areas listed in config.ts. If none match, show them all and say so, rather than an empty app.
        // Areas a data administrator for all areas has turned off are left out
        const shown = a.filter((x) => x.enabled !== false)
        setAreas(shown); setRoles(roles); setSetupMode(setup); setAreaId((cur) => cur || homeArea(roles, shown))
      } catch (e) { if (live) setLoadError(String((e as Error)?.message ?? e)) }
    })()
    return () => { live = false }
  }, [provider, ready, blocked, user.email])

  const reloadAreas = useCallback(async () => { setAreas((await provider.listAreas()).filter((x) => x.enabled !== false)) }, [provider])

  const load = useCallback(async () => {
    if (!areaId) return
    try {
      const [p, u, d, h] = await Promise.all([provider.listPositions(areaId), provider.listUnits(areaId), provider.listDetails(areaId), provider.listHiringActions(areaId)])
      setPositions(p); setUnits(u); setDetails(d); setHiring(h); setLoadError('')
    } catch (e) { setLoadError(String((e as Error)?.message ?? e)) }
  }, [provider, areaId])
  useEffect(() => { load() }, [load])

  // Acting as one chosen role, or as all of the user's roles together
  const roleKeyOf = (r: RoleAssignment) => `${r.role}|${r.areaId ?? ''}|${r.allAreas ? 1 : 0}`
  const ROLE_ORDER = ['Data administrator', 'GW11+ approver', 'GS/GW 10- approver', 'Budget', 'HR', 'PMC member', 'Viewer']
  // Only the areas the person's roles cover. A role for one area gives no view of any other area.
  const visibleAreas = useMemo(() => { const ids = new Set(visibleAreaIds(allRoles, areas.map((a) => a.id))); return areas.filter((a) => ids.has(a.id)) }, [allRoles, areas])
  // If the area being viewed is not one this person may see (for example after switching to a person with a one-area role), move to one they may.
  useEffect(() => { if (areaId && visibleAreas.length && !visibleAreas.some((a) => a.id === areaId)) { setAreaId(visibleAreas[0].id); setSelectedId(null) } }, [areaId, visibleAreas])
  // Only the roles that apply in the area being viewed. In another area the person acts as an ordinary requestor or a viewer.
  const sortedRoles = useMemo(() => allRoles.filter((r) => !areaId || roleAppliesIn(r, areaId)).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)), [allRoles, areaId])
  // Everyone is a requestor. "requestor" means acting with no assigned role, to see what an ordinary user sees
  const activeKey = roleKey === 'requestor' || sortedRoles.some((r) => roleKeyOf(r) === roleKey) ? roleKey : sortedRoles[0] ? roleKeyOf(sortedRoles[0]) : 'requestor'
  const roles = useMemo(() => (activeKey === 'requestor' ? [] : sortedRoles.filter((r) => roleKeyOf(r) === activeKey)), [sortedRoles, activeKey])
  const roleLabel = (r: RoleAssignment) => `${r.role} (${r.allAreas ? 'all areas' : areas.find((a) => a.id === r.areaId)?.name ?? 'one area'})`
  const access = useMemo(() => computeAccess(roles), [roles])
  const selected = positions.find((p) => p.id === selectedId) ?? null

  async function setIncumbent(p: Position, name: string | null, email: string, employeeId: string) {
    const updated = await applyIncumbent(provider, p, name ? { name, email, employeeId } : null, { name: user.name, email: user.email })
    setPositions((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
    setNotice(name ? `${p.positionId} is now filled by ${name}.` : `${p.positionId} is now vacant.`)
    setTimeout(() => setNotice(''), 5000)
  }

  async function changeOrgCode(p: Position, code: string) {
    await setOrgCode(provider, p, code, roles)
    await load()
    notify(code ? `${p.positionId} is now in org ${code}.` : `${p.positionId} has no org code.`)
  }

  async function changeFunding(p: Position, v: Position['fundingStatus']) {
    await setFunding(provider, p, v)
    await load()
    notify(`Funding for ${p.positionId}: ${v}.`)
  }

  async function dropPosition(p: Position) {
    await removePosition(provider, p, positions, roles)
    setSelectedId(null)
    await load()
    notify(`${p.positionId} was removed from the organization.`)
  }

  async function changeTitle(p: Position, title: string) {
    await setCustomTitle(provider, p, title, roles)
    await load()
    notify(title.trim() && title.trim() !== p.title ? `${p.positionId} is now titled “${title.trim()}”.` : `${p.positionId} shows its OPM title again.`)
  }

  async function changeSupervisor(p: Position, supervisorId: string | null) {
    await setSupervisor(provider, p, supervisorId, positions)
    await load()
    const boss = positions.find((x) => x.id === supervisorId)
    notify(boss ? `${p.positionId} now reports to ${boss.positionId} ${boss.title}.` : supervisorId === UNASSIGNED ? `${p.positionId} is now unassigned and is left off the org chart.` : `${p.positionId} is now a top position.`)
  }

  const notify = useCallback((m: string) => { setNotice(m); setTimeout(() => setNotice(''), 5000) }, [])
  const ctx: Ctx = { areas, reloadAreas, provider, areaId, user, access, roles, positions, units, reload: load, notify, openPosition: (id) => { setTab('toe'); setSelectedId(id) } }
  const showDrawer = (tab === 'chart' || tab === 'toe') && selected

  return (
    <div className="app">
      <header className="top">
        <div className="brand">Workforce Planner</div>
        <nav className="tabs" aria-label="Sections">
          {TABS.filter((t) => (t.id !== 'roles' && t.id !== 'roster' && t.id !== 'areas' && t.id !== 'units') || (t.id === 'areas' ? access.isDAAll : access.isDA)).map((t) => (
            <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </nav>
        <div className="who">
          {visibleAreas.length > 1 || (allRoles.some((r) => r.allAreas) && visibleAreas.length > 0)
            ? <select value={areaId} onChange={(e) => { setAreaId(e.target.value); setSelectedId(null) }} aria-label="Geographic area">{visibleAreas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            : <span className="mute">{areas.find((a) => a.id === areaId)?.name} · your area</span>}
          {allRoles.length > 0 && (
            <label className="rolepick">Acting as
              <select value={activeKey} onChange={(e) => { setRoleKey(e.target.value); setSelectedId(null); setTab('chart') }} aria-label="Acting as role">
                {sortedRoles.map((r) => <option key={roleKeyOf(r)} value={roleKeyOf(r)}>{roleLabel(r)}</option>)}
                <option value="requestor">Requestor (everyone)</option>
              </select>
            </label>
          )}
          <span className="user">{user.name}</span>
          <button className="btn small" onClick={() => setDark(!dark)} aria-label="Toggle theme">{dark ? 'Light' : 'Dark'}</button>
        </div>
      </header>
      {provider.kind === 'dataverse' && (
        <div className="banner test">
          <span><b>Test version.</b> Changes are saved to Dataverse. Use only information you are comfortable having in the test environment.</span>
        </div>
      )}
      {setupMode && (
        <div className="banner">
          <span><b>Setup.</b> No role assignments exist yet, so you are acting as the data administrator. Open Role Assignments and add yourself (all areas) to keep access.</span>
        </div>
      )}
      {!ready && <div className="banner"><span>Connecting to Dataverse…</span></div>}
      {loadError && <div className="banner err"><span><b>Could not load data.</b> {loadError}</span></div>}
      {blocked && (
        <div className="banner err">
          <span><b>Not connected to Dataverse.</b> The app cannot reach its tables, so it is showing no data. Tell the app owner.{loadError ? '' : ' (src/generated is missing or failed to load.)'}</span>
        </div>
      )}
      {provider.kind === 'sample' && !host && (
        <div className="banner">
          <span><b>Sample data</b> for development on a laptop. Changes are not saved after you reload.</span>
          <label>Preview as <select value={preview} onChange={(e) => { setPreview(Number(e.target.value)); setSelectedId(null); setRoleKey('') }}>
            {PREVIEWS.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
          </select></label>
        </div>
      )}
      {notice && <div className="toast" role="status">{notice}</div>}
      <main className={'stage' + (showDrawer ? ' with-drawer' : '')}>
        <section className="main">
          {tab === 'chart' && <OrgChart positions={positions} unitNames={[...new Set(positions.map((p) => p.unitName))].sort()} selectedId={selectedId} onSelect={setSelectedId} onShowUnassigned={() => { setToPreset('unassigned'); setTab('toe') }} />}
          {tab === 'toe' && <TableOfOrg {...ctx} details={details} hiring={hiring} selectedId={selectedId} onSelect={setSelectedId} preset={toPreset} onPresetUsed={() => setToPreset('')} />}
          {tab === 'vac' && <Vacancies {...ctx} />}
          {tab === 'labor' && <Labor {...ctx} />}
          {tab === 'pmc' && <Pmc {...ctx} />}
          {tab === 'inc' && <Incumbents {...ctx} prefill={incPrefill} onPrefillUsed={() => setIncPrefill(null)} />}
          {tab === 'roles' && access.isDA && <Roles {...ctx} />}
          {tab === 'units' && access.isDA && <Units {...ctx} />}
          {tab === 'areas' && access.isDAAll && <Areas {...ctx} />}
          {tab === 'roster' && access.isDA && <RosterImport {...ctx} />}
        </section>
        {showDrawer && selected && (
          <PositionDrawer orgPrefix={rosterPrefix(areas.find((a) => a.id === areaId)?.code ?? '')} position={selected} all={positions} access={access} onSelect={setSelectedId} onClose={() => setSelectedId(null)} onSetIncumbent={setIncumbent} onSetFunding={access.canFund ? changeFunding : undefined} selectedPerson={selectedPeople(hiring).get(selected.id)} onSetOrgCode={changeOrgCode} onRequestUpdate={access.canRequest ? (p) => { setIncPrefill(p.id); setSelectedId(null); setTab('inc') } : undefined} onSetSupervisor={changeSupervisor} onSetCustomTitle={changeTitle} onRemove={dropPosition} />
        )}
      </main>
      <LoadingOverlay />
    </div>
  )
}
