import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth.jsx'
import { usePageTitle } from '../lib/hooks.js'
import { Button, Field, IconButton, Input } from '../ui/index.jsx'
import GoogleSignIn from '../components/GoogleSignIn.jsx'

const NEUTRAL = 'We could not sign you in. Check your email and password and try again. If this keeps happening, wait a few minutes before retrying.'

export default function Login() {
  usePageTitle('Sign in')
  const { login, isAuthed, ready, notice, clearNotice } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  if (!ready) return <div className="login-page"><p role="status">Checking your admin session...</p></div>
  if (isAuthed) return <Navigate to={loc.state?.from || '/'} replace />

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) errs.email = 'Enter your email address'
    if (!password) errs.password = 'Enter your password'
    setErrors(errs)
    setFormError('')
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      await login(email.trim(), password)
      nav(loc.state?.from || '/', { replace: true })
    } catch (err) {
      // 401 covers wrong password, unknown email, locked and inactive accounts alike: never say which.
      setFormError(err.code === 'RATE_LIMITED' || err.code === 'NETWORK' ? err.message : NEUTRAL)
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <main className="login-card">
        <img className="logo" src={`${import.meta.env.BASE_URL}logo-mark.png`} alt="" width="64" height="64" />
        <h1>Videm's Gallery</h1>
        <p className="sub">Admin sign in</p>
        {notice ? <div className="callout warn" role="status" style={{ marginBottom: 16 }}>{notice}</div> : null}
        <GoogleSignIn onComplete={() => nav(loc.state?.from || '/', { replace: true })} />
        <form onSubmit={submit} noValidate className="stack" style={{ gap: 16 }}>
          {formError ? <div className="form-error" role="alert">{formError}</div> : null}
          <Field label="Email" error={errors.email}>
            <Input type="email" name="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); clearNotice() }} autoFocus />
          </Field>
          <Field label="Password" error={errors.password}>
            <PasswordInput value={password} onChange={(v) => { setPassword(v); clearNotice() }} show={show} setShow={setShow} />
          </Field>
          <Button type="submit" variant="primary" loading={busy} className="btn-block">Sign in</Button>
        </form>
        <p className="muted" style={{ marginTop: 18, fontSize: 12.5, textAlign: 'center' }}>Staff accounts are created by the shop owner. Your session stays signed in for up to 7 days unless you sign out.</p>
      </main>
    </div>
  )
}

// The Field wrapper injects id/aria props into its single child, so this component forwards them to the <input>.
function PasswordInput({ value, onChange, show, setShow, ...rest }) {
  return (
    <div className="pw-wrap">
      <input className="input" name="password" type={show ? 'text' : 'password'} autoComplete="current-password" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
      <IconButton label={show ? 'Hide password' : 'Show password'} icon={show ? 'eyeOff' : 'eye'} onClick={() => setShow(!show)} aria-pressed={show} />
    </div>
  )
}
