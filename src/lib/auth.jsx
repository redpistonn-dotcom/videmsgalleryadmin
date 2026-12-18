import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, clearSession, getSession, restoreSession, setSession, setUnauthorizedHandler, subscribeSession } from './api.js'

const AuthCtx = createContext(null)

/** What each role may do in the UI. The API enforces the same rules (and answers 403); this only avoids offering dead buttons. */
export const ROLE_CAN = {
  owner: { write: true, import: true },
  admin: { write: true, import: true },
  staff: { write: false, import: false },
}

export function AuthProvider({ children }) {
  const [session, setLocal] = useState(getSession())
  const [notice, setNotice] = useState('')
  const [ready, setReady] = useState(false)

  useEffect(() => subscribeSession(setLocal), [])
  useEffect(() => {
    setUnauthorizedHandler((why) => { if (why === 'expired') setNotice('Your session has ended. Please sign in again.') })
  }, [])
  useEffect(() => {
    let active = true
    const hadSession = !!getSession()
    restoreSession().catch((err) => {
      if (!active) return
      if (err.status === 401 && hadSession) setNotice('Your session has ended. Please sign in again.')
      else if (err.code === 'NETWORK') setNotice('We could not reach the server to verify your session. Check your connection and try again.')
      else setNotice('We could not verify your admin session. Please try again.')
    }).finally(() => { if (active) setReady(true) })
    return () => { active = false }
  }, [])

  const login = useCallback(async (email, password) => {
    const r = await api.post('/admin/auth/login', { email, password }, { auth: false, cookie: true })
    setSession({ token: r.token, admin: r.admin })
    setNotice('')
    return r.admin
  }, [])
  const loginWithGoogle = useCallback(async (credential) => {
    const r = await api.post('/admin/auth/google', { credential }, { auth: false, cookie: true })
    setSession({ token: r.token, admin: r.admin })
    setNotice('')
    return r.admin
  }, [])
  const logout = useCallback(async () => {
    clearSession()
    setNotice('')
    try {
      await api.post('/admin/auth/logout', {}, { auth: false, cookie: true, skipRefresh: true })
    } catch {
      setNotice('Signed out in this tab, but the server could not confirm that the saved session was revoked.')
    }
  }, [])
  /** After a password change the API returns a fresh token (older ones stop working). */
  const replaceToken = useCallback((token) => { const s = getSession(); if (s) setSession({ ...s, token }) }, [])

  const admin = session?.admin || null
  const value = useMemo(() => {
    const can = ROLE_CAN[admin?.role] || { write: false, import: false }
    return { admin, role: admin?.role || null, isAuthed: !!session, ready, can, login, loginWithGoogle, logout, replaceToken, notice, clearNotice: () => setNotice('') }
  }, [admin, session, ready, login, loginWithGoogle, logout, replaceToken, notice])
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)
