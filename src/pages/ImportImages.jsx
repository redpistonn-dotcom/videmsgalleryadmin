// Bulk product photos from a ZIP archive: upload -> dry-run report (matched / not matched / refused) -> apply.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { uploadWithProgress } from '../lib/api.js'
import { formatNumber } from '../lib/format.js'
import { ZIP_ACCEPT, checkZipFile, formatBytes, zipNameExamples, zipReport } from '../lib/upload.js'
import { Button, Card, ConfirmDialog, EmptyState, Icon, useToast } from '../ui/index.jsx'

const SHOW = 50

/** Plain-language error for the archive upload. */
export function zipErrorText(e) {
  if (!e) return ''
  if (e.status === 404 || e.status === 501) return 'This server cannot import photos from a ZIP file yet. Update the backend to the latest version, or add photos on each product’s Images tab.'
  if (e.code === 'TOO_MANY_ENTRIES' || e.code === 'ARCHIVE_TOO_LARGE') return `${e.message}. Split the photos into smaller ZIP files.`
  if (e.status === 413) return 'The ZIP file is larger than the server accepts. Split the photos into smaller ZIP files.'
  if (e.code === 'NETWORK') return 'The upload was interrupted. Check the connection and try again.'
  return e.message || 'The archive could not be processed.'
}

