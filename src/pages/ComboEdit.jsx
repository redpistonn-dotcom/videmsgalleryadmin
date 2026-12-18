import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, uniqueFieldErrors } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { comboProductIssues, computeComboQuote, fromServerQuote } from '../lib/comboPrice.js'
import { formatINR, parseIntStrict, parseMoney } from '../lib/format.js'
import { useDebounced, usePageTitle, useQuery } from '../lib/hooks.js'
import { hasErrors, validateCombo } from '../lib/validators.js'
import { Button, Card, Chip, ConfirmDialog, ErrorState, Field, Icon, IconButton, Input, LoadingBlock, MoneyInput, PageHeader, Select, Textarea, UnsavedGuard, useToast } from '../ui/index.jsx'
import { ImageField } from '../ui/ImageField.jsx'

let keySeq = 0
const newSlot = () => ({ key: `n${++keySeq}`, id: null, label: '', defaultProductId: '', qty: '1', options: [] })
const BLANK = { name: '', slug: '', room: '', blurb: '', imageUrl: '', basePrice: '', mrp: '', status: 'draft', slots: [newSlot()] }

const fromApi = (c) => ({
  name: c.name || '', slug: c.slug || '', room: c.room || '', blurb: c.blurb || '', imageUrl: c.imageUrl || '', basePrice: String(c.basePrice ?? ''), mrp: String(c.mrp ?? ''), status: c.status,
  slots: c.slots.map((s) => ({ key: s.id, id: s.id, label: s.label, defaultProductId: s.defaultProductId, qty: String(s.qty), options: [...s.options] })),
})
const toBody = (f) => ({
  name: f.name.trim(), ...(f.slug.trim() ? { slug: f.slug.trim() } : {}), room: f.room.trim() || null, blurb: f.blurb.trim() || null, imageUrl: f.imageUrl.trim() || null,
  basePrice: parseMoney(f.basePrice), mrp: parseMoney(f.mrp), status: f.status,
  slots: f.slots.map((s) => ({ label: s.label.trim(), defaultProductId: s.defaultProductId, qty: parseIntStrict(s.qty) ?? 1, options: s.options })),
})

