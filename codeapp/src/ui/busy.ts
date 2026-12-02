import { useSyncExternalStore } from 'react'

// One counter for everything the app is waiting on. The loading screen shows while it is above zero.
let count = 0
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

/** Call when work starts. Call the function it returns when the work ends. */
export function begin(): () => void {
  count++; emit()
  let done = false
  return () => { if (!done) { done = true; count = Math.max(0, count - 1); emit() } }
}
export function useBusy(): boolean {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => count > 0)
}

/** Wraps a data provider so every call that returns a promise counts as work in progress. */
export function trackProvider<T extends object>(p: T): T {
  return new Proxy(p, {
    get(target, key, recv) {
      const v = Reflect.get(target, key, recv)
      if (typeof v !== 'function') return v
      return (...args: unknown[]) => {
        const out = v.apply(target, args)
        if (out && typeof (out as Promise<unknown>).then === 'function') { const end = begin(); (out as Promise<unknown>).then(end, end) }
        return out
      }
    },
  })
}
