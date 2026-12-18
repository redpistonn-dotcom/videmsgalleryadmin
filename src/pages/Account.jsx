import { useState } from 'react'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { usePageTitle } from '../lib/hooks.js'
import { hasErrors, validatePasswordChange } from '../lib/validators.js'
import { Button, Card, Field, IconButton, PageHeader, UnsavedGuard, useToast } from '../ui/index.jsx'

function PwInput({ value, onChange, auto, ...rest }) {
  const [show, setShow] = useState(false)
  return (
    <div className="pw-wrap">
      <input className="input" type={show ? 'text' : 'password'} autoComplete={auto} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
      <IconButton label={show ? 'Hide password' : 'Show password'} icon={show ? 'eyeOff' : 'eye'} onClick={() => setShow(!show)} aria-pressed={show} />
    </div>
  )
}

export default function Account() {
  usePageTitle('Account')
  const { admin, replaceToken } = useAuth()
  const toast = useToast()
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const dirty = !!(f.currentPassword || f.newPassword || f.confirm)
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    const errs = validatePasswordChange(f)
    setErrors(errs)
    setFormError('')
    if (hasErrors(errs)) return
    setBusy(true)
    try {
      const r = await api.post('/admin/auth/change-password', { currentPassword: f.currentPassword, newPassword: f.newPassword }, { cookie: true })
      replaceToken(r.token)
      setF({ currentPassword: '', newPassword: '', confirm: '' })
      toast.success('Password changed. Other signed-in devices have been signed out.')
    } catch (err) {
      if (err.code === 'INVALID_CREDENTIALS') setErrors({ currentPassword: 'Current password is incorrect' })
      else if (Object.keys(err.fieldErrors).length) setErrors({ newPassword: err.fieldErrors.newPassword || err.fieldErrors.currentPassword })
      else setFormError(err.message)
    } finally { setBusy(false) }
  }

  return (
    <>
      <UnsavedGuard dirty={dirty && !busy} />
      <PageHeader title="Account" subtitle="Your sign-in details and password." />
      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <Card title="Profile">
          <dl className="kv">
            <dt>Name</dt><dd>{admin?.name}</dd>
            <dt>Email</dt><dd>{admin?.email}</dd>
            <dt>Role</dt><dd style={{ textTransform: 'capitalize' }}>{admin?.role}</dd>
          </dl>
          <p className="muted" style={{ marginTop: 14, fontSize: 13 }}>Your role decides what you can change. Owners and admins manage the catalogue, coupons, delivery, settings and imports; staff can view everything, update orders and adjust stock.</p>
        </Card>
        <Card title="Change password">
          <form onSubmit={submit} noValidate className="stack">
            {formError ? <div className="form-error" role="alert">{formError}</div> : null}
            <Field label="Current password" error={errors.currentPassword} required><PwInput auto="current-password" value={f.currentPassword} onChange={set('currentPassword')} /></Field>
            <Field label="New password" error={errors.newPassword} hint="At least 12 characters. A long passphrase works well." required><PwInput auto="new-password" value={f.newPassword} onChange={set('newPassword')} /></Field>
            <Field label="Confirm new password" error={errors.confirm} required><PwInput auto="new-password" value={f.confirm} onChange={set('confirm')} /></Field>
            <div className="form-actions"><Button type="submit" variant="primary" loading={busy}>Change password</Button></div>
          </form>
        </Card>
      </div>
    </>
  )
}
