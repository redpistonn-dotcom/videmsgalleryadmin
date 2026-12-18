import { useMemo, useState } from 'react'
import { api, uniqueFieldErrors } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { couponState, couponSummary } from '../lib/coupons.js'
import { addDays, formatDateTime, formatINR, formatNumber, isoToIstLocal, istDate, istLocalToIso, parseIntStrict, parseMoney } from '../lib/format.js'
import { useDebounced, usePageTitle, useQuery } from '../lib/hooks.js'
import { hasErrors, validateCoupon } from '../lib/validators.js'
import { Button, Card, Check, Chip, ConfirmDialog, DataTable, EmptyState, Field, Icon, IconButton, Input, Modal, MoneyInput, PageHeader, PercentInput, Select, Switch, Textarea, useToast } from '../ui/index.jsx'

const STATE = { live: ['ok', 'Live'], scheduled: ['info', 'Scheduled'], expired: ['neutral', 'Expired'], inactive: ['neutral', 'Inactive'], used_up: ['warn', 'Used up'] }

export const BLANK = { code: '', description: '', discountType: 'percent', value: '', minSubtotal: '', maxDiscount: '', startsAt: '', endsAt: '', usageLimitTotal: '', usageLimitPerCustomer: '', firstOrderOnly: false, excludeSale: false, categories: [], products: [], combos: [], isActive: true }

export const fromCoupon = (c) => ({
  code: c.code, description: c.description || '', discountType: c.discountType, value: String(c.value), minSubtotal: c.minSubtotal ? String(c.minSubtotal) : '', maxDiscount: c.maxDiscount ? String(c.maxDiscount) : '',
  startsAt: isoToIstLocal(c.startsAt), endsAt: isoToIstLocal(c.endsAt), usageLimitTotal: c.usageLimitTotal ? String(c.usageLimitTotal) : '', usageLimitPerCustomer: c.usageLimitPerCustomer ? String(c.usageLimitPerCustomer) : '',
  firstOrderOnly: !!c.firstOrderOnly, excludeSale: !!c.rules?.excludeSale, categories: c.rules?.categories || [], products: c.rules?.products || [], combos: c.rules?.combos || [], isActive: c.isActive,
})
export function toCouponBody(f) {
  const rules = {}
  if (f.categories.length) rules.categories = f.categories
  if (f.products.length) rules.products = f.products
  if (f.combos.length) rules.combos = f.combos
  if (f.excludeSale) rules.excludeSale = true
  return {
    code: f.code.trim().toUpperCase(), description: f.description.trim() || null, discountType: f.discountType, value: parseMoney(f.value),
    minSubtotal: f.minSubtotal === '' ? 0 : parseMoney(f.minSubtotal), maxDiscount: f.discountType === 'percent' && f.maxDiscount !== '' ? parseMoney(f.maxDiscount) : null,
    startsAt: istLocalToIso(f.startsAt), endsAt: istLocalToIso(f.endsAt),
    usageLimitTotal: f.usageLimitTotal === '' ? null : parseIntStrict(f.usageLimitTotal), usageLimitPerCustomer: f.usageLimitPerCustomer === '' ? null : parseIntStrict(f.usageLimitPerCustomer),
    firstOrderOnly: f.firstOrderOnly, rules, isActive: f.isActive,
  }
}
/** Coupon-shaped object from the form, for the live summary sentence. */
const previewOf = (f) => ({ discountType: f.discountType, value: parseMoney(f.value) ?? 0, minSubtotal: parseMoney(f.minSubtotal) || 0, maxDiscount: f.discountType === 'percent' ? parseMoney(f.maxDiscount) : null, startsAt: istLocalToIso(f.startsAt), endsAt: istLocalToIso(f.endsAt), usageLimitTotal: parseIntStrict(f.usageLimitTotal), usageLimitPerCustomer: parseIntStrict(f.usageLimitPerCustomer), firstOrderOnly: f.firstOrderOnly, rules: { categories: f.categories, products: f.products, combos: f.combos, excludeSale: f.excludeSale } })

