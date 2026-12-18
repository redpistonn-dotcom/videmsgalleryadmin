// Shared plumbing for the settings sections: one form per settings key, saved with PUT /admin/settings.
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api.js'
import { hasErrors } from '../../lib/validators.js'
import { serverFieldErrors } from '../../lib/settingsForms.js'
import { Button } from '../../ui/index.jsx'

/** Merge one key of the settings object (the API replaces a key's whole value, so we keep the other fields). */
export async function saveSettingKey(key, current, patch) {
  const r = await api.put('/admin/settings', { settings: { [key]: { ...(current && typeof current === 'object' ? current : {}), ...patch } } })
  return r.settings
}

/**
 * Form state for one settings key. Re-initialises only when that key's saved value changes, so saving one section never
 * wipes unsaved edits in another. Returns everything a section needs to render and save.
 */
export function useKeyForm({ settingKey, value, toForm, toBody, validate, onSaved, onDirty, successText }) {
  const snap = JSON.stringify(value ?? null)
  const initial = useMemo(() => toForm(value), [snap]) // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState(initial)
  const [saved, setSaved] = useState(() => JSON.stringify(initial))
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setF(initial); setSaved(JSON.stringify(initial)); setErrors({}); setFormError('') }, [initial])
  const dirty = JSON.stringify(f) !== saved
  useEffect(() => { onDirty?.(settingKey, dirty) }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (toast) => {
    const errs = validate(f)
    setErrors(errs)
    setFormError('')
    if (hasErrors(errs)) { setFormError('Please fix the highlighted fields.'); focusFirstError(); return false }
    setBusy(true)
    try {
      const r = await api.put('/admin/settings', { settings: { [settingKey]: toBody(f, value) } })
      onSaved(r.settings)
      toast?.success(successText || 'Saved.')
      return true
    } catch (er) {
      const fe = serverFieldErrors(er, settingKey)
      const { form, ...fields } = fe
      setErrors(fields)
      setFormError(Object.keys(fields).length ? 'The server rejected some fields. Check the highlighted ones.' : form || er.message)
      if (Object.keys(fields).length) focusFirstError()
      return false
    } finally { setBusy(false) }
  }
  const discard = () => { setF(initial); setErrors({}); setFormError('') }
  return { f, setF, errors, setErrors, formError, busy, dirty, save, discard }
}

function focusFirstError() {
  setTimeout(() => document.querySelector('[role=tabpanel]:not([hidden]) [aria-invalid=true]')?.focus(), 30)
}

export function SaveBar({ busy, dirty, onSave, onDiscard, label = 'Save changes', canWrite }) {
  if (!canWrite) return <p className="muted" style={{ marginTop: 16 }}>You have view-only access to settings.</p>
  return (
    <div className="sticky-actions">
      <Button variant="primary" loading={busy} disabled={!dirty} onClick={onSave}>{label}</Button>
      {dirty ? <Button onClick={onDiscard} disabled={busy}>Discard changes</Button> : null}
      {dirty ? <span className="unsaved-dot" role="status">Unsaved changes</span> : <span className="muted" style={{ fontSize: 13 }}>All changes saved</span>}
    </div>
  )
}

/** Character counter used in hints: "34/120". */
export const counter = (s, max) => `${String(s || '').length}/${max}`
