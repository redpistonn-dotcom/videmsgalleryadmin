import { useMemo, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { api, saveBlob } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { ERROR_REPORT_COLUMNS, countBy, filterErrors, paginate, toCsv } from '../lib/csv.js'
import { formatDateTime, formatNumber, titleCase } from '../lib/format.js'
import { usePageTitle, useQuery } from '../lib/hooks.js'
import { Button, Card, Check, Chip, ConfirmDialog, DataTable, EmptyState, Field, Icon, Input, PageHeader, Pagination, Select, useToast } from '../ui/index.jsx'
import ImportImages from './ImportImages.jsx'

const KINDS = [
  { value: 'products', label: 'Products', desc: 'Create or update products by SKU: name, category, prices, stock and images.' },
  { value: 'stock', label: 'Stock', desc: 'Set the on-hand quantity (and optional low-stock level) of existing SKUs.' },
  { value: 'prices', label: 'Prices', desc: 'Update the selling price (and optional MRP) of existing SKUs.' },
  { value: 'images', label: 'Images (ZIP)', desc: 'Add photos to many products at once from one ZIP file.' },
]
const MAX_MB = 10
const PAGE = 25
const STATUS_TONE = { validated: 'info', applied: 'ok', failed: 'err' }

export default function Import() {
  usePageTitle('Bulk import')
  const { can } = useAuth()
  const toast = useToast()
  const [sp, setSp] = useSearchParams()
  const kind = KINDS.some((k) => k.value === sp.get('kind')) ? sp.get('kind') : 'products'
  const setKind = (v) => setSp((p) => { const n = new URLSearchParams(p); if (v === 'products') n.delete('kind'); else n.set('kind', v); return n }, { replace: true })
  const [file, setFile] = useState(null)
  const [fileErr, setFileErr] = useState('')
  const [over, setOver] = useState(false)
  const [phase, setPhase] = useState('choose') // choose | validating | validated | applying | applied
  const [batch, setBatch] = useState(null)
  const [result, setResult] = useState(null)
  const [reqClean, setReqClean] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [applyErr, setApplyErr] = useState('')
  const [valErr, setValErr] = useState('')
  const inputRef = useRef(null)
  const cols = useQuery((signal) => api.get('/admin/import/columns', undefined, { signal }), [])
  const history = useQuery((signal) => api.get('/admin/import', undefined, { signal }), [])

  if (!can.import) return <Navigate to="/" replace />

  const pick = (f) => {
    setFileErr(''); setValErr('')
    if (!f) return
    if (!/\.(csv|txt)$/i.test(f.name)) { setFileErr('Choose a .csv file (export from Excel or Google Sheets as CSV).'); return }
    if (f.size > MAX_MB * 1024 * 1024) { setFileErr(`This file is ${(f.size / 1048576).toFixed(1)} MB; the limit is ${MAX_MB} MB.`); return }
    if (f.size === 0) { setFileErr('This file is empty.'); return }
    setFile(f)
  }
  const reset = () => { setPhase('choose'); setFile(null); setBatch(null); setResult(null); setApplyErr(''); setValErr(''); setReqClean(false) }

  const template = async () => {
    try { saveBlob(await api.blob('/admin/import/template.csv', { kind }), `import-${kind}-template.csv`) } catch (e) { toast.error(e.message) }
  }
  const validate = async () => {
    if (!file) return
    setPhase('validating'); setValErr('')
    try {
      const form = new FormData()
      form.append('file', file)
      const r = await api.upload(`/admin/import/${kind}/validate`, form)
      setBatch({ batchId: r.batchId, kind: r.kind, filename: r.filename, totalRows: r.totalRows, okRows: r.okRows, errorRows: r.errorRows, errors: r.errors, truncated: r.errorsTruncated, status: 'validated' })
      setPhase('validated'); history.reload()
    } catch (e) {
      setPhase('choose')
      setValErr(e.code === 'INVALID_CSV' ? `${e.message}${e.details?.required ? ` Required columns: ${e.details.required.join(', ')}.` : ''}` : e.status === 413 ? `The file has too many rows or is too large (max 20,000 rows, ${MAX_MB} MB).` : e.message)
    }
  }
  const apply = async () => {
    setConfirm(false); setPhase('applying'); setApplyErr('')
    try {
      const r = await api.post(`/admin/import/${batch.batchId}/apply`, { requireClean: reqClean })
      setResult(r); setPhase('applied'); history.reload()
      toast.success('Import applied.')
    } catch (e) {
      setPhase('validated')
      setApplyErr(e.code === 'BATCH_HAS_ERRORS' ? 'Nothing was imported: “Require a clean file” is on and some rows have errors. Fix the file and upload it again, or turn the option off to import only the valid rows.'
        : e.code === 'BATCH_NOT_APPLICABLE' ? 'This file has already been applied (or can no longer be applied). Upload it again to import it a second time.'
        : e.code === 'IMPORT_FAILED' ? `The import was rolled back and nothing was saved. ${e.message}` : e.message)
      history.reload()
    }
  }
  const openBatch = async (row) => {
    try {
      const b = await api.get(`/admin/import/${row.id}`)
      setBatch({ batchId: b.id, kind: b.kind, filename: b.filename, totalRows: b.totalRows, okRows: b.okRows, errorRows: b.errorRows, errors: b.errors || [], truncated: (b.errors || []).length >= 200, status: b.status, summary: b.summary })
      setResult(b.status === 'applied' ? { ...(b.summary || {}), status: 'applied', fromHistory: true } : null)
      setPhase(b.status === 'applied' ? 'applied' : 'validated')
      setApplyErr('')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) { toast.error(e.message) }
  }

  const kindInfo = KINDS.find((k) => k.value === kind)
  const columnList = cols.data?.columns?.[kind]
  const picker = (
    <div className="segmented seg-grid" role="group" aria-label="What to import" style={{ alignSelf: 'flex-start', flexWrap: 'wrap' }}>
      {KINDS.map((k) => <button key={k.value} type="button" aria-pressed={kind === k.value} disabled={phase === 'validating' || phase === 'applying'} onClick={() => { setKind(k.value); setFile(null); setBatch(null); setResult(null); setPhase('choose'); setApplyErr(''); setValErr(''); setFileErr('') }}>{k.label}</button>)}
    </div>
  )

  if (kind === 'images') {
    return (
      <>
        <PageHeader title="Bulk import" subtitle="Add photos to many products at once. Nothing changes until you check the report and confirm." />
        <ImportImages key="images" picker={picker} />
      </>
    )
  }

  return (
    <>
      <PageHeader title="Bulk import" subtitle="Update many products, prices or stock levels from a spreadsheet, or add photos from a ZIP file. Nothing changes until you check the results and confirm." />

      {phase !== 'applied' ? (
        <Card title="1. Choose what to import and upload your file">
          <div className="stack">
            {picker}
            <p>{kindInfo.desc}</p>
            {cols.data?.notes?.[kind] ? <details><summary>Column rules</summary><p className="muted" style={{ marginTop: 8 }}>{cols.data.notes[kind]}</p></details> : null}
            {columnList ? <p className="muted" style={{ fontSize: 13 }}>Columns: <span className="mono">{columnList.join(', ')}</span></p> : null}
            <div><Button icon="download" onClick={template}>Download CSV template</Button></div>

            <div className={`dropzone${over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]) }}>
              <Icon name="upload" size={28} style={{ margin: '0 auto 8px' }} />
              {file ? <p><b>{file.name}</b> <span className="muted">({(file.size / 1024).toFixed(file.size > 102400 ? 0 : 1)} KB)</span></p> : <p><b>Drag and drop a CSV file here</b> or</p>}
              <div style={{ marginTop: 10, justifyContent: 'center' }} className="row">
                <Button icon="file" onClick={() => inputRef.current?.click()} disabled={phase === 'validating'}>{file ? 'Choose a different file' : 'Choose CSV file'}</Button>
                <input ref={inputRef} type="file" accept=".csv,.txt,text/csv" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} aria-label="Choose a CSV file" />
              </div>
              <p style={{ marginTop: 10, fontSize: 12.5 }}>CSV only, up to {MAX_MB} MB and 20,000 rows.</p>
            </div>
            {fileErr ? <div className="form-error" role="alert">{fileErr}</div> : null}
            {valErr ? <div className="form-error" role="alert">{valErr}</div> : null}
            <div className="form-actions">
              <Button variant="primary" icon="check" loading={phase === 'validating'} disabled={!file || phase === 'applying'} onClick={validate}>{phase === 'validating' ? 'Checking your file…' : 'Check file (no changes yet)'}</Button>
            </div>
            {phase === 'validating' ? <p className="muted" role="status">Uploading and checking every row. Large files take a few seconds.</p> : null}
          </div>
        </Card>
      ) : null}

      {batch && (phase === 'validated' || phase === 'applying') ? (
        <ValidationResults batch={batch} phase={phase} reqClean={reqClean} setReqClean={setReqClean} applyErr={applyErr} onApply={() => setConfirm(true)} onReset={reset} />
      ) : null}

      {phase === 'applied' && result ? <AppliedSummary batch={batch} result={result} onReset={reset} /> : null}

      <Card title="Import history" className="mt" style={{ marginTop: 16 }} pad={false} actions={<Button size="sm" icon="refresh" onClick={history.reload}>Refresh</Button>}>
        <div style={{ paddingTop: 8 }}>
          <DataTable rows={history.data?.items} loading={history.loading} error={history.error} onRetry={history.reload} caption="Import history"
            empty={<EmptyState icon="history" title="No imports yet">Files you check or apply are listed here.</EmptyState>}
            columns={[
              { key: 'file', header: 'File', cell: (b) => <div><div className="cell-main wrap-anywhere">{b.filename}</div><div className="cell-sub">{titleCase(b.kind)}</div></div> },
              { key: 'when', header: 'Uploaded', cell: (b) => <span className="nowrap">{formatDateTime(b.createdAt)}</span> },
              { key: 'status', header: 'Status', cell: (b) => <Chip tone={STATUS_TONE[b.status] || 'neutral'}>{titleCase(b.status)}</Chip> },
              { key: 'rows', header: 'Rows', num: true, cell: (b) => formatNumber(b.totalRows) },
              { key: 'ok', header: 'Valid', num: true, cell: (b) => formatNumber(b.okRows) },
              { key: 'err', header: 'Errors', num: true, cell: (b) => (b.errorRows ? <span className="err-text">{formatNumber(b.errorRows)}</span> : '0') },
              { key: 'act', header: <span className="sr-only">Open</span>, label: '', cell: (b) => <Button size="sm" onClick={() => openBatch(b)}>{b.status === 'validated' ? 'Review' : 'View'}</Button> },
            ]} />
        </div>
      </Card>

      <ConfirmDialog open={confirm} title="Apply this import?" confirmLabel={`Apply ${batch ? formatNumber(batch.okRows) : ''} rows`} danger={false} onConfirm={apply} onCancel={() => setConfirm(false)}>
        {batch ? <>
          <p><b>{formatNumber(batch.okRows)}</b> valid row{batch.okRows === 1 ? '' : 's'} from <b className="wrap-anywhere">{batch.filename}</b> will be {batch.kind === 'products' ? 'created or updated' : batch.kind === 'stock' ? 'applied to stock' : 'applied to prices'} in one step. If anything fails, nothing is saved.</p>
          {batch.errorRows ? (reqClean ? <div className="callout err">{formatNumber(batch.errorRows)} row(s) have errors and “require a clean file” is on, so the import will be refused.</div> : <div className="callout warn">{formatNumber(batch.errorRows)} row(s) with errors will be <b>skipped</b>.</div>) : null}
          <p className="muted">Changes go live in the shop immediately and cannot be undone automatically.</p>
        </> : null}
      </ConfirmDialog>
    </>
  )
}

function ValidationResults({ batch, phase, reqClean, setReqClean, applyErr, onApply, onReset }) {
  const [text, setText] = useState('')
  const [field, setField] = useState('')
  const [page, setPage] = useState(1)
  const byField = useMemo(() => countBy(batch.errors, 'field'), [batch.errors])
  const filtered = useMemo(() => filterErrors(batch.errors, { text, field }), [batch.errors, text, field])
  const pg = paginate(filtered, page, PAGE)
  const clean = batch.errorRows === 0
  const pct = batch.totalRows ? Math.round((batch.okRows / batch.totalRows) * 100) : 0
  const download = () => saveBlob(new Blob([toCsv(batch.errors, ERROR_REPORT_COLUMNS)], { type: 'text/csv;charset=utf-8' }), `import-errors-${batch.filename.replace(/\.[^.]+$/, '')}.csv`)
  const applying = phase === 'applying'

  return (
    <Card title="2. Check the results" className="mt" style={{ marginTop: 16 }}>
      <div className="stack">
        <p className="muted wrap-anywhere">File: <b>{batch.filename}</b> · {titleCase(batch.kind)}</p>
        <div className="grid cols-3">
          <div className="card stat"><span className="label">Rows in file</span><span className="value">{formatNumber(batch.totalRows)}</span></div>
          <div className="card stat"><span className="label">Ready to import</span><span className="value ok-text">{formatNumber(batch.okRows)}</span></div>
          <div className="card stat"><span className="label">Rows with errors</span><span className={`value ${batch.errorRows ? 'err-text' : ''}`}>{formatNumber(batch.errorRows)}</span></div>
        </div>
        <div className={`meter${batch.errorRows ? '' : ''}`} role="img" aria-label={`${pct}% of rows are valid`}><i style={{ width: `${pct}%` }} /></div>

        {clean ? <div className="callout ok" role="status"><b>Every row is valid.</b> You can apply the import.</div> : (
          <div className="stack" style={{ gap: 12 }}>
            <div className="callout warn" role="status"><b>{formatNumber(batch.errorRows)} row{batch.errorRows === 1 ? ' has' : 's have'} problems.</b> Fix them in your spreadsheet and upload again, or import only the {formatNumber(batch.okRows)} valid rows.</div>
            {batch.truncated ? <div className="callout info">The list below shows the first {formatNumber(batch.errors.length)} problems only. Fix those and check the file again to see the rest.</div> : null}
            <div className="row" aria-label="Problems by column">{byField.map(([fld, n]) => <button key={fld} type="button" className={`chip tone-${field === fld ? 'err' : 'neutral'}`} aria-pressed={field === fld} style={{ border: field === fld ? '1px solid var(--err)' : '1px solid var(--line)', minHeight: 32, cursor: 'pointer' }} onClick={() => { setField(field === fld ? '' : fld); setPage(1) }}>{fld}: {n}</button>)}</div>
            <div className="filters" style={{ marginBottom: 0 }}>
              <Field label="Search problems" className="search"><Input type="search" value={text} onChange={(e) => { setText(e.target.value); setPage(1) }} placeholder="Row number, column or message" /></Field>
              <Field label="Column"><Select value={field} onChange={(e) => { setField(e.target.value); setPage(1) }} placeholder="All columns" options={byField.map(([fld]) => ({ value: fld, label: fld }))} /></Field>
              <Button icon="download" onClick={download}>Download error report</Button>
            </div>
            <div className="card" style={{ overflow: 'hidden' }}>
              <DataTable rows={pg.items} rowKey={(e) => `${e.row}-${e.field}-${e.message}`} caption={`Row errors, page ${pg.page} of ${pg.totalPages}`}
                empty={<EmptyState icon="search" title="No problems match your search" />}
                columns={[
                  { key: 'row', header: 'Row', num: true, cell: (e) => <b className="mono">{e.row}</b> },
                  { key: 'field', header: 'Column', cell: (e) => <span className="kbd">{e.field}</span> },
                  { key: 'message', header: 'Problem', cell: (e) => <span className="wrap-anywhere">{e.message}</span> },
                ]} />
              <Pagination page={pg.page} totalPages={pg.totalPages} total={pg.total} limit={PAGE} onPage={setPage} noun="problems" />
            </div>
            <p className="muted" style={{ fontSize: 13 }}>Row numbers match your spreadsheet: row 1 is the header.</p>
          </div>
        )}

        {applyErr ? <div className="form-error" role="alert">{applyErr}</div> : null}
        <div className="stack" style={{ gap: 4 }}>
          {!clean ? <Check label="Require a clean file" description="Refuse the whole import if any row has an error, instead of skipping bad rows" checked={reqClean} onChange={(e) => setReqClean(e.target.checked)} disabled={applying} /> : null}
          <div className="form-actions">
            <Button variant="primary" icon="check" onClick={onApply} loading={applying} disabled={batch.okRows === 0 || (reqClean && !clean)}>{applying ? 'Applying…' : `Apply ${formatNumber(batch.okRows)} valid row${batch.okRows === 1 ? '' : 's'}`}</Button>
            <Button onClick={onReset} disabled={applying}>Start over</Button>
          </div>
          {batch.okRows === 0 ? <p className="muted">There are no valid rows to import.</p> : null}
          {reqClean && !clean ? <p className="muted">“Require a clean file” is on and this file has errors, so it cannot be applied.</p> : null}
        </div>
        {applying ? (
          <div role="status" aria-live="polite"><div className="meter"><i style={{ width: '100%', animation: 'shimmer 1.4s infinite', background: 'linear-gradient(90deg, var(--ok) 25%, #7fbf9a 50%, var(--ok) 75%)', backgroundSize: '200% 100%' }} /></div><p className="muted" style={{ marginTop: 6 }}>Applying all rows in one step. Please keep this tab open.</p></div>
        ) : null}
      </div>
    </Card>
  )
}

function AppliedSummary({ batch, result, onReset }) {
  const stat = (label, n) => <div className="card stat" key={label}><span className="label">{label}</span><span className="value">{formatNumber(n ?? 0)}</span></div>
  return (
    <Card title="Import complete" className="mt" style={{ marginTop: 0 }}>
      <div className="stack">
        <div className="callout ok" role="status"><b>{result.fromHistory ? 'This import was applied earlier.' : 'The import was applied.'}</b> {batch ? <span className="wrap-anywhere">{batch.filename}</span> : null}</div>
        {result.fromHistory ? <p className="muted">Detailed counts are only shown right after applying. {batch?.okRows != null ? `${formatNumber(batch.okRows)} valid rows were imported; ${formatNumber(batch.errorRows)} were skipped.` : ''}</p> : (
          <div className="grid cols-4">
            {stat('Products created', result.created)}{stat('Products updated', result.updated)}{stat('Image sets', result.imagesSet)}{stat('Stock changes', result.stockChanged)}
            {stat('Rows skipped (errors)', result.skippedInvalidRows)}
            {result.imagesCopied != null ? stat('Photos copied to the shop', result.imagesCopied) : null}
          </div>
        )}
        {result.imagesLinked ? (
          <div className="callout warn" role="status" style={{ marginTop: 12 }}>
            <b>{formatNumber(result.imagesLinked)} {result.imagesLinked === 1 ? 'photo' : 'photos'} could not be copied</b> and {result.imagesLinked === 1 ? 'is' : 'are'} linked from the other website instead (it can disappear if that site removes it):
            <ul className="plain-list">{(result.imageWarnings || []).map((w) => <li key={w.url} className="wrap-anywhere">{w.url}: {w.reason}</li>)}</ul>
          </div>
        ) : null}
        <div className="form-actions"><Button variant="primary" onClick={onReset}>Import another file</Button></div>
      </div>
    </Card>
  )
}