export default function Coupons() {
  usePageTitle('Coupons')
  const { can } = useAuth()
  const toast = useToast()
  const { data, error, loading, reload, setData } = useQuery((signal) => api.get('/admin/coupons', undefined, { signal }), [])
  const from = addDays(istDate(), -364)
  const perf = useQuery((signal) => api.get('/admin/analytics/coupons', { from, to: istDate() }, { signal }), [])
  const perfBy = useMemo(() => new Map((perf.data?.items || []).map((p) => [p.code, p])), [perf.data])
  const [edit, setEdit] = useState(null)
  const [off, setOff] = useState(null)
  const [busy, setBusy] = useState(false)

  const toggle = async (c, isActive) => {
    setData((d) => ({ ...d, items: d.items.map((x) => (x.id === c.id ? { ...x, isActive } : x)) }))
    try { await api.put(`/admin/coupons/${c.id}`, { isActive }); toast.success(`${c.code} is now ${isActive ? 'active' : 'inactive'}.`) } catch (e) { toast.error(e.message); reload() }
  }
  const deactivate = async () => {
    setBusy(true)
    try { await api.del(`/admin/coupons/${off.id}`); toast.success(`${off.code} deactivated. Existing orders keep their discount.`); setOff(null); reload() } catch (e) { toast.error(e.message); setOff(null) } finally { setBusy(false) }
  }

  const cols = [
    { key: 'code', header: 'Coupon', cell: (c) => <div><b className="mono">{c.code}</b><div className="cell-sub" style={{ maxWidth: 420 }}>{couponSummary(c)}</div></div> },
    { key: 'state', header: 'State', cell: (c) => { const [tone, label] = STATE[couponState(c)]; return <Chip tone={tone}>{label}</Chip> } },
    { key: 'used', header: 'Used', num: true, cell: (c) => <span>{formatNumber(c.usedCount)}{c.usageLimitTotal ? ` / ${formatNumber(c.usageLimitTotal)}` : ''}</span> },
    { key: 'perf', header: 'Last 12 months', num: true, cell: (c) => { const p = perfBy.get(c.code); return p ? <div><div>{formatNumber(p.uses)} orders</div><div className="cell-sub">{formatINR(p.discountGiven)} off · {formatINR(p.revenue)} revenue</div></div> : <span className="muted">No orders yet</span> } },
    { key: 'active', header: 'Active', cell: (c) => <Switch label={<span className="sr-only">Coupon {c.code} active</span>} checked={c.isActive} disabled={!can.write} onChange={(v) => toggle(c, v)} /> },
    { key: 'actions', header: <span className="sr-only">Actions</span>, label: '', cell: (c) => can.write ? <div className="row" style={{ justifyContent: 'flex-end' }}><IconButton label={`Edit ${c.code}`} icon="edit" onClick={() => setEdit(c)} /><IconButton label={`Deactivate ${c.code}`} icon="trash" danger disabled={!c.isActive} onClick={() => setOff(c)} /></div> : null },
  ]
  return (
    <>
      <PageHeader title="Coupons" subtitle="Discount codes customers enter at checkout. Rules are checked again on the server when the order is placed." actions={can.write ? <Button variant="primary" icon="plus" onClick={() => setEdit({})}>New coupon</Button> : null} />
      <Card pad={false}>
        <DataTable columns={cols} rows={data?.items} loading={loading} error={error} onRetry={reload} caption="Coupons"
          empty={<EmptyState icon="coupon" title="No coupons yet" action={can.write ? <Button variant="primary" onClick={() => setEdit({})}>Create a coupon</Button> : null}>Create a code such as DIWALI10 to run a promotion.</EmptyState>} />
      </Card>
      {edit ? <CouponModal key={edit.id || 'new'} coupon={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); toast.success('Coupon saved.'); reload(); perf.reload() }} /> : null}
      <ConfirmDialog open={!!off} title="Deactivate this coupon?" confirmLabel="Deactivate" danger busy={busy} onConfirm={deactivate} onCancel={() => setOff(null)}><p><b className="mono">{off?.code}</b> will stop working at checkout. Orders already placed keep their discount. You can switch it back on at any time.</p></ConfirmDialog>
    </>
  )
}

