import { useState } from 'react'
import type { Ctx } from '@/ui/kit'
import PmcRequests from './PmcRequests'
import Approvals from './Approvals'

/** One screen for the PMC: requests, and the approval steps for selections. */
export default function Pmc(c: Ctx) {
  const [view, setView] = useState<'requests' | 'selections'>('requests')
  return (
    <div className="page">
      <div className="filters">
        <div className="seg">
          <button className={view === 'requests' ? 'on' : ''} onClick={() => setView('requests')}>Requests</button>
          <button className={view === 'selections' ? 'on' : ''} onClick={() => setView('selections')}>Selection approvals</button>
        </div>
      </div>
      {view === 'requests' ? <PmcRequests {...c} /> : <Approvals {...c} />}
    </div>
  )
}
