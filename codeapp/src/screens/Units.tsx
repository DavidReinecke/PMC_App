import { useState } from 'react'
import type { Unit } from '@/data/types'
import { addUnit, editUnit } from '@/data/services'
import { Field, Modal, useAction, useLoad, type Ctx } from '@/ui/kit'

/** Data administrators manage the units in their own geographic area. */
export default function Units(c: Ctx) {
  const { data: units, reload } = useLoad(() => c.provider.listUnits(c.areaId), [c.areaId], [] as Unit[])
  const [form, setForm] = useState<Unit | 'new' | null>(null)
  const areaName = c.areas.find((x) => x.id === c.areaId)?.name ?? 'this area'
  const count = (u: Unit) => c.positions.filter((p) => p.unitId === u.id).length
  const done = async (msg: string) => { setForm(null); await reload(); await c.reload(); c.notify(msg) }
  return (
    <div className="page">
      <div className="filters">
        <span className="mute">{units.length} units in {areaName}</span>
        <button className="btn pri push" onClick={() => setForm('new')}>Add a unit</button>
      </div>
      <p className="mute small">The unit code is part of every new position number in the unit, for example NR-YR-152. Changing a code does not renumber positions that already exist.</p>
      <div className="tablewrap"><table>
        <thead><tr><th>Unit</th><th>Unit code</th><th>Positions</th><th /></tr></thead>
        <tbody>
          {[...units].sort((a, b) => a.name.localeCompare(b.name)).map((u) => (
            <tr key={u.id}><td>{u.name}</td><td className="mono">{u.code ?? <span className="noid">not set</span>}</td><td>{count(u)}</td><td><button className="btn small" onClick={() => setForm(u)}>Edit</button></td></tr>
          ))}
          {!units.length && <tr><td colSpan={4} className="empty">No units yet.</td></tr>}
        </tbody>
      </table></div>
      {form && <UnitForm c={c} unit={form === 'new' ? undefined : form} onClose={() => setForm(null)} onDone={done} />}
    </div>
  )
}

function UnitForm({ c, unit, onClose, onDone }: { c: Ctx; unit?: Unit; onClose: () => void; onDone: (msg: string) => void }) {
  const [name, setName] = useState(unit?.name ?? ''); const [code, setCode] = useState(unit?.code ?? '')
  const a = useAction()
  return (
    <Modal title={unit ? 'Edit unit' : 'Add a unit'} onClose={onClose}>
      <div className="formgrid">
        <Field label="Unit name" wide><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Unit code (2 to 6 letters or digits)"><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="YR" /></Field>
      </div>
      {a.err && <div className="err">{a.err}</div>}
      <div className="row"><button className="btn pri" disabled={a.busy} onClick={async () => { if (await a.run(() => (unit ? editUnit(c.provider, unit, { name, code }, c.roles) : addUnit(c.provider, { name, code, areaId: c.areaId }, c.roles)))) onDone(unit ? `${name.trim()} was saved.` : `${name.trim()} was added.`) }}>Save</button><button className="btn" onClick={onClose}>Cancel</button></div>
    </Modal>
  )
}
