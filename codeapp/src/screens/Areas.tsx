import { useState } from 'react'
import type { Area, Unit } from '@/data/types'
import { addArea, addUnit, updateArea } from '@/data/services'
import { Field, Modal, Tag, useAction, useLoad, type Ctx } from '@/ui/kit'

/** Data administrators for all areas decide which geographic areas people can choose from. */
export default function Areas(c: Ctx) {
  const { data: areas, reload } = useLoad(() => c.provider.listAreas(), [], [] as Area[])
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Area | null>(null)
  const [unitsFor, setUnitsFor] = useState<Area | null>(null)
  const a = useAction()
  const changed = async (msg: string) => { await reload(); await c.reloadAreas(); c.notify(msg) }
  return (
    <div className="page">
      <div className="filters">
        <span className="mute">{areas.filter((x) => x.enabled !== false).length} of {areas.length} areas available</span>
        <button className="btn pri push" onClick={() => setAdding(true)}>Add an area</button>
      </div>
      <p className="mute small">An area that is turned off disappears from every list and area picker. Its positions and history are kept and come back when you turn it on.</p>
      {a.err && <div className="err">{a.err}</div>}
      <div className="tablewrap"><table>
        <thead><tr><th>Area</th><th>Code</th><th>Status</th><th /></tr></thead>
        <tbody>
          {areas.map((x) => (
            <tr key={x.id}><td>{x.name}</td><td className="mono">{x.code}</td>
              <td><Tag tone={x.enabled === false ? 'mute' : 'ok'}>{x.enabled === false ? 'Off' : 'Available'}</Tag></td>
              <td className="row">
                <button className="btn small" onClick={() => setEditing(x)}>Rename</button>
                <button className="btn small" onClick={() => setUnitsFor(x)}>Units</button>
                <button className="btn small" disabled={a.busy} onClick={async () => { const on = x.enabled === false; if (await a.run(() => updateArea(c.provider, x, { enabled: on }, c.roles))) await changed(`${x.name} is ${on ? 'available' : 'turned off'}.`) }}>{x.enabled === false ? 'Turn on' : 'Turn off'}</button>
              </td></tr>
          ))}
          {!areas.length && <tr><td colSpan={4} className="empty">No areas yet.</td></tr>}
        </tbody>
      </table></div>
      {adding && <AreaForm c={c} onClose={() => setAdding(false)} onDone={async (n) => { setAdding(false); await changed(`${n} was added. Add its units, then assign roles for it.`) }} />}
      {editing && <AreaForm c={c} area={editing} onClose={() => setEditing(null)} onDone={async (n) => { setEditing(null); await changed(`${n} was saved.`) }} />}
      {unitsFor && <UnitsModal c={c} area={unitsFor} onClose={() => setUnitsFor(null)} />}
    </div>
  )
}

function AreaForm({ c, area, onClose, onDone }: { c: Ctx; area?: Area; onClose: () => void; onDone: (name: string) => void }) {
  const [name, setName] = useState(area?.name ?? ''); const [code, setCode] = useState(area?.code ?? '')
  const a = useAction()
  return (
    <Modal title={area ? 'Rename area' : 'Add an area'} onClose={onClose}>
      <div className="formgrid">
        <Field label="Area name" wide><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Great Basin" /></Field>
        <Field label="Area code (2 to 4 letters)"><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="GB" maxLength={4} /></Field>
      </div>
      <p className="mute small">The code starts every org code and position number for the area, for example WF{code || 'GB'} and {code || 'GB'}-YR-001.</p>
      {a.err && <div className="err">{a.err}</div>}
      <div className="row"><button className="btn pri" disabled={a.busy} onClick={async () => { if (await a.run(() => (area ? updateArea(c.provider, area, { name, code }, c.roles) : addArea(c.provider, { name, code }, c.roles)))) onDone(name.trim()) }}>Save</button><button className="btn" onClick={onClose}>Cancel</button></div>
    </Modal>
  )
}

function UnitsModal({ c, area, onClose }: { c: Ctx; area: Area; onClose: () => void }) {
  const { data: units, reload } = useLoad(() => c.provider.listUnits(area.id), [area.id], [] as Unit[])
  const [name, setName] = useState(''); const [code, setCode] = useState('')
  const a = useAction()
  return (
    <Modal title={`Units in ${area.name}`} onClose={onClose}>
      <div className="tablewrap"><table>
        <thead><tr><th>Unit</th><th>Unit code</th></tr></thead>
        <tbody>{units.map((u) => <tr key={u.id}><td>{u.name}</td><td className="mono">{u.code ?? '—'}</td></tr>)}{!units.length && <tr><td colSpan={2} className="empty">No units yet.</td></tr>}</tbody>
      </table></div>
      <div className="formgrid">
        <Field label="New unit name" wide><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Unit code"><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="YR" /></Field>
      </div>
      {a.err && <div className="err">{a.err}</div>}
      <div className="row"><button className="btn pri" disabled={a.busy} onClick={async () => { if (await a.run(() => addUnit(c.provider, { name, code, areaId: area.id }, c.roles))) { setName(''); setCode(''); await reload(); c.notify(`Unit added to ${area.name}.`) } }}>Add unit</button><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  )
}