export default function ComboEdit() {
  const { id } = useParams()
  const isNew = !id
  const { can } = useAuth()
  const nav = useNavigate()
  const toast = useToast()
  const { data, error, reload } = useQuery((signal) => (isNew ? Promise.resolve(null) : api.get(`/admin/combos/${id}`, undefined, { signal })), [id])
  const [combo, setCombo] = useState(null) // last saved server copy
  const [f, setF] = useState(BLANK)
  const [saved, setSaved] = useState(JSON.stringify(BLANK))
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [products, setProducts] = useState(() => new Map()) // id -> { id, name, sku, price, status }
  const rememberProducts = (list) => setProducts((m) => { const n = new Map(m); for (const p of list) n.set(p.id, { id: p.id, name: p.name, sku: p.sku, price: p.price, status: p.status }); return n })

  useEffect(() => {
    if (data) { setCombo(data); const nf = fromApi(data); setF(nf); setSaved(JSON.stringify(nf)); rememberProducts(data.products || []) }
    if (isNew) { setCombo(null); setF(BLANK); setSaved(JSON.stringify(BLANK)) }
  }, [data, isNew])
  usePageTitle(isNew ? 'New combo' : combo?.name || 'Combo')
  const dirty = JSON.stringify(f) !== saved
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const setSlot = (key, patch) => setF((s) => ({ ...s, slots: s.slots.map((x) => (x.key === key ? { ...x, ...patch } : x)) }))
  const ro = !can.write
  const productOf = (pid) => products.get(pid)

  const save = async (statusOverride) => {
    const form = { ...f, status: statusOverride || f.status }
    const errs = { ...validateCombo(form), ...comboProductIssues(form, productOf) }
    setErrors(errs); setFormError('')
    if (hasErrors(errs)) { setFormError('Please fix the highlighted fields.'); return }
    setBusy(true)
    try {
      const body = toBody(form)
      if (isNew) {
        const r = await api.post('/admin/combos', body)
        setSaved(JSON.stringify(form)); setF(form)
        toast.success(`${r.name} created as ${r.status}.`)
        setTimeout(() => nav(`/combos/${r.id}`, { replace: true }), 0)
      } else {
        const r = await api.put(`/admin/combos/${id}`, body)
        setCombo(r); const nf = fromApi(r); setF(nf); setSaved(JSON.stringify(nf)); rememberProducts(r.products || [])
        toast.success(r.status === 'active' && combo?.status !== 'active' ? 'Combo published.' : 'Combo saved.')
      }
    } catch (er) {
      const fe = { ...er.fieldErrors, ...uniqueFieldErrors(er) }
      if (er.code === 'INVALID_PRICE') fe.mrp = 'MRP must be at least the combo price'
      setErrors(fe)
      setFormError(Object.keys(fe).length ? 'The server rejected some fields. Check the highlighted ones.' : er.message)
    } finally { setBusy(false) }
  }
  const archive = async () => {
    setBusy(true)
    try { await api.del(`/admin/combos/${id}`); toast.success('Combo archived.'); setSaved(JSON.stringify(f)); setTimeout(() => nav('/combos'), 0) } catch (e) { toast.error(e.message); setArchiveOpen(false) } finally { setBusy(false) }
  }

  if (!isNew && error && !combo) return <Card><ErrorState error={error} onRetry={reload} title={error.status === 404 ? 'Combo not found' : undefined} /></Card>
  if (!isNew && !combo) return <Card><LoadingBlock lines={8} label="Loading combo" /></Card>

  return (
    <>
      <UnsavedGuard dirty={dirty && !busy} />
      <PageHeader back={{ to: '/combos', label: 'All combos' }} title={isNew ? 'Build a combo' : combo.name} subtitle="Define each slot, the default product and which pieces customers may swap in. The preview prices it live."
        actions={<>{combo ? <Chip tone={{ active: 'ok', draft: 'warn', archived: 'neutral' }[combo.status]}>{combo.status}</Chip> : null}{!isNew && can.write && combo.status !== 'archived' ? <Button variant="outline-danger" onClick={() => setArchiveOpen(true)}>Archive</Button> : null}</>} />
      {ro ? <div className="callout info" style={{ marginBottom: 16 }}>You have view-only access to combos.</div> : null}
      {formError ? <div className="form-error" role="alert" style={{ marginBottom: 16 }}>{formError}</div> : null}

      <div className="grid side">
        <form className="stack" onSubmit={(e) => { e.preventDefault(); save() }} noValidate>
          <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }} className="stack">
            <Card title="Details">
              <div className="form-grid">
                <Field label="Combo name" error={errors.name} required className="full"><Input value={f.name} onChange={set('name')} maxLength={150} /></Field>
                <Field label="Room" error={errors.room} hint="e.g. Living room"><Input value={f.room} onChange={set('room')} maxLength={80} /></Field>
                <Field label="URL slug" error={errors.slug} hint="Blank = generated from the name"><Input value={f.slug} onChange={set('slug')} /></Field>
                <Field label="Combo price" error={errors.basePrice} hint="Price with every default piece" required><MoneyInput value={f.basePrice} onChange={set('basePrice')} /></Field>
                <Field label="MRP" error={errors.mrp} hint="Combined printed price of the defaults" required><MoneyInput value={f.mrp} onChange={set('mrp')} /></Field>
                <ImageField label="Combo photo" value={f.imageUrl} onChange={(url) => setF((x) => ({ ...x, imageUrl: url }))} error={errors.imageUrl} hint="The room shot shown on the combo card. JPEG, PNG, WebP or GIF, up to 15 MB." />
                <Field label="Short description" error={errors.blurb} className="full"><Textarea value={f.blurb} onChange={set('blurb')} maxLength={1000} style={{ minHeight: 72 }} /></Field>
              </div>
            </Card>

            <Card title={`Slots (${f.slots.length})`} actions={<Button size="sm" icon="plus" onClick={() => setF((s) => ({ ...s, slots: [...s.slots, newSlot()] }))} disabled={f.slots.length >= 12}>Add slot</Button>}>
              {errors.slots ? <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{errors.slots}</div> : null}
              <div className="stack">
                {f.slots.map((s, i) => (
                  <SlotEditor key={s.key} index={i} slot={s} errors={errors} products={products} remember={rememberProducts} canRemove={f.slots.length > 1}
                    onChange={(patch) => setSlot(s.key, patch)} onRemove={() => setF((st) => ({ ...st, slots: st.slots.filter((x) => x.key !== s.key) }))}
                    onMove={(dir) => setF((st) => { const a = st.slots.slice(); const j = i + dir; if (j < 0 || j >= a.length) return st; [a[i], a[j]] = [a[j], a[i]]; return { ...st, slots: a } })} />
                ))}
              </div>
            </Card>

            <Card title="Visibility">
              <div className="form-grid">
                <Field label="Status" hint="Only Active combos are sold in the shop"><Select value={f.status} onChange={set('status')} options={[{ value: 'draft', label: 'Draft (hidden)' }, { value: 'active', label: 'Active (published)' }, { value: 'archived', label: 'Archived (hidden)' }]} /></Field>
              </div>
            </Card>
          </fieldset>

          {!ro ? (
            <div className="sticky-actions">
              <Button type="submit" variant="primary" loading={busy}>{isNew ? 'Create combo' : 'Save changes'}</Button>
              {f.status !== 'active' ? <Button onClick={() => save('active')} disabled={busy}>Save and publish</Button> : null}
              <Button onClick={() => nav('/combos')} disabled={busy}>{dirty ? 'Cancel' : 'Back to list'}</Button>
              {dirty ? <span className="unsaved-dot" role="status">Unsaved changes</span> : null}
            </div>
          ) : null}
        </form>

        <PricePreview f={f} combo={combo} products={products} dirty={dirty} />
      </div>

      <ConfirmDialog open={archiveOpen} title="Archive this combo?" confirmLabel="Archive combo" danger busy={busy} onConfirm={archive} onCancel={() => setArchiveOpen(false)}><p><b>{combo?.name}</b> will disappear from the shop. Existing orders keep their configuration.</p></ConfirmDialog>
    </>
  )
}

