import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Area, Detail, HiringAction, Person, Position, RoleAssignment, Unit } from './data/types'
import type { DataProvider } from './data/provider'
import { createSampleProvider } from './data/sampleProvider'
import { createDataverseProvider } from './data/dataverseProvider'
import { computeAccess } from './data/access'
import { getHostUser } from './host'
import { ENABLED_AREAS, isEnabledArea } from './config'
import OrgChart from './components/OrgChart'
import PositionDrawer from './components/PositionDrawer'
import TableOfOrg from './screens/TableOfOrg'
import PmcRequests from './screens/PmcRequests'
import Incumbents from './screens/Incumbents'
import Vacancies from './screens/Vacancies'
import Approvals from './screens/Approvals'
import Labor from './screens/Labor'
import Roles from './screens/Roles'
import { applyIncumbent, setSupervisor } from './data/services'
import type { Ctx } from './ui/kit'

type Tab = 'chart' | 'toe' | 'vac' | 'appr' | 'labor' | 'pmc' | 'inc' | 'roles'
const TABS: { id: Tab; label: string }[] = [
  { id: 'chart', label: 'Org Chart' },
  { id: 'toe', label: 'Tables of Organization' },
  { id: 'vac', label: 'Vacancies & Hiring' },
  { id: 'appr', label: 'Selection Approvals' },
  { id: 'labor', label: 'Labor Estimate' },
  { id: 'pmc', label: 'PMC Requests' },
  { id: 'inc', label: 'Incumbents' },
  { id: 'roles', label: 'Role Assignments' },
]

// "Preview as" choices, shown only with sample data so every role's view can be tried
const PREVIEWS: { label: string; person: Person; roles: RoleAssignment[] }[] = [
  { label: 'Data administrator, all areas', person: { name: 'Pat Sample', email: 'pat.sample@example.gov' }, roles: [{ role: 'Data administrator', areaId: null, allAreas: true }] },
  { label: 'GW11+ approver', person: { name: 'Dana Whitfield', email: 'dana.whitfield@example.gov' }, roles: [{ role: 'GW11+ approver', areaId: 'area-nr', allAreas: false }] },
  { label: 'GS/GW 10- approver', person: { name: 'Priya Nandakumar', email: 'priya.nandakumar@example.gov' }, roles: [{ role: 'GS/GW 10- approver', areaId: 'area-nr', allAreas: false }] },
  { label: 'PMC member', person: { name: 'Riley Quinn', email: 'riley.quinn@example.gov' }, roles: [{ role: 'PMC member', areaId: 'area-nr', allAreas: false }] },
  { label: 'Approver + PMC member + Budget (several roles)', person: { name: 'Jordan Ellis', email: 'jordan.ellis@example.gov' }, roles: [{ role: 'GW11+ approver', areaId: 'area-nr', allAreas: false }, { role: 'PMC member', areaId: 'area-nr', allAreas: false }, { role: 'Budget', areaId: 'area-nr', allAreas: false }] },
  { label: 'Supervisor (Unit Fire Chief)', person: { name: 'Colby Reyes', email: 'colby.reyes@example.gov' }, roles: [] },
  { label: 'Employee, no role', person: { name: 'Taylor Brooks', email: 'taylor.brooks@example.gov' }, roles: [] },
]

