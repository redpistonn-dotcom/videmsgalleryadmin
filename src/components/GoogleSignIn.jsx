import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'

let googleScriptLoad

// Google Identity Services keeps one configuration per page. Initialise it once per client id and send the sign-in
// callback to whichever button is mounted now (initialising on every mount/render makes GSI warn and misbehave).
let gsiClientId = null
let gsiHandler = null
function initGoogle(clientId) {
  if (gsiClientId === clientId) return
  window.google.accounts.id.initialize({ client_id: clientId, auto_select: false, callback: (response) => gsiHandler?.(response) })
  gsiClientId = clientId
}

function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (!googleScriptLoad) {
    googleScriptLoad = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.defer = true
      script.onload = resolve
      script.onerror = () => reject(new Error('Google sign-in could not be loaded. Please try again.'))
      document.head.appendChild(script)
    })
  }
  return googleScriptLoad
}

function messageFor(error) {
  if (error?.status === 401) return 'This Google account is not authorized for admin sign-in. Use an existing active staff account.'
  return error?.message || 'Google sign-in could not be completed. Please try again.'
}

export default function GoogleSignIn({ onComplete }) {
  const { loginWithGoogle } = useAuth()
  const buttonRef = useRef(null)
  const completeRef = useRef(onComplete)
  const busyRef = useRef(false)
  const [clientId, setClientId] = useState('')
  const [setupError, setSetupError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { completeRef.current = onComplete }, [onComplete])

  useEffect(() => {
    let active = true
    api.get('/admin/auth/google/config')
      .then((result) => {
        if (!active) return
        if (result.configured && result.clientId) setClientId(result.clientId)
        else setSetupError('Google sign-in is not configured for admin login.')
      })
      .catch((reason) => { if (active) setSetupError(reason.message || 'Google sign-in is unavailable right now.') })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const button = buttonRef.current
    if (!clientId || !button) return undefined
    let active = true
    loadGoogleScript().then(() => {
      if (!active || !window.google?.accounts?.id) return
      gsiHandler = async (response) => {
          if (!response?.credential || busyRef.current) {
            if (!response?.credential) setError('Google did not return a sign-in credential. Please try again.')
            return
          }
          setError('')
          setBusy(true)
          busyRef.current = true
          try {
            await loginWithGoogle(response.credential)
            completeRef.current?.()
          } catch (reason) {
            setError(messageFor(reason))
          } finally {
            setBusy(false)
            busyRef.current = false
          }
      }
      initGoogle(clientId)
      window.google.accounts.id.renderButton(button, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        logo_alignment: 'left',
        width: Math.min(360, Math.max(200, Math.floor(button.getBoundingClientRect().width || 320))),
      })
    }).catch((reason) => { if (active) setSetupError(reason.message || 'Google sign-in could not be loaded.') })
    return () => {
      active = false
      button.replaceChildren()
    }
  }, [clientId, loginWithGoogle])

  return (
    <section className="admin-google" aria-label="Google admin sign-in">
      {setupError ? <div className="form-error" role="alert">{setupError}</div> : (
        <>
          <div className="admin-google__divider"><span>or continue with</span></div>
          <div className="admin-google__button" ref={buttonRef} aria-busy={busy} />
          {busy ? <p className="admin-google__status" role="status" aria-live="polite"><span className="spinner" aria-hidden="true" /> Signing in securely…</p> : null}
          {error ? <div className="form-error" role="alert">{error}</div> : null}
        </>
      )}
    </section>
  )
}
