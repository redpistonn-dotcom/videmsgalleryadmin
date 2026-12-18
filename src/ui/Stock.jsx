// Shared stock widgets: adjust-stock modal, movement history drawer, inline number editor.
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { formatDateTime, formatNumber, parseIntStrict, titleCase } from '../lib/format.js'
import { useQuery } from '../lib/hooks.js'
import { Button, Chip, DataTable, Drawer, EmptyState, Field, IconButton, Input, Modal, Pagination, Select, Textarea } from './index.jsx'

export const REASONS = [
  { value: 'restock', label: 'Restock (new stock arrived)' },
  { value: 'adjustment', label: 'Adjustment (count correction, damage)' },
  { value: 'return', label: 'Return (goods came back)' },
]

/** Pure helper (unit tested): the resulting on-hand quantity for a delta or an absolute value. */
export function resultingStock({ mode, value, onHand }) {
  const n = parseIntStrict(value)
  if (n === null) return null
  return mode === 'set' ? n : onHand + n
}

/**
 * `row`: { productId, sku, name, onHand, reserved, available, stockByFinish?, finishes?: [{ id, name, onHand, reserved, available }], finishId? }.
 * For products that count stock per finish the dialog adjusts one finish (picked here) and the product total follows.
 */
export function AdjustStockModal({ open, row, onClose, onDone }) {
  const [finishId, setFinishId] = useState('')
  const [mode, setMode] = useState('delta')
  const [value, setValue] = useState('')
  const [reason, setReason] = useState('restock')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setMode('delta'); setValue(''); setReason('restock'); setNote(''); setErrors({}); setFinishId(row?.finishId || row?.finishes?.[0]?.id || '') } }, [open, row?.productId, row?.finishId]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!row) return null
  const byFinish = !!row.stockByFinish
  const fin = byFinish ? (row.finishes || []).find((x) => x.id === finishId) || null : null
  const cur = fin || row // the counter being adjusted
  const next = resultingStock({ mode, value, onHand: cur.onHand })

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    const n = parseIntStrict(value)
    if (n === null) errs.value = mode === 'set' ? 'Enter the new on-hand quantity' : 'Enter a whole number, e.g. 10 or -2'
    else if (mode === 'delta' && n === 0) errs.value = 'Change cannot be 0'
    else if (mode === 'set' && n < 0) errs.value = 'Quantity cannot be negative'
    else if (next !== null && next < 0) errs.value = `That would take stock below zero (on hand is ${cur.onHand})`
    else if (next !== null && next < cur.reserved) errs.value = `${cur.reserved} unit(s) are reserved by open orders; stock cannot go below that`
    if (byFinish && !fin) errs.finishId = 'Choose a finish'
    if (!reason) errs.reason = 'Choose a reason'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const out = await api.post(`/admin/inventory/${row.productId}/adjust`, { ...(mode === 'set' ? { setTo: n } : { delta: n }), reason, note: note.trim() || undefined, ...(fin ? { finishId: fin.id } : {}) })
      onDone(out)
    } catch (er) {
      const fe = er.fieldErrors
      setErrors({ value: fe.delta || fe.setTo || (['NEGATIVE_STOCK', 'BELOW_RESERVED'].includes(er.code) ? er.message : undefined), reason: fe.reason, form: !Object.keys(fe).length && !['NEGATIVE_STOCK', 'BELOW_RESERVED'].includes(er.code) ? er.message : undefined })
    } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={busy ? undefined : onClose} dismissible={!busy} title="Adjust stock" description={`${row.name} (${row.sku})`}
      footer={<><Button onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" type="submit" form="adjust-form" loading={busy}>Save adjustment</Button></>}>
      <form id="adjust-form" onSubmit={submit} noValidate className="stack">
        {errors.form ? <div className="form-error" role="alert">{errors.form}</div> : null}
        {byFinish ? <Field label="Finish" error={errors.finishId} hint="Stock is counted per finish; the product total follows." required><Select value={finishId} onChange={(e) => setFinishId(e.target.value)} options={(row.finishes || []).map((x) => ({ value: x.id, label: `${x.name} (${formatNumber(x.onHand)} on hand)` }))} /></Field> : null}
        <div className="grid cols-3 stock-stats" style={{ gap: 8 }}>
          <div className="card card-pad"><div className="muted" style={{ fontSize: 12 }}>On hand{fin ? ` · ${fin.name}` : ''}</div><b className="mono" style={{ fontSize: 20 }}>{formatNumber(cur.onHand)}</b></div>
          <div className="card card-pad"><div className="muted" style={{ fontSize: 12 }}>Reserved</div><b className="mono" style={{ fontSize: 20 }}>{formatNumber(cur.reserved)}</b></div>
          <div className="card card-pad"><div className="muted" style={{ fontSize: 12 }}>Available</div><b className="mono" style={{ fontSize: 20 }}>{formatNumber(cur.available)}</b></div>
        </div>
        <div className="segmented" role="group" aria-label="Adjustment type" style={{ alignSelf: 'flex-start' }}>
          <button type="button" aria-pressed={mode === 'delta'} onClick={() => setMode('delta')}>Add / remove</button>
          <button type="button" aria-pressed={mode === 'set'} onClick={() => setMode('set')}>Set exact count</button>
        </div>
        <Field label={mode === 'set' ? 'New on-hand quantity' : 'Change (use a minus to remove)'} error={errors.value} hint={next !== null && next >= 0 ? `On hand will become ${formatNumber(next)}` : undefined} required>
          <Input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} data-autofocus autoComplete="off" />
        </Field>
        <Field label="Reason" error={errors.reason} required><Select value={reason} onChange={(e) => setReason(e.target.value)} options={REASONS} /></Field>
        <Field label="Note (optional)" hint={`${note.length}/300`}><Textarea value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} style={{ minHeight: 64 }} /></Field>
      </form>
    </Modal>
  )
}

