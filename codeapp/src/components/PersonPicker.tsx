import { useMemo, useState } from 'react'
import { validEmail } from '@/data/services'

export interface PersonOpt { name: string; email: string; note?: string }

/** Search the people who already appear in the app, or type a name and sign-in email for someone new. */
export default function PersonPicker({ people, exclude = [], onPick, onCancel, busy }: {
  people: PersonOpt[]; exclude?: string[]; onPick: (p: { name: string; email: string }) => void; onCancel: () => void; busy?: boolean
}) {
  const [q, setQ] = useState('')
  const [manual, setManual] = useState(false)
  const [name, setName] = useState(''); const [email, setEmail] = useState('')
  const skip = useMemo(() => new Set(exclude.map((e) => e.toLowerCase())), [exclude])
  const rows = useMemo(() => {
    const tokens = q.toLowerCase().split(/\s+/).filter(Boolean)
    return people.filter((p) => !skip.has(p.email.toLowerCase()) && tokens.every((t) => `${p.name} ${p.email} ${p.note ?? ''}`.toLowerCase().includes(t))).slice(0, 30)
  }, [people, q, skip])
  return (
    <div className="picker">
      {!manual ? (
        <>
          <input type="text" autoFocus placeholder="Search by name, email or position…" aria-label="Search for a person" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="picker-list">
            {rows.map((p) => (
              <li key={p.email}><button className="btn small" disabled={busy} onClick={() => onPick({ name: p.name, email: p.email })}>Choose</button>
                <span><b>{p.name}</b> <span className="mute small">{p.email}{p.note ? ` · ${p.note}` : ''}</span></span></li>
            ))}
            {!rows.length && <li className="mute small">No one matches. Use “Someone else” to type their name and email.</li>}
          </ul>
          <div className="row"><button className="btn small" onClick={() => setManual(true)}>Someone else…</button><button className="btn small" onClick={onCancel}>Cancel</button></div>
        </>
      ) : (
        <>
          <div className="formgrid">
            <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field"><span>Sign-in email</span><input value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          </div>
          <div className="row">
            <button className="btn pri small" disabled={busy || !name.trim() || !validEmail(email)} onClick={() => onPick({ name: name.trim(), email: email.trim() })}>Use this person</button>
            <button className="btn small" onClick={() => setManual(false)}>Back to search</button><button className="btn small" onClick={onCancel}>Cancel</button>
          </div>
        </>
      )}
    </div>
  )
}