function CouponModal({ coupon, onClose, onSaved }) {
  const isEdit = !!coupon.id
  const initial = useMemo(() => (isEdit ? fromCoupon(coupon) : BLANK), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState(initial)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const dirty = JSON.stringify(f) !== JSON.stringify(initial)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const cats = useQuery((signal) => api.get('/admin/categories', undefined, { signal }), [])
  const combos = useQuery((signal) => api.get('/admin/combos', undefined, { signal }), [])
  const tryClose = () => (dirty && !busy ? setConfirmClose(true) : onClose())
  const toggleIn = (k, v) => setF((s) => ({ ...s, [k]: s[k].includes(v) ? s[k].filter((x) => x !== v) : [...s[k], v] }))

  const submit = async (e) => {
    e.preventDefault()
    const errs = validateCoupon(f, { isNew: !isEdit })
    setErrors(errs)
    if (hasErrors(errs)) return
    setBusy(true)
    try {
      const body = toCouponBody(f)
      if (isEdit) { delete body.code; await api.put(`/admin/coupons/${coupon.id}`, body) } else await api.post('/admin/coupons', body)
      onSaved()
    } catch (er) {
      const fe = { ...er.fieldErrors, ...uniqueFieldErrors(er) }
      if (er.status === 422 && !Object.keys(fe).length) fe.form = er.message
      setErrors({ ...fe, form: Object.keys(fe).length ? fe.form : er.message })
    } finally { setBusy(false) }
  }
  const summary = parseMoney(f.value) ? couponSummary(previewOf(f)) : 'Enter the discount below to see a plain-English summary of this coupon.'

  return (
    <>
      <Modal open wide onClose={tryClose} dismissible={!busy} title={isEdit ? `Edit ${coupon.code}` : 'New coupon'}
        footer={<><Button onClick={tryClose} disabled={busy}>Cancel</Button><Button variant="primary" type="submit" form="coupon-form" loading={busy}>Save coupon</Button></>}>
        <form id="coupon-form" onSubmit={submit} noValidate className="stack">
          {errors.form ? <div className="form-error" role="alert">{errors.form}</div> : null}
          <div className="callout ok" aria-live="polite"><div className="eyebrow">What this coupon does</div>{summary}</div>
          <div className="form-grid">
            <Field label="Code" error={errors.code} hint={isEdit ? 'The code cannot be changed after creation' : 'Letters, digits, _ or -. Customers type it at checkout.'} required><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} maxLength={30} disabled={isEdit} autoComplete="off" data-autofocus /></Field>
            <Field label="Discount type" required><Select value={f.discountType} onChange={set('discountType')} options={[{ value: 'percent', label: 'Percent off' }, { value: 'fixed', label: 'Fixed rupees off' }]} /></Field>
            <Field label={f.discountType === 'percent' ? 'Percent off' : 'Rupees off'} error={errors.value} hint={f.discountType === 'percent' ? 'Whole number, 1-100' : undefined} required>
              {f.discountType === 'percent' ? <PercentInput value={f.value} onChange={set('value')} /> : <MoneyInput value={f.value} onChange={set('value')} />}
            </Field>
            <Field label="Minimum order" error={errors.minSubtotal} hint="Blank = no minimum"><MoneyInput value={f.minSubtotal} onChange={set('minSubtotal')} /></Field>
            {f.discountType === 'percent' ? <Field label="Maximum discount" error={errors.maxDiscount} hint="Cap for percent coupons. Blank = no cap"><MoneyInput value={f.maxDiscount} onChange={set('maxDiscount')} /></Field> : null}
            <Field label="Description" error={errors.description} hint="Only visible to you" className="full"><Input value={f.description} onChange={set('description')} maxLength={300} /></Field>
          </div>
          <fieldset className="card card-pad" style={{ margin: 0 }}>
            <legend className="eyebrow" style={{ padding: '0 6px' }}>Validity and limits (IST)</legend>
            <div className="form-grid">
              <Field label="Starts" error={errors.startsAt} hint="Blank = starts immediately"><Input type="datetime-local" value={f.startsAt} onChange={set('startsAt')} /></Field>
              <Field label="Ends" error={errors.endsAt} hint="Blank = never expires"><Input type="datetime-local" value={f.endsAt} min={f.startsAt || undefined} onChange={set('endsAt')} /></Field>
              <Field label="Total uses allowed" error={errors.usageLimitTotal} hint="Blank = unlimited"><Input inputMode="numeric" value={f.usageLimitTotal} onChange={set('usageLimitTotal')} /></Field>
              <Field label="Uses per customer" error={errors.usageLimitPerCustomer} hint="Blank = unlimited"><Input inputMode="numeric" value={f.usageLimitPerCustomer} onChange={set('usageLimitPerCustomer')} /></Field>
              <div className="full"><Check label="First order only" description="Only customers who have never ordered before (checked by phone number)" checked={f.firstOrderOnly} onChange={(e) => setF({ ...f, firstOrderOnly: e.target.checked })} /></div>
            </div>
          </fieldset>
          <fieldset className="card card-pad" style={{ margin: 0 }}>
            <legend className="eyebrow" style={{ padding: '0 6px' }}>Who and what it applies to</legend>
            <p className="muted" style={{ marginBottom: 8, fontSize: 13 }}>Leave everything unticked to apply to the whole cart.</p>
            <div className="stack">
              <Check label="Exclude items already on sale" description="Products whose price is below their MRP are not discounted" checked={f.excludeSale} onChange={(e) => setF({ ...f, excludeSale: e.target.checked })} />
              <PickList legend="Only these categories" loading={cats.loading} error={cats.error} items={(cats.data?.items || []).map((c) => ({ value: c.slug, label: c.name }))} selected={f.categories} onToggle={(v) => toggleIn('categories', v)} />
              <PickList legend="Only these combos" loading={combos.loading} error={combos.error} items={(combos.data?.items || []).map((c) => ({ value: c.slug, label: c.name }))} selected={f.combos} onToggle={(v) => toggleIn('combos', v)} />
              <SkuPicker selected={f.products} onAdd={(sku) => setF((s) => (s.products.includes(sku) ? s : { ...s, products: [...s.products, sku] }))} onRemove={(sku) => toggleIn('products', sku)} />
            </div>
          </fieldset>
          <Switch label={f.isActive ? 'Active: customers can use it' : 'Inactive'} checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} />
        </form>
      </Modal>
      <ConfirmDialog open={confirmClose} title="Discard changes?" confirmLabel="Discard" danger onConfirm={onClose} onCancel={() => setConfirmClose(false)}><p>Your edits to this coupon have not been saved.</p></ConfirmDialog>
    </>
  )
}