const REASON_LABEL = { sale: 'Sale', reserve: 'Reserved', release: 'Released', return: 'Return', restock: 'Restock', adjustment: 'Adjustment', import: 'Import', initial: 'Initial stock' }
const RESERVED_ONLY = new Set(['reserve', 'release'])

export function MovementsDrawer({ open, row, onClose }) {
  const [page, setPage] = useState(1)
  useEffect(() => { if (open) setPage(1) }, [open, row?.productId])
  const { data, loading, error, reload } = useQuery((signal) => (open && row ? api.get(`/admin/inventory/${row.productId}/movements`, { page, limit: 20 }, { signal }) : Promise.resolve(null)), [open, row?.productId, page])
  const cols = [
    { key: 'at', header: 'When', cell: (m) => <span className="nowrap">{formatDateTime(m.at)}</span> },
    { key: 'reason', header: 'Type', cell: (m) => <div><Chip tone={RESERVED_ONLY.has(m.reason) ? 'neutral' : m.delta > 0 ? 'ok' : 'warn'} dot={false}>{REASON_LABEL[m.reason] || titleCase(m.reason)}</Chip>{m.finish ? <div className="cell-sub">{m.finish}</div> : null}{RESERVED_ONLY.has(m.reason) ? <div className="cell-sub">moves reserved units</div> : null}</div> },
    { key: 'delta', header: 'Change', num: true, cell: (m) => <b className={m.delta > 0 ? 'ok-text' : 'err-text'}>{m.delta > 0 ? '+' : ''}{m.delta}</b> },
    { key: 'note', header: 'Note', cell: (m) => m.note || '—' },
  ]
  const items = data?.items
  return (
    <Drawer open={open} onClose={onClose} title="Stock history">
      {row ? <p className="muted" style={{ marginBottom: 12 }}>{row.name} ({row.sku})</p> : null}
      <DataTable columns={cols} rows={items} loading={loading} error={error} onRetry={reload} caption="Stock movements" empty={<EmptyState icon="history" title="No movements yet">Stock changes will be listed here.</EmptyState>} />
      {items ? (
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
          <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</Button>
          <span className="muted">Page {page}</span>
          <Button size="sm" disabled={items.length < 20} onClick={() => setPage(page + 1)}>Older</Button>
        </div>
      ) : null}
    </Drawer>
  )
}

/** Click-to-edit number. `onSave(value)` returns a promise; rejects keep the editor open with the message. */
export function InlineNumber({ value, label, display, onSave, disabled, money, min = 0 }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const ref = useRef(null)
  useEffect(() => { if (editing) ref.current?.select() }, [editing])
  const start = () => { setText(String(value ?? '')); setErr(''); setEditing(true) }
  const cancel = () => { setEditing(false); setErr('') }
  const save = async () => {
    const t = text.replace(/[₹,\s]/g, '')
    const ok = money ? /^\d+(\.\d{1,2})?$/.test(t) && Number(t) > 0 : /^\d+$/.test(t) && Number(t) >= min
    if (!ok) { setErr(money ? 'Enter a valid rupee amount' : 'Whole number, 0 or more'); return }
    setBusy(true)
    try { await onSave(Number(t)); setEditing(false) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  if (!editing) {
    return (
      <span className="inline-edit">
        <span className="mono">{display ?? value}</span>
        {!disabled ? <IconButton label={`Edit ${label}`} icon="edit" onClick={start} /> : null}
      </span>
    )
  }
  return (
    <span>
      <span className="inline-edit">
        <input ref={ref} className="input mono" aria-label={label} aria-invalid={err ? 'true' : undefined} inputMode={money ? 'decimal' : 'numeric'} value={text} disabled={busy} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } if (e.key === 'Escape') cancel() }} />
        <IconButton label={`Save ${label}`} icon="check" onClick={save} disabled={busy} />
        <IconButton label="Cancel" icon="close" onClick={cancel} disabled={busy} />
      </span>
      {err ? <div className="err" role="alert" style={{ color: 'var(--err-d)', fontSize: 12.5, textAlign: 'right' }}>{err}</div> : null}
    </span>
  )
}
