// One photo for a category or combo: upload (same resize pipeline as product photos), replace, remove, or paste a web address.
// Photos uploaded here but never saved are discarded when the form closes; the server keeps anything still referenced.
import { useEffect, useId, useRef, useState } from 'react'
import { api, imageSrc, uploadWithProgress } from '../lib/api.js'
import { Button, Icon, Input } from './index.jsx'

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif'

export function ImageField({ label = 'Photo', value, onChange, error, hint }) {
  const id = useId()
  const fileRef = useRef(null)
  const uploaded = useRef(new Set())
  const [busy, setBusy] = useState(null) // fraction while uploading
  const [err, setErr] = useState('')
  const [showUrl, setShowUrl] = useState(false)

  useEffect(() => () => {
    // closing the form: discard this session's uploads; ones that were saved are still referenced and stay
    for (const url of uploaded.current) api.del('/admin/media/images', { body: { url } }).catch(() => {})
  }, [])

  const discard = (url) => {
    if (url && uploaded.current.has(url)) { uploaded.current.delete(url); api.del('/admin/media/images', { body: { url } }).catch(() => {}) }
  }

  const pick = async (file) => {
    if (!file) return
    setErr('')
    const form = new FormData()
    form.append('image', file)
    setBusy(0)
    try {
      const r = await uploadWithProgress('/admin/media/images', form, { onProgress: (f) => setBusy(f) })
      uploaded.current.add(r.url)
      discard(value)
      onChange(r.url)
    } catch (e) {
      setErr(e.message || 'The photo could not be uploaded')
    } finally {
      setBusy(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const src = value ? imageSrc(value) : null
  return (
    <div className="field full image-field">
      <label htmlFor={`${id}-file`}>{label}</label>
      <div className="image-field-row">
        {src ? <img className="image-field-preview" src={src} alt="" /> : <div className="image-field-preview ph" aria-hidden="true"><Icon name="image" /></div>}
        <div className="image-field-actions">
          <input id={`${id}-file`} ref={fileRef} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} disabled={busy !== null} />
          <Button icon="upload" loading={busy !== null} onClick={() => fileRef.current?.click()}>{busy !== null ? `Uploading ${Math.round(busy * 100)}%` : value ? 'Replace photo' : 'Upload photo'}</Button>
          {value ? <Button variant="ghost" icon="trash" onClick={() => { discard(value); onChange('') }} disabled={busy !== null}>Remove</Button> : null}
          <button type="button" className="link-btn" onClick={() => setShowUrl((v) => !v)} aria-expanded={showUrl}>{showUrl ? 'Hide web address' : 'Or use a web address'}</button>
        </div>
      </div>
      {showUrl ? <Input aria-label={`${label} web address`} value={value || ''} onChange={(e) => { discard(value); onChange(e.target.value) }} placeholder="https://…" inputMode="url" /> : null}
      <div className="hint">{hint || 'JPEG, PNG, WebP or GIF, up to 15 MB. Resized automatically.'}</div>
      {err || error ? <div className="err" role="alert"><Icon name="alert" size={16} />{err || error}</div> : null}
    </div>
  )
}