/* ───────── One slot ───────── */
function SlotEditor({ index, slot, errors, products, remember, canRemove, onChange, onRemove, onMove }) {
  const e = (k) => errors[`slots.${index}.${k}`] || (k === 'options' ? errors[`slots.${index}`] : undefined)
  const addOption = (p) => {
    remember([p])
    if (slot.options.includes(p.id)) return
    onChange({ options: [...slot.options, p.id], defaultProductId: slot.defaultProductId || p.id })
  }
  const removeOption = (pid) => {
    const options = slot.options.filter((x) => x !== pid)
    onChange({ options, defaultProductId: slot.defaultProductId === pid ? options[0] || '' : slot.defaultProductId })
  }
  return (
    <div className="slot" role="group" aria-label={`Slot ${index + 1}${slot.label ? `: ${slot.label}` : ''}`}>
      <div className="slot-head">
        <b>Slot {index + 1}</b>
        <span className="row" style={{ gap: 2 }}>
          <IconButton label="Move slot up" icon="arrowUp" disabled={index === 0} onClick={() => onMove(-1)} />
          <IconButton label="Move slot down" icon="arrowDown" onClick={() => onMove(1)} />
          <IconButton label={`Remove slot ${index + 1}`} icon="trash" danger disabled={!canRemove} onClick={onRemove} />
        </span>
      </div>
      <div className="form-grid">
        <Field label="Slot name" error={e('label')} required><Input value={slot.label} maxLength={80} placeholder="e.g. Sofa" onChange={(ev) => onChange({ label: ev.target.value })} /></Field>
        <Field label="Quantity" error={e('qty')} hint="Pieces of this slot in the combo"><Input inputMode="numeric" value={slot.qty} onChange={(ev) => onChange({ qty: ev.target.value })} /></Field>
      </div>
      <div className="field">
        <span className="label" id={`opt-${slot.key}`}>Eligible products {slot.options.length ? `(${slot.options.length})` : ''}</span>
        {slot.options.length ? (
          <ul className="opt-list" aria-labelledby={`opt-${slot.key}`}>
            {slot.options.map((pid) => {
              const p = products.get(pid)
              const isDef = pid === slot.defaultProductId
              return (
                <li key={pid} className={`opt-pill${isDef ? ' default' : ''}`}>
                  <span>{p ? p.name : pid.slice(0, 8)}{p ? <span className="muted"> · {formatINR(p.price)}</span> : null}{isDef ? <b> · default</b> : null}</span>
                  {!isDef ? <button type="button" aria-label={`Make ${p?.name || 'this product'} the default`} title="Make default" onClick={() => onChange({ defaultProductId: pid })}><Icon name="star" /></button> : null}
                  <button type="button" aria-label={`Remove ${p?.name || 'product'} from this slot`} title="Remove" onClick={() => removeOption(pid)}><Icon name="close" /></button>
                </li>
              )
            })}
          </ul>
        ) : <p className="muted">No products yet. Search below and add the pieces customers may choose from.</p>}
        {e('options') ? <div className="err" role="alert" style={{ color: 'var(--err-d)', fontSize: 12.5, fontWeight: 500 }}>{e('options')}</div> : null}
        {e('defaultProductId') ? <div className="err" role="alert" style={{ color: 'var(--err-d)', fontSize: 12.5, fontWeight: 500 }}>{e('defaultProductId')}</div> : null}
      </div>
      <ProductPicker slotKey={slot.key} onPick={addOption} exclude={slot.options} />
    </div>
  )
}