export default function ImportImages({ picker }) {
  const toast = useToast()
  const [file, setFile] = useState(null)
  const [fileErr, setFileErr] = useState('')
  const [over, setOver] = useState(false)
  const [phase, setPhase] = useState('choose') // choose | checking | checked | applying | applied
  const [progress, setProgress] = useState(0)
  const [report, setReport] = useState(null)
  const [err, setErr] = useState('')
  const [confirm, setConfirm] = useState(false)
  const inputRef = useRef(null)
  const ctl = useRef(null)
  useEffect(() => () => ctl.current?.abort(), [])

  const busy = phase === 'checking' || phase === 'applying'
  const pick = (f) => {
    setErr('')
    if (!f) return
    const why = checkZipFile(f)
    setFileErr(why || '')
    if (!why) { setFile(f); setReport(null); setPhase('choose') }
  }
  const send = async (dryRun) => {
    ctl.current = new AbortController()
    setProgress(0); setErr('')
    setPhase(dryRun ? 'checking' : 'applying')
    const form = new FormData()
    form.append('archive', file, file.name)
    try {
      // Query values are strings on purpose: the API client drops `false`, and the server defaults to a dry run.
      const r = await uploadWithProgress('/admin/import/images', form, { query: { dryRun: dryRun ? 'true' : 'false' }, signal: ctl.current.signal, onProgress: setProgress })
      setReport(zipReport(r))
      setPhase(dryRun ? 'checked' : 'applied')
      if (!dryRun) {
        const n = Number(r?.applied) || 0
        if (n) toast.success(`${formatNumber(n)} photo${n === 1 ? '' : 's'} added.`); else toast.error('No photos were added. See the report.')
      }
    } catch (e) {
      if (e?.name === 'AbortError') { setPhase(dryRun ? 'choose' : 'checked'); return }
      setErr(zipErrorText(e))
      setPhase(dryRun ? 'choose' : 'checked')
    } finally { ctl.current = null }
  }
  const reset = () => { setFile(null); setReport(null); setErr(''); setPhase('choose'); setProgress(0) }

  const rep = report
  const applied = phase === 'applied'
  return (
    <div className="stack">
      {applied ? picker : null}
      {!applied ? (
        <Card title="1. Choose what to import and upload your photos">
          <div className="stack">
            {picker}
            <p>Add photos to many products at once. Name each photo after the product’s SKU and put them all in one ZIP file.</p>
            <div className="callout">
              <div className="zip-rules">
                <div>
                  <b>How files are matched</b>
                  <ul>
                    <li><span className="kbd">{zipNameExamples()[0]}</span> becomes the <b>main photo</b> of SKU VG-1001</li>
                    <li><span className="kbd">{zipNameExamples()[1]}</span>, <span className="kbd">{zipNameExamples()[2]}</span> become photos 2, 3 and so on</li>
                    <li>Folders inside the ZIP are fine; capital letters do not matter</li>
                  </ul>
                </div>
                <div>
                  <b>Limits</b>
                  <ul>
                    <li>JPEG, PNG, WebP or GIF, up to 15 MB each</li>
                    <li>At most 500 files and 500 MB in one ZIP</li>
                    <li>At most 20 photos per product; existing photos are kept</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className={`dropzone${over ? ' over' : ''}`} onDragOver={(e) => { if (!busy) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) pick(e.dataTransfer.files?.[0]) }}>
              <Icon name="archive" size={28} style={{ margin: '0 auto 8px' }} />
              {file ? <p className="wrap-anywhere"><b>{file.name}</b> <span className="muted">({formatBytes(file.size)})</span></p> : <p><b>Drag a ZIP file here</b> or</p>}
              <div style={{ marginTop: 10 }} className="row">
                <Button icon="file" onClick={() => inputRef.current?.click()} disabled={busy}>{file ? 'Choose a different file' : 'Choose ZIP file'}</Button>
                <input ref={inputRef} type="file" accept={ZIP_ACCEPT} hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} aria-label="Choose a ZIP file" />
              </div>
              <p style={{ marginTop: 10, fontSize: 12.5 }}>On Windows: select the photos, right-click, then Send to &gt; Compressed (zipped) folder.</p>
            </div>
            {fileErr ? <div className="form-error" role="alert">{fileErr}</div> : null}
            {err && phase === 'choose' ? <div className="form-error" role="alert">{err}</div> : null}
            {phase === 'checking' ? <UploadProgress progress={progress} label="Checking the archive" done="Matching photos to SKUs…" onCancel={() => ctl.current?.abort()} /> : null}
            <div className="form-actions">
              <Button variant="primary" icon="check" loading={phase === 'checking'} disabled={!file || busy} onClick={() => send(true)}>{phase === 'checking' ? 'Checking…' : 'Check archive (no changes yet)'}</Button>
              {rep && phase === 'checked' ? <span className="muted" style={{ fontSize: 13 }}>Checked. See the report below.</span> : null}
            </div>
          </div>
        </Card>
      ) : null}

      {rep && (phase === 'checked' || phase === 'applying' || applied) ? (
        <Card title={applied ? 'Photos imported' : '2. Check the report, then add the photos'}>
          <div className="stack">
            {applied ? (
              <div className={`callout ${rep.applied ? 'ok' : 'warn'}`} role="status">
                <b>{rep.applied ? `${formatNumber(rep.applied)} photo${rep.applied === 1 ? ' was' : 's were'} added to ${formatNumber(rep.products.length)} product${rep.products.length === 1 ? '' : 's'}.` : 'No photos were added.'}</b>
                {' '}<span className="wrap-anywhere">{file?.name}</span>
              </div>
            ) : null}
            <div className="grid cols-4">
              <MiniStat label={applied ? 'Photos added' : 'Photos ready'} value={applied ? rep.applied : rep.matched.length} tone={rep.matched.length ? 'ok' : undefined} />
              <MiniStat label="Products" value={rep.products.length} />
              <MiniStat label="No matching SKU" value={rep.unmatched.length} tone={rep.unmatched.length ? 'warn' : undefined} />
              <MiniStat label="Refused" value={rep.rejected.length} tone={rep.rejected.length ? 'err' : undefined} />
            </div>

            {!rep.total ? <EmptyState icon="archive" title="The ZIP file has no photos">Check that the photos are inside the ZIP file, not only in a folder next to it.</EmptyState> : null}

            {rep.products.length ? (
              <section aria-labelledby="zip-matched">
                <h3 id="zip-matched" className="sub-head">{applied ? 'Added' : 'Will be added'} <span className="muted">({formatNumber(rep.matched.length)})</span></h3>
                <div className="table-wrap boxed">
                  <table className="data zip-table">
                    <thead><tr><th scope="col">Product</th><th scope="col">Photos</th></tr></thead>
                    <tbody>
                      {rep.products.slice(0, SHOW).map((g) => (
                        <tr key={g.productId || g.sku}>
                          <td data-label="Product">
                            {g.productId ? <Link className="cell-main" to={`/products/${g.productId}?tab=images`}>{g.productName || g.sku}</Link> : <span className="cell-main">{g.productName || g.sku}</span>}
                            <div className="cell-sub">{g.sku}</div>
                          </td>
                          <td data-label="Photos">
                            <ul className="zip-files">
                              {g.files.map((m) => <li key={m.file}><span className="wrap-anywhere">{m.file}</span>{m.position === 1 ? <span className="chip tone-gold nodot">Main photo</span> : <span className="muted"> · photo {m.position}</span>}</li>)}
                            </ul>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rep.products.length > SHOW ? <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>Showing the first {SHOW} of {formatNumber(rep.products.length)} products.</p> : null}
              </section>
            ) : null}

            {rep.unmatched.length ? (
              <section aria-labelledby="zip-unmatched">
                <h3 id="zip-unmatched" className="sub-head">No matching SKU <span className="muted">({formatNumber(rep.unmatched.length)})</span></h3>
                <p className="muted" style={{ fontSize: 13, marginBottom: 8 }}>These files are skipped. Rename them to an existing SKU (for example <span className="kbd">VG-1001-2.jpg</span>) and import them again.</p>
                <ul className="zip-list">{rep.unmatched.slice(0, SHOW).map((u) => <li key={u.file} className="wrap-anywhere">{u.file}</li>)}</ul>
                {rep.unmatched.length > SHOW ? <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>And {formatNumber(rep.unmatched.length - SHOW)} more.</p> : null}
              </section>
            ) : null}

            {rep.rejected.length ? (
              <section aria-labelledby="zip-rejected">
                <h3 id="zip-rejected" className="sub-head">Refused <span className="muted">({formatNumber(rep.rejected.length)})</span></h3>
                <ul className="zip-list rejected">{rep.rejected.slice(0, SHOW).map((r, i) => <li key={`${r.file}-${i}`}><b className="wrap-anywhere">{r.file}</b><span className="err-text">{r.reason}</span></li>)}</ul>
                {rep.rejected.length > SHOW ? <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>And {formatNumber(rep.rejected.length - SHOW)} more.</p> : null}
              </section>
            ) : null}

            {err && phase !== 'choose' ? <div className="form-error" role="alert">{err}</div> : null}
            {phase === 'applying' ? <UploadProgress progress={progress} label="Adding photos" done="Optimising and saving the photos… this can take a minute." onCancel={null} /> : null}
            <div className="form-actions">
              {applied ? (
                <Button variant="primary" icon="upload" onClick={reset}>Import another ZIP file</Button>
              ) : (
                <>
                  <Button variant="primary" icon="check" loading={phase === 'applying'} disabled={!rep.matched.length || busy} onClick={() => setConfirm(true)}>{rep.matched.length ? `Add ${formatNumber(rep.matched.length)} photo${rep.matched.length === 1 ? '' : 's'}` : 'Nothing to add'}</Button>
                  <Button onClick={reset} disabled={busy}>Start over</Button>
                </>
              )}
            </div>
          </div>
        </Card>
      ) : null}

      <ConfirmDialog open={confirm} title={`Add ${formatNumber(rep?.matched.length || 0)} photos to ${formatNumber(rep?.products.length || 0)} products?`} confirmLabel="Add photos" busy={phase === 'applying'}
        onConfirm={() => { setConfirm(false); send(false) }} onCancel={() => setConfirm(false)}>
        <p>The ZIP file is uploaded again and each photo is resized and saved. Photos already on these products are kept; a file numbered 1 (or with no number) becomes the product’s main photo.</p>
        <p className="muted" style={{ marginTop: 8 }}>Files with no matching SKU and refused files are skipped.</p>
      </ConfirmDialog>
    </div>
  )
}

function MiniStat({ label, value, tone }) {
  return <div className={`card stat mini${tone ? ` tone-${tone}` : ''}`}><span className="label">{label}</span><span className="value">{formatNumber(value || 0)}</span></div>
}

function UploadProgress({ progress, label, done, onCancel }) {
  const pct = Math.round(progress * 100)
  return (
    <div className="upload-progress" role="status" aria-live="polite">
      <div className="row between" style={{ flexWrap: 'nowrap' }}>
        <span>{pct < 100 ? `${label}: uploading ${pct}%` : done}</span>
        {onCancel && pct < 100 ? <button type="button" className="linkbtn" onClick={onCancel}>Cancel</button> : null}
      </div>
      <div className="meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i className={pct >= 100 ? 'pulse' : undefined} style={{ width: `${pct}%` }} /></div>
    </div>
  )
}
