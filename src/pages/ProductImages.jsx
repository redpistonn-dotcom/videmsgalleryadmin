// Product images: drag-and-drop multi-file upload with per-file progress, reorder (drag or buttons), main image, alt text, delete.
import { useEffect, useRef, useState } from 'react'
import { api, imageSrc, uploadWithProgress } from '../lib/api.js'
import { reorderOps } from '../lib/productForm.js'
import { IMAGE_ACCEPT, MAX_FILES_PER_BATCH, MAX_IMAGE_MB, MAX_IMAGES_PER_PRODUCT, formatBytes, pickVariant, planImageUploads, uploadErrorText } from '../lib/upload.js'
import { Button, Card, ConfirmDialog, EmptyState, Field, Icon, IconButton, Input, useToast } from '../ui/index.jsx'

const CONCURRENCY = 2
const ACTIVE = ['queued', 'uploading', 'processing']
let seq = 0

export default function ProductImages({ product, onProduct, ro }) {
  const toast = useToast()
  const images = product.images || []
  const pid = product.id
  const [busy, setBusy] = useState('')
  const [over, setOver] = useState(false)
  const [queue, setQueue] = useState([])
  const [refused, setRefused] = useState([])
  const [url, setUrl] = useState('')
  const [urlErr, setUrlErr] = useState('')
  const [rm, setRm] = useState(null)
  const [drag, setDrag] = useState(null) // { from, over }
  const [savedAlt, setSavedAlt] = useState(null)
  const fileRef = useRef(null)
  const pending = useRef([])
  const active = useRef(0)
  const ctls = useRef(new Map())
  const run = useRef({ done: 0, failed: 0 })
  const wasActive = useRef(false)

  const patch = (id, p) => setQueue((q) => q.map((x) => (x.id === id ? { ...x, ...p } : x)))
  const queueRef = useRef(queue)
  queueRef.current = queue
  useEffect(() => () => { ctls.current.forEach((c) => c.abort()); queueRef.current.forEach((x) => URL.revokeObjectURL(x.preview)) }, [])

  // One summary toast when a batch settles; finished rows fade out of the list after a moment.
  const isActive = queue.some((x) => ACTIVE.includes(x.status))
  useEffect(() => {
    if (wasActive.current && !isActive) {
      const { done, failed } = run.current
      if (done && !failed) toast.success(`${done} image${done === 1 ? '' : 's'} uploaded.`)
      else if (failed) toast.error(`${failed} image${failed === 1 ? '' : 's'} could not be uploaded${done ? `; ${done} uploaded` : ''}. See the list for details.`)
      run.current = { done: 0, failed: 0 }
      // Parallel uploads can answer out of order; one fresh read makes the gallery match the server.
      if (done) api.get(`/admin/products/${pid}`).then((d) => { if (Array.isArray(d?.images)) onProduct((p) => ({ ...p, images: d.images })) }).catch(() => {})
      const t = setTimeout(() => setQueue((q) => q.filter((x) => { if (x.status === 'done') { URL.revokeObjectURL(x.preview); return false } return true })), 2500)
      wasActive.current = isActive
      return () => clearTimeout(t)
    }
    wasActive.current = isActive
    return undefined
  }, [isActive]) // eslint-disable-line react-hooks/exhaustive-deps

  const uploadOne = async (item) => {
    const ctl = new AbortController()
    ctls.current.set(item.id, ctl)
    patch(item.id, { status: 'uploading', progress: 0, error: '' })
    const form = new FormData()
    form.append('alt', product.name.slice(0, 200))
    form.append('images', item.file, item.name)
    try {
      const r = await uploadWithProgress(`/admin/products/${pid}/images`, form, { signal: ctl.signal, onProgress: (f) => patch(item.id, { progress: f, status: f >= 1 ? 'processing' : 'uploading' }) })
      if (Array.isArray(r?.images)) onProduct((p) => ({ ...p, images: r.images }))
      patch(item.id, { status: 'done', progress: 1 })
      run.current.done++
    } catch (e) {
      if (e?.name === 'AbortError') patch(item.id, { status: 'cancelled' })
      else { patch(item.id, { status: 'error', error: uploadErrorText(e) }); run.current.failed++ }
    } finally { ctls.current.delete(item.id) }
  }
  const pump = () => {
    while (active.current < CONCURRENCY && pending.current.length) {
      const item = pending.current.shift()
      active.current++
      uploadOne(item).finally(() => { active.current--; pump() })
    }
  }
  const addFiles = (fileList) => {
    const files = Array.from(fileList || [])
    if (!files.length) return
    const waiting = queue.filter((x) => ACTIVE.includes(x.status)).map((x) => x.file)
    const { accept, reject } = planImageUploads(files, { existing: images.length, queued: waiting })
    const extra = accept.length > MAX_FILES_PER_BATCH ? accept.splice(MAX_FILES_PER_BATCH) : []
    const refusedNow = [...reject, ...extra.map((f) => ({ name: f.name, reason: `Up to ${MAX_FILES_PER_BATCH} files at a time. Add this one in the next batch.` }))]
    setRefused(refusedNow)
    if (!accept.length) return
    const items = accept.map((file) => ({ id: `u${++seq}`, file, name: file.name, size: file.size, preview: URL.createObjectURL(file), progress: 0, status: 'queued', error: '' }))
    setQueue((q) => [...q.filter((x) => x.status !== 'cancelled'), ...items])
    pending.current.push(...items)
    pump()
  }
  const cancel = (item) => {
    if (item.status === 'queued') { pending.current = pending.current.filter((x) => x.id !== item.id); patch(item.id, { status: 'cancelled' }) }
    else ctls.current.get(item.id)?.abort()
  }
  const dismiss = (item) => { URL.revokeObjectURL(item.preview); setQueue((q) => q.filter((x) => x.id !== item.id)) }
  const retry = (item) => { patch(item.id, { status: 'queued', progress: 0, error: '' }); pending.current.push({ ...item }); pump() }

  const call = async (label, fn) => {
    setBusy(label)
    try { const r = await fn(); if (Array.isArray(r?.images)) onProduct((p) => ({ ...p, images: r.images })); return r } catch (e) { toast.error(e.message); return null } finally { setBusy('') }
  }
  const addUrl = async (e) => {
    e.preventDefault()
    if (!/^https?:\/\/\S+$/i.test(url.trim())) { setUrlErr('Enter a full http:// or https:// image address'); return }
    if (images.length >= MAX_IMAGES_PER_PRODUCT) { setUrlErr(`A product can have at most ${MAX_IMAGES_PER_PRODUCT} images.`); return }
    setUrlErr('')
    const r = await call('Adding…', () => api.post(`/admin/products/${pid}/images/url`, { url: url.trim(), alt: product.name.slice(0, 200) }))
    if (r) { setUrl(''); toast.success(r.copied ? 'Image copied into the shop and added.' : 'Image added.') }
  }
  const setPrimary = async (img) => { const r = await call('Saving…', () => api.patch(`/admin/products/${pid}/images/${img.id}`, { isPrimary: true })); if (r) toast.success('Main image changed.') }
  const move = async (from, to) => {
    const ops = reorderOps(images, from, to)
    if (!ops.length) return
    const before = images
    const next = images.slice(); const [m] = next.splice(from, 1); next.splice(to, 0, m)
    onProduct((p) => ({ ...p, images: next.map((x, i) => ({ ...x, sortOrder: i })) }))
    setBusy('Saving the new order…')
    try {
      let last = null
      for (const op of ops) last = await api.patch(`/admin/products/${pid}/images/${op.id}`, { sortOrder: op.sortOrder })
      if (Array.isArray(last?.images)) onProduct((p) => ({ ...p, images: last.images }))
    } catch (e) { onProduct((p) => ({ ...p, images: before })); toast.error(`The order was not saved: ${e.message}`) } finally { setBusy('') }
  }
  const saveAlt = async (img, alt) => {
    const v = alt.trim()
    if ((img.alt || '') === v) return
    const r = await call('Saving…', () => api.patch(`/admin/products/${pid}/images/${img.id}`, { alt: v || null }))
    if (r) { setSavedAlt(img.id); setTimeout(() => setSavedAlt((s) => (s === img.id ? null : s)), 2200) }
  }
  const remove = async () => {
    const r = await call('Deleting…', () => api.del(`/admin/products/${pid}/images/${rm.id}`))
    setRm(null)
    if (r) toast.success('Image deleted.')
  }

  const left = Math.max(0, MAX_IMAGES_PER_PRODUCT - images.length)
  const firstMovable = images[0]?.isPrimary ? 1 : 0
  const onDrop = (e) => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files) }

  return (
    <div className="stack">
      {!ro ? (
        <Card title="Add images">
          <div className={`dropzone${over ? ' over' : ''}${left ? '' : ' full'}`} onDragOver={(e) => { if (e.dataTransfer.types?.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
            <Icon name="upload" size={28} style={{ margin: '0 auto 8px' }} />
            {left ? <p><b>Drag photos here</b> or</p> : <p><b>This product has the maximum of {MAX_IMAGES_PER_PRODUCT} images.</b> Delete one to add another.</p>}
            <div style={{ marginTop: 10 }} className="row">
              <Button icon="plus" onClick={() => fileRef.current?.click()} disabled={!left}>Choose images</Button>
              <input ref={fileRef} type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} aria-label="Choose image files" />
            </div>
            <p style={{ marginTop: 10, fontSize: 12.5 }}>JPEG, PNG, WebP or GIF · up to {MAX_IMAGE_MB} MB each · {MAX_FILES_PER_BATCH} at a time · {left} of {MAX_IMAGES_PER_PRODUCT} places left. Photos are resized for fast pages and their location data is removed.</p>
          </div>

          {refused.length ? (
            <div className="callout warn" role="alert" style={{ marginTop: 12 }}>
              <div className="row between"><b>{refused.length} file{refused.length === 1 ? ' was' : 's were'} not added</b><button type="button" className="linkbtn" onClick={() => setRefused([])}>Dismiss</button></div>
              <ul className="refused">{refused.map((r, i) => <li key={i}><span className="wrap-anywhere"><b>{r.name}</b>: {r.reason}</span></li>)}</ul>
            </div>
          ) : null}

          {queue.length ? (
            <ul className="upq" aria-label="Uploads">
              {queue.map((x) => (
                <li key={x.id} className={`upq-item ${x.status}`}>
                  <img src={x.preview} alt="" className="upq-thumb" />
                  <div className="upq-main">
                    <div className="row between" style={{ gap: 8, flexWrap: 'nowrap' }}>
                      <span className="truncate"><b>{x.name}</b></span>
                      <span className="muted nowrap" style={{ fontSize: 12.5 }}>{formatBytes(x.size)}</span>
                    </div>
                    <div className="meter" role="progressbar" aria-label={`Upload of ${x.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(x.progress * 100)}><i style={{ width: `${Math.round(x.progress * 100)}%` }} className={x.status === 'processing' ? 'pulse' : undefined} /></div>
                    <div className={`upq-status ${x.status === 'error' ? 'err-text' : x.status === 'done' ? 'ok-text' : 'muted'}`} aria-live="polite">{statusText(x)}</div>
                  </div>
                  <div className="upq-act">
                    {ACTIVE.includes(x.status) ? <IconButton label={`Cancel upload of ${x.name}`} icon="close" onClick={() => cancel(x)} disabled={x.status === 'processing'} /> : null}
                    {x.status === 'error' || x.status === 'cancelled' ? <IconButton label={`Try ${x.name} again`} icon="refresh" onClick={() => retry(x)} disabled={!left} /> : null}
                    {!ACTIVE.includes(x.status) ? <IconButton label={`Remove ${x.name} from the list`} icon="trash" onClick={() => dismiss(x)} /> : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          <form onSubmit={addUrl} noValidate className="row" style={{ marginTop: 16, alignItems: 'flex-end' }}>
            <Field label="Or add an image by its web address" error={urlErr} className="grow" hint="The photo is downloaded and stored with your other photos, so it keeps working even if the other site removes it."><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" /></Field>
            <Button type="submit" disabled={!url || !!busy}>Add image</Button>
          </form>
        </Card>
      ) : null}

      <Card title={`Gallery (${images.length}/${MAX_IMAGES_PER_PRODUCT})`} actions={images.length > 2 && !ro ? <span className="muted" style={{ fontSize: 13 }}>Drag photos to change the order</span> : null}>
        {busy ? <p className="muted row" role="status" style={{ marginBottom: 10, fontSize: 13 }}><span className="spinner" aria-hidden="true" />{busy}</p> : null}
        {!images.length ? <EmptyState icon="image" title="No images yet">Products with photos sell better. The first photo you add becomes the main image.</EmptyState> : (
          <ul className="img-grid" aria-label="Product images">
            {images.map((img, i) => {
              const src = imageSrc(pickVariant(img, 480))
              const movable = !ro && !img.isPrimary && !busy
              const cls = ['img-card', img.isPrimary && 'primary', drag?.from === i && 'dragging', drag && drag.over === i && drag.from !== i && 'drop-target'].filter(Boolean).join(' ')
              return (
                <li key={img.id} className={cls} draggable={movable}
                  onDragStart={(e) => { if (!movable) return; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', img.id); setDrag({ from: i, over: i }) }}
                  onDragOver={(e) => { if (drag && i >= firstMovable) { e.preventDefault(); if (drag.over !== i) setDrag({ ...drag, over: i }) } }}
                  onDrop={(e) => { if (!drag) return; e.preventDefault(); const from = drag.from; setDrag(null); if (i >= firstMovable && from !== i) move(from, i) }}
                  onDragEnd={() => setDrag(null)}>
                  <div className="pic">
                    {src ? <img src={src} alt={img.alt || `Product image ${i + 1}`} loading="lazy" referrerPolicy="no-referrer" draggable={false} /> : <span className="thumb ph" style={{ width: '100%', height: '100%', border: 0 }}><Icon name="image" /></span>}
                    {img.isPrimary ? <span className="chip tone-gold badge nodot">Main image</span> : movable ? <span className="grip" aria-hidden="true"><Icon name="grip" size={16} /></span> : null}
                    {img.width && img.height ? <span className="dims">{img.width} × {img.height}</span> : null}
                  </div>
                  <div style={{ padding: '8px 8px 0' }}>
                    <label className="sr-only" htmlFor={`alt-${img.id}`}>Description of image {i + 1}</label>
                    <input id={`alt-${img.id}`} className="input" defaultValue={img.alt || ''} key={img.alt || ''} placeholder="Describe this photo" maxLength={200} disabled={ro} onBlur={(e) => saveAlt(img, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} />
                    <div className="alt-note" aria-live="polite">{savedAlt === img.id ? <span className="ok-text"><Icon name="check" size={13} />Saved</span> : !img.alt ? <span className="warn-text">Add a description for screen readers and search</span> : null}</div>
                  </div>
                  {!ro ? (
                    <div className="bar">
                      <IconButton label={`Move image ${i + 1} earlier`} icon="chevronLeft" disabled={i <= firstMovable || img.isPrimary || !!busy} onClick={() => move(i, i - 1)} />
                      <IconButton label={`Move image ${i + 1} later`} icon="chevronRight" disabled={i === images.length - 1 || img.isPrimary || !!busy} onClick={() => move(i, i + 1)} />
                      <IconButton label={img.isPrimary ? 'This is the main image' : `Make image ${i + 1} the main image`} icon="star" disabled={img.isPrimary || !!busy} onClick={() => setPrimary(img)} />
                      <IconButton label={`Delete image ${i + 1}`} icon="trash" danger disabled={!!busy} onClick={() => setRm(img)} />
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      <ConfirmDialog open={!!rm} title="Delete this image?" confirmLabel="Delete image" danger busy={busy === 'Deleting…'} onConfirm={remove} onCancel={() => setRm(null)}>
        <p>{rm?.isPrimary ? 'This is the main image; the next photo becomes the main one. ' : ''}The photo is removed from this product and from the shop. This cannot be undone.</p>
      </ConfirmDialog>
    </div>
  )
}

function statusText(x) {
  if (x.status === 'queued') return 'Waiting…'
  if (x.status === 'uploading') return `Uploading ${Math.round(x.progress * 100)}%`
  if (x.status === 'processing') return 'Optimising the photo…'
  if (x.status === 'done') return 'Uploaded'
  if (x.status === 'cancelled') return 'Cancelled'
  return x.error || 'Upload failed'
}