function PickList({ legend, items, selected, onToggle, loading, error }) {
  return (
    <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
      <legend className="label" style={{ fontWeight: 600, fontSize: 12.5 }}>{legend}{selected.length ? ` (${selected.length})` : ''}</legend>
      {error ? <span className="err-text">{error.message}</span> : loading ? <span className="muted">Loading…</span> : !items.length ? <span className="muted">None available yet.</span> : (
        <div className="opt-list" style={{ marginTop: 6 }}>
          {items.map((i) => <label key={i.value} className="opt-pill" style={{ padding: '4px 12px 4px 8px', gap: 8, cursor: 'pointer', background: selected.includes(i.value) ? 'var(--red-tint)' : undefined, borderColor: selected.includes(i.value) ? 'var(--red)' : undefined }}><input type="checkbox" checked={selected.includes(i.value)} onChange={() => onToggle(i.value)} style={{ accentColor: 'var(--red)', width: 18, height: 18 }} />{i.label}</label>)}
        </div>
      )}
    </fieldset>
  )
}

function SkuPicker({ selected, onAdd, onRemove }) {
  const [q, setQ] = useState('')
  const dq = useDebounced(q, 300)
  const { data } = useQuery((signal) => (dq.trim().length >= 2 ? api.get('/admin/products', { q: dq.trim(), limit: 6 }, { signal }) : Promise.resolve(null)), [dq])
  return (
    <div className="field">
      <label htmlFor="sku-q" style={{ fontWeight: 600, fontSize: 12.5 }}>Only these products {selected.length ? `(${selected.length})` : ''}</label>
      {selected.length ? <div className="tag-list">{selected.map((s) => <span className="pin" key={s}>{s}<button type="button" aria-label={`Remove ${s}`} onClick={() => onRemove(s)}><Icon name="close" /></button></span>)}</div> : null}
      <div className="searchbox"><Icon name="search" /><input id="sku-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }} placeholder="Search a product to add by SKU" autoComplete="off" /></div>
      {data?.items.length ? <ul className="stack" style={{ gap: 4 }}>{data.items.map((p) => <li key={p.id} className="row between card" style={{ padding: '4px 4px 4px 12px' }}><span><b>{p.name}</b> <span className="muted mono">{p.sku}</span></span><Button size="sm" disabled={selected.includes(p.sku)} onClick={() => onAdd(p.sku)}>{selected.includes(p.sku) ? 'Added' : 'Add'}</Button></li>)}</ul> : null}
    </div>
  )
}
