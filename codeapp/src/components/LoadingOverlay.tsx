import { useEffect, useRef, useState } from 'react'
import { useBusy } from '@/ui/busy'
import logo from '@/assets/loading.png'

const SHOW_AFTER = 350   // quick work never flashes the screen
const SHOW_AT_LEAST = 600 // once it appears it stays long enough to read

/** Full-screen "working" cover. It blocks clicks so nothing is submitted twice. */
export default function LoadingOverlay() {
  const busy = useBusy()
  const [visible, setVisible] = useState(false)
  const shownAt = useRef(0)
  useEffect(() => {
    if (busy) {
      if (visible) return
      const t = window.setTimeout(() => { shownAt.current = Date.now(); setVisible(true) }, SHOW_AFTER)
      return () => window.clearTimeout(t)
    }
    if (!visible) return
    const t = window.setTimeout(() => setVisible(false), Math.max(0, SHOW_AT_LEAST - (Date.now() - shownAt.current)))
    return () => window.clearTimeout(t)
  }, [busy, visible])
  if (!visible) return null
  return (
    <div className="loadcover" role="status" aria-live="polite" aria-busy="true">
      <div className="loadbox">
        <div className="loadring"><img src={logo} alt="" width={160} height={160} /></div>
        <div className="loadtext">Working, please wait…</div>
      </div>
    </div>
  )
}