function ProductPicker({ slotKey, onPick, exclude }) {
  const [q, setQ] = useState('')
  const dq = useDebounced(q, 300)
  const { data, loading, error } = useQuery((signal) => (dq.trim().length >= 2 ? api.get('/admin/products', { q: dq.trim(), limit: 8 }, { signal }) : Promise.resolve(null)), [dq])
  const id = `pp-${slotKey}`
  return (
    <div className="field">
      <label htmlFor={id}>Add a product</label>
      <div className="searchbox"><Icon name="search" /><input id={id} className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }} placeholder="Search by name or SKU" autoComplete="off" aria-controls={`${id}-list`} /></div>
      <div id={`${id}-list`} aria-live="polite">
        {error ? <div className="err" style={{ color: 'var(--err-d)' }}>{error.message}</div> : null}
        {loading && dq.trim().length >= 2 ? <span className="muted" style={{ fontSize: 13 }}>Searching…</span> : null}
        {data && !data.items.length ? <span className="muted" style={{ fontSize: 13 }}>No products match “{dq}”.</span> : null}
        {data?.items.length ? (
          <ul className="stack" style={{ gap: 6, marginTop: 6 }}>
            {data.items.map((p) => {
              const used = exclude.includes(p.id)
              return (
                <li key={p.id} className="row between card" style={{ padding: '6px 6px 6px 12px' }}>
                  <span style={{ minWidth: 0 }}><b>{p.name}</b> <span className="muted mono">{p.sku} · {formatINR(p.price)}</span> {p.status !== 'active' ? <Chip tone={p.status === 'archived' ? 'neutral' : 'warn'}>{p.status}</Chip> : null}</span>
                  <Button size="sm" disabled={used || p.status === 'archived'} onClick={() => onPick(p)}>{used ? 'Added' : 'Add'}</Button>
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>
    </div>
  )
}

/* ───────── Live price preview ───────── */
function PricePreview({ f, combo, products, dirty }) {
  const [picks, setPicks] = useState({})
  const [server, setServer] = useState({ state: 'idle', quote: null, message: '' })
  const priceOf = (pid) => products.get(pid)?.price
  const local = useMemo(() => computeComboQuote(f, picks, priceOf), [f, picks, products]) // eslint-disable-line react-hooks/exhaustive-deps
  const canUseServer = !!combo && combo.status === 'active' && !dirty
  const picksKey = JSON.stringify(picks)
  const reqId = useRef(0)

  // Reset a pick if its slot or option disappeared.
  useEffect(() => {
    setPicks((p) => { const n = {}; for (const s of f.slots) if (p[s.key] && s.options.includes(p[s.key])) n[s.key] = p[s.key]; return JSON.stringify(n) === JSON.stringify(p) ? p : n })
  }, [f.slots])

  useEffect(() => {
    if (!canUseServer) { setServer({ state: 'idle', quote: null, message: '' }); return undefined }
    const my = ++reqId.current
    setServer((s) => ({ ...s, state: 'loading' }))
    const t = setTimeout(async () => {
      try {
        const body = { picks: Object.fromEntries(Object.entries(picks).filter(([k]) => combo.slots.some((s) => s.id === k))) }
        const q = await api.post(`/combos/${encodeURIComponent(combo.slug)}/quote`, body)
        if (my === reqId.current) setServer({ state: 'ok', quote: fromServerQuote(q), message: '' })
      } catch (e) {
        if (my === reqId.current) setServer({ state: 'error', quote: null, message: e.code === 'OUT_OF_STOCK' ? 'One of the chosen options is out of stock, so the shop would refuse this configuration.' : e.message })
      }
    }, 250)
    return () => clearTimeout(t)
  }, [canUseServer, picksKey, combo?.slug]) // eslint-disable-line react-hooks/exhaustive-deps

  const useServer = canUseServer && server.state === 'ok'
  const q = useServer ? server.quote : local
  const nameOf = (pid) => products.get(pid)?.name || '—'
  const valid = f.slots.some((s) => s.defaultProductId)

  return (
    <aside style={{ position: 'sticky', top: 12 }} aria-label="Price preview">
      <Card title="Live price preview">
        {!valid ? <p className="muted">Add products to a slot and pick a default to see pricing.</p> : (
          <div className="stack" style={{ gap: 14 }}>
            <div className="stack" style={{ gap: 10 }}>
              {f.slots.filter((s) => s.options.length > 1).map((s) => (
                <Field key={s.key} label={`Try a swap: ${s.label || 'slot'}`}>
                  <Select value={picks[s.key] || s.defaultProductId} onChange={(e) => setPicks((p) => ({ ...p, [s.key]: e.target.value }))} options={s.options.map((pid) => ({ value: pid, label: `${nameOf(pid)}${pid === s.defaultProductId ? ' (default)' : ''}` }))} />
                </Field>
              ))}
              {!f.slots.some((s) => s.options.length > 1) ? <p className="muted" style={{ fontSize: 13 }}>Add a second eligible product to a slot to test swaps.</p> : null}
            </div>
            <table className="preview-table">
              <caption className="sr-only">Price breakdown</caption>
              <thead><tr><th scope="col">Slot</th><th scope="col" className="num">Price change</th></tr></thead>
              <tbody>
                {q.lines.map((l) => (
                  <tr key={l.key}>
                    <td><b>{l.label || 'Slot'}</b> {l.qty > 1 ? <span className="muted">× {l.qty}</span> : null}<div className="muted" style={{ fontSize: 12.5 }}>{l.changed ? <>{nameOf(l.defaultId)} → <b>{nameOf(l.chosenId)}</b></> : nameOf(l.defaultId)}</div></td>
                    <td className="num">{!l.known ? '—' : l.delta === 0 ? <span className="muted">—</span> : <span className={l.delta > 0 ? 'warn-text' : 'ok-text'}>{l.delta > 0 ? '+' : '−'}{formatINR(Math.abs(l.delta))}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="totals">
              <div className="line"><span>Original price</span><span className="mono">{formatINR(q.originalPrice)}</span></div>
              <div className="line"><span>Swap difference</span><span className="mono">{q.delta === 0 ? '—' : `${q.delta > 0 ? '+' : '−'}${formatINR(Math.abs(q.delta))}`}</span></div>
              <div className="line grand"><span>Final price</span><span className="mono" aria-live="polite">{formatINR(q.finalPrice)}</span></div>
              <div className="line muted"><span>MRP</span><span className="mono"><s>{formatINR(q.mrp)}</s></span></div>
            </div>
            {useServer ? <div className="callout ok" style={{ fontSize: 13 }}><Icon name="check" size={14} /> Priced by the shop server (same engine as checkout).</div>
              : <div className="callout" style={{ fontSize: 13 }}>
                {server.state === 'error' ? <span className="err-text">{server.message}</span> : server.state === 'loading' ? 'Asking the server…' : combo && combo.status !== 'active' ? 'Calculated here with the same formula. Publish the combo to verify the price with the shop server.' : dirty && combo ? 'Calculated here. Save your changes to verify the price with the shop server.' : 'Calculated here with the same formula. Save and publish to verify with the shop server.'}
                {!q.complete ? <div className="warn-text">Some product prices are unknown yet; the total may be incomplete.</div> : null}
              </div>}
          </div>
        )}
      </Card>
    </aside>
  )
}
