import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

/** Load data. `fetcher(signal)` re-runs when `deps` change; `reload()` re-runs it; stale responses are ignored. */
export function useQuery(fetcher, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const [tick, setTick] = useState(0)
  const fRef = useRef(fetcher)
  fRef.current = fetcher
  useEffect(() => {
    const ctl = new AbortController()
    setState((s) => ({ ...s, loading: true, error: null }))
    Promise.resolve()
      .then(() => fRef.current(ctl.signal))
      .then((data) => { if (!ctl.signal.aborted) setState({ data, error: null, loading: false }) })
      .catch((error) => { if (!ctl.signal.aborted && error?.name !== 'AbortError') setState((s) => ({ data: s.data, error, loading: false })) })
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  const setData = useCallback((updater) => setState((s) => ({ ...s, data: typeof updater === 'function' ? updater(s.data) : updater })), [])
  return { ...state, reload, setData }
}

export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · Videm's Gallery Admin` : "Videm's Gallery Admin"
  }, [title])
}

/** Filter state kept in the URL (shareable, survives refresh). Returns [params object, set(patch)]. */
export function useUrlState(defaults) {
  const [sp, setSp] = useSearchParams()
  const state = {}
  for (const k of Object.keys(defaults)) state[k] = sp.get(k) ?? defaults[k]
  const set = useCallback((patch, { keepPage = false } = {}) => {
    setSp((prev) => {
      const next = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || v === null || v === '' || v === defaults[k]) next.delete(k)
        else next.set(k, String(v))
      }
      if (!keepPage && !('page' in patch)) next.delete('page')
      return next
    }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setSp])
  return [state, set]
}

/** Run an async action with loading + error state. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const run = useCallback(async (fn) => {
    setBusy(true)
    setError(null)
    try { return await fn() } catch (e) { setError(e); throw e } finally { setBusy(false) }
  }, [])
  return { busy, error, run, clearError: () => setError(null) }
}

/** Shallow-dirty tracking for forms: compares current to the saved snapshot. */
export function useDirty(current, saved) {
  return JSON.stringify(current) !== JSON.stringify(saved)
}