export default function App() {
  const [host, setHost] = useState<Person | null | undefined>(undefined)
  const [preview, setPreview] = useState(0)
  const [tab, setTab] = useState<Tab>('chart')
  const [areas, setAreas] = useState<Area[]>([])
  const [areaId, setAreaId] = useState('')
  const [units, setUnits] = useState<Unit[]>([])
  const [positions, setPositions] = useState<Position[]>([])
  const [details, setDetails] = useState<Detail[]>([])
  const [hiring, setHiring] = useState<HiringAction[]>([])
  const [allForMe, setAllForMe] = useState<Position[]>([])
  const [allRoles, setRoles] = useState<RoleAssignment[]>([])
  const [roleKey, setRoleKey] = useState('all')   // which of the user's roles they are acting as
  const [selectedId, setSelectedId] = useState<string | null>(null)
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
    createDataverseProvider(host).then((p) => { if (live) setDv(p) }).catch((e) => { if (live) { setLoadError(String(e?.message ?? e)); setDv(null) } })
    return () => { live = false }
  }, [host])

  const provider: DataProvider = useMemo(
    () => dv ?? createSampleProvider(user, host ? [{ role: 'Data administrator', areaId: null, allAreas: true }] : PREVIEWS[preview].roles),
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
        const shown = a.filter(isEnabledArea)
        if (a.length && !shown.length) setLoadError(`No geographic area matches ${ENABLED_AREAS.join(', ')} (see src/config.ts). Showing all areas.`)
        setAreas(shown.length ? shown : a); setRoles(roles); setSetupMode(setup); setAreaId((cur) => cur || (shown.length ? shown : a)[0]?.id || '')
      } catch (e) { if (live) setLoadError(String((e as Error)?.message ?? e)) }
    })()
    return () => { live = false }
  }, [provider, ready, blocked, user.email])

  const load = useCallback(async () => {
    if (!areaId) return
    try {
      const [p, u, d, h] = await Promise.all([provider.listPositions(areaId), provider.listUnits(areaId), provider.listDetails(areaId), provider.listHiringActions(areaId)])
      setPositions(p); setUnits(u); setDetails(d); setHiring(h); setAllForMe(p); setLoadError('')
    } catch (e) { setLoadError(String((e as Error)?.message ?? e)) }
  }, [provider, areaId])
  useEffect(() => { load() }, [load])

  const mine = useMemo(() => allForMe.filter((p) => p.incumbentEmail === user.email), [allForMe, user.email])
  // Acting as one chosen role, or as all of the user's roles together
  const roleKeyOf = (r: RoleAssignment) => `${r.role}|${r.areaId ?? ''}|${r.allAreas ? 1 : 0}`
  const roles = useMemo(() => (roleKey === 'all' ? allRoles : allRoles.filter((r) => roleKeyOf(r) === roleKey)), [allRoles, roleKey])
  const roleLabel = (r: RoleAssignment) => `${r.role} (${r.allAreas ? 'all areas' : areas.find((a) => a.id === r.areaId)?.name ?? 'one area'})`
  useEffect(() => { if (roleKey !== 'all' && !allRoles.some((r) => roleKeyOf(r) === roleKey)) setRoleKey('all') }, [allRoles, roleKey])
  const access = useMemo(() => computeAccess(roles, mine, allForMe), [roles, mine, allForMe])
  const selected = positions.find((p) => p.id === selectedId) ?? null

  async function setIncumbent(p: Position, name: string | null, email: string) {
    const updated = await applyIncumbent(provider, p, name ? { name, email } : null, { name: user.name, email: user.email })
    setPositions((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
    setNotice(name ? `${p.positionId} is now filled by ${name}.` : `${p.positionId} is now vacant.`)
    setTimeout(() => setNotice(''), 5000)
  }

  async function changeSupervisor(p: Position, supervisorId: string | null) {
    await setSupervisor(provider, p, supervisorId, positions)
    await load()
    const boss = positions.find((x) => x.id === supervisorId)
    notify(boss ? `${p.positionId} now reports to ${boss.positionId} ${boss.title}.` : `${p.positionId} is now a top position.`)
  }

  const notify = useCallback((m: string) => { setNotice(m); setTimeout(() => setNotice(''), 5000) }, [])
  const ctx: Ctx = { provider, areaId, user, access, roles, positions, units, reload: load, notify }
  const showDrawer = (tab === 'chart' || tab === 'toe') && selected

  return (
    <div className="app">
      <header className="top">
        <div className="brand">Workforce Planner</div>
        <nav className="tabs" aria-label="Sections">
          {TABS.filter((t) => t.id !== 'roles' || access.isDA).map((t) => (
            <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </nav>
        <div className="who">
          {access.canSeeAll && areas.length > 1
            ? <select value={areaId} onChange={(e) => { setAreaId(e.target.value); setSelectedId(null) }} aria-label="Geographic area">{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            : <span className="mute">{areas.find((a) => a.id === areaId)?.name} · your area</span>}
          {allRoles.length > 1 && (
            <label className="rolepick">Acting as
              <select value={roleKey} onChange={(e) => { setRoleKey(e.target.value); setSelectedId(null); setTab('chart') }} aria-label="Acting as role">
                <option value="all">All my roles</option>
                {allRoles.map((r) => <option key={roleKeyOf(r)} value={roleKeyOf(r)}>{roleLabel(r)}</option>)}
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
          <label>Preview as <select value={preview} onChange={(e) => { setPreview(Number(e.target.value)); setSelectedId(null); setRoleKey('all') }}>
            {PREVIEWS.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
          </select></label>
        </div>
      )}
      {notice && <div className="toast" role="status">{notice}</div>}
      <main className={'stage' + (showDrawer ? ' with-drawer' : '')}>
        <section className="main">
          {tab === 'chart' && <OrgChart positions={positions} unitNames={[...new Set(positions.map((p) => p.unitName))].sort()} selectedId={selectedId} onSelect={setSelectedId} />}
          {tab === 'toe' && <TableOfOrg {...ctx} details={details} hiring={hiring} selectedId={selectedId} onSelect={setSelectedId} />}
          {tab === 'vac' && <Vacancies {...ctx} />}
          {tab === 'appr' && <Approvals {...ctx} />}
          {tab === 'labor' && <Labor {...ctx} />}
          {tab === 'pmc' && <PmcRequests {...ctx} />}
          {tab === 'inc' && <Incumbents {...ctx} />}
          {tab === 'roles' && access.isDA && <Roles {...ctx} />}
        </section>
        {showDrawer && selected && (
          <PositionDrawer position={selected} all={positions} access={access} onSelect={setSelectedId} onClose={() => setSelectedId(null)} onSetIncumbent={setIncumbent} onSetSupervisor={changeSupervisor} />
        )}
      </main>
    </div>
  )
}
