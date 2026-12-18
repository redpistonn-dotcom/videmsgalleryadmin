import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, uniqueFieldErrors } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { formatINR, formatNumber, parseMoney } from '../lib/format.js'
import { usePageTitle, useQuery } from '../lib/hooks.js'
import { BLANK_PRODUCT, duplicateSpecKeys, parseSignedMoney, tabsWithErrors, toBody, toForm } from '../lib/productForm.js'
import { hasErrors, validateProduct } from '../lib/validators.js'
import { Button, Card, Chip, ConfirmDialog, EmptyState, ErrorState, Field, Icon, IconButton, Input, LoadingBlock, MoneyInput, Modal, PageHeader, Select, Switch, TabPanel, Tabs, Textarea, UnsavedGuard, useToast } from '../ui/index.jsx'
import { AdjustStockModal, MovementsDrawer } from '../ui/Stock.jsx'
import ProductImages from './ProductImages.jsx'

const SPEC_HINTS = ['Dimensions (W x D x H)', 'Seating capacity', 'Weight', 'Warranty', 'Finish', 'Assembly', 'Care']

export default function ProductEdit() {
  const { id } = useParams()
  const isNew = !id
  const { can } = useAuth()
  const nav = useNavigate()
  const toast = useToast()
  const [sp, setSp] = useSearchParams()
  const tab = sp.get('tab') || 'basics'
  const setTab = (t) => setSp((p) => { const n = new URLSearchParams(p); n.set('tab', t); return n }, { replace: true })

  const cats = useQuery((signal) => api.get('/admin/categories', undefined, { signal }), [])
  const settingsQ = useQuery((signal) => api.get('/admin/settings', undefined, { signal }).catch(() => null), [])
  const inv = settingsQ.data?.settings?.invoice || {}
  const taxDefaults = { hsn: inv.defaultHsn || '', rate: inv.defaultGstRate != null ? String(inv.defaultGstRate) : '' }
  const prod = useQuery((signal) => (isNew ? Promise.resolve(null) : api.get(`/admin/products/${id}`, undefined, { signal })), [id])
  const [product, setProduct] = useState(null)
  const [f, setF] = useState(BLANK_PRODUCT)
  const [saved, setSaved] = useState(JSON.stringify(BLANK_PRODUCT))
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [dupOpen, setDupOpen] = useState(false)
  const [delOpen, setDelOpen] = useState(false)
  const [delErr, setDelErr] = useState('')
  const [archiveErr, setArchiveErr] = useState('')

  useEffect(() => {
    if (prod.data) { setProduct(prod.data); const nf = toForm(prod.data); setF(nf); setSaved(JSON.stringify(nf)) }
    if (isNew) { setProduct(null); setF(BLANK_PRODUCT); setSaved(JSON.stringify(BLANK_PRODUCT)) }
  }, [prod.data, isNew])
  usePageTitle(isNew ? 'New product' : product?.name || 'Product')

  const dirty = JSON.stringify(f) !== saved
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: typeof e === 'string' ? e : e.target.value }))
  const catOptions = useMemo(() => {
    const items = cats.data?.items || []
    const byId = new Map(items.map((c) => [c.id, c]))
    return items.map((c) => ({ value: c.id, label: c.parentId && byId.get(c.parentId) ? `${byId.get(c.parentId).name} › ${c.name}` : c.name })).sort((a, b) => a.label.localeCompare(b.label))
  }, [cats.data])

  const save = async (e) => {
    e?.preventDefault()
    const errs = validateProduct(f, { isNew })
    const dups = duplicateSpecKeys(f.specs)
    if (dups.size) errs.specs = `Duplicate spec name: ${[...dups].join(', ')}`
    setErrors(errs)
    setFormError('')
    if (hasErrors(errs)) {
      const first = [...tabsWithErrors(errs)][0]
      if (first) setTab(first)
      setFormError('Please fix the highlighted fields.')
      return
    }
    setBusy(true)
    try {
      const body = toBody(f, { isNew })
      if (isNew) {
        const r = await api.post('/admin/products', body)
        setSaved(JSON.stringify(f)) // so the unsaved-changes guard lets us navigate
        toast.success(`${r.name} created. Add images next.`)
        setTimeout(() => nav(`/products/${r.id}?tab=images`, { replace: true }), 0)
      } else {
        const r = await api.put(`/admin/products/${id}`, body)
        setProduct(r)
        const nf = toForm(r)
        setF(nf); setSaved(JSON.stringify(nf))
        toast.success('Product saved.')
      }
    } catch (er) {
      const fe = { ...er.fieldErrors, ...uniqueFieldErrors(er) }
      if (er.code === 'INVALID_PRICE') fe.mrp = 'MRP must be at least the selling price'
      if (er.code === 'PRODUCT_IN_COMBO') {
        const list = Array.isArray(er.details) ? er.details.map((d) => d.name).join(', ') : ''
        fe.status = `This product is used by active combo(s)${list ? `: ${list}` : ''}. Remove it from them first.`
      }
      setErrors(fe)
      if (Object.keys(fe).length) { const first = [...tabsWithErrors(fe)][0]; if (first) setTab(first) }
      setFormError(Object.keys(fe).length ? 'The server rejected some fields. Check the highlighted ones.' : er.message)
    } finally { setBusy(false) }
  }

  const archive = async () => {
    setBusy(true); setArchiveErr('')
    try {
      await api.del(`/admin/products/${id}`)
      toast.success('Product archived.')
      setSaved(JSON.stringify(f))
      setTimeout(() => nav('/products'), 0)
    } catch (er) {
      setArchiveErr(er.code === 'PRODUCT_IN_COMBO' ? `This product is used by active combos: ${(er.details || []).map((d) => d.name).join(', ')}. Remove it from them first.` : er.message)
    } finally { setBusy(false) }
  }

  const duplicate = async () => {
    setBusy(true)
    try {
      const copy = await api.post(`/admin/products/${id}/duplicate`, {})
      setDupOpen(false)
      toast.success(`Copy created as a draft: ${copy.name} (${copy.sku}). Change its name and SKU, then publish it.`)
      nav(`/products/${copy.id}`)
    } catch (er) { toast.error(er.message) } finally { setBusy(false) }
  }
  const deleteForGood = async () => {
    setBusy(true); setDelErr('')
    try {
      await api.del(`/admin/products/${id}/permanent`)
      toast.success(`${product.name} was deleted.`)
      setSaved(JSON.stringify(f))
      setTimeout(() => nav('/products?status=archived'), 0)
    } catch (er) {
      setDelErr(er.code === 'PRODUCT_IN_COMBO' ? `It is still part of these combos: ${(er.details || []).map((d) => d.name).join(', ')}. Remove it from them first.` : er.message)
    } finally { setBusy(false) }
  }

  if (!isNew && prod.error && !product) return <Card><ErrorState error={prod.error} onRetry={prod.reload} title={prod.error.status === 404 ? 'Product not found' : undefined} /></Card>
  if (!isNew && !product) return <Card><LoadingBlock lines={8} label="Loading product" /></Card>

  const bad = tabsWithErrors(errors)
  const tabs = [
    { id: 'basics', label: 'Basics', invalid: bad.has('basics') }, { id: 'pricing', label: 'Pricing', invalid: bad.has('pricing') },
    { id: 'images', label: 'Images' }, { id: 'finishes', label: 'Finishes' }, { id: 'specs', label: 'Specs', invalid: bad.has('specs') },
    { id: 'stock', label: 'Stock', invalid: bad.has('stock') }, { id: 'seo', label: 'SEO', invalid: bad.has('seo') },
  ]
  const ro = !can.write
  const price = parseMoney(f.price)
  const mrp = parseMoney(f.mrp)
  const off = price !== null && mrp !== null && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0

  return (
    <>
      <UnsavedGuard dirty={dirty && !busy} />
      <PageHeader back={{ to: '/products', label: 'All products' }} title={isNew ? 'New product' : product.name}
        subtitle={isNew ? 'Fill in the basics, then add images and finishes once the product is saved.' : `${product.sku} · ${product.categoryName}`}
        actions={!isNew && can.write ? <>
          <Button icon="copy" onClick={() => setDupOpen(true)}>Duplicate</Button>
          {product.status !== 'archived' ? <Button variant="outline-danger" onClick={() => { setArchiveOpen(true); setArchiveErr('') }}>Archive</Button>
            : <Button variant="outline-danger" icon="trash" onClick={() => { setDelOpen(true); setDelErr('') }}>Delete permanently</Button>}
        </> : null} />
      {ro ? <div className="callout info" style={{ marginBottom: 16 }}>You have view-only access to the catalogue. Stock can still be adjusted from the Stock tab.</div> : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab} label="Product sections" />

      <form onSubmit={save} noValidate>
        <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          {formError ? <div className="form-error" role="alert" style={{ marginBottom: 16 }}>{formError}</div> : null}

          <TabPanel id="basics" value={tab}>
            <Card><div className="form-grid">
              <Field label="Product name" error={errors.name} required className="full"><Input value={f.name} onChange={set('name')} maxLength={200} autoComplete="off" /></Field>
              <Field label="SKU" error={errors.sku} hint="Unique stock code, e.g. VG-1001" required><Input value={f.sku} onChange={set('sku')} maxLength={40} autoComplete="off" /></Field>
              <Field label="URL slug" error={errors.slug} hint="Leave blank to generate it from the name"><Input value={f.slug} onChange={set('slug')} maxLength={120} autoComplete="off" /></Field>
              <Field label="Category" error={errors.categoryId} required><Select value={f.categoryId} onChange={set('categoryId')} placeholder="Choose a category" options={catOptions} /></Field>
              <Field label="Status" error={errors.status} hint="Only Active products appear in the shop"><Select value={f.status} onChange={set('status')} options={[{ value: 'draft', label: 'Draft (hidden)' }, { value: 'active', label: 'Active (visible)' }, { value: 'archived', label: 'Archived (hidden)' }]} /></Field>
              <Field label="Material" error={errors.material}><Input value={f.material} onChange={set('material')} maxLength={200} placeholder="e.g. Sheesham wood, velvet" /></Field>
              <Field label="Tag" error={errors.tag} hint="Short badge such as New or Bestseller"><Input value={f.tag} onChange={set('tag')} maxLength={30} /></Field>
              <Field label="Kind" error={errors.kind} hint="Used for the storefront illustration (e.g. sofa, bed)"><Input value={f.kind} onChange={set('kind')} maxLength={40} /></Field>
              <Field label="Accent colour" error={errors.tone} hint="Optional, like #7B1E2E">
                <ColorInput value={f.tone} onChange={(v) => setF((s) => ({ ...s, tone: v }))} />
              </Field>
              <Field label="Description" error={errors.description} hint={`${f.description.length}/5000`} className="full"><Textarea value={f.description} onChange={set('description')} maxLength={5000} style={{ minHeight: 140 }} /></Field>
            </div></Card>
          </TabPanel>

          <TabPanel id="pricing" value={tab}>
            <Card><div className="form-grid">
              <Field label="Selling price" error={errors.price} hint="What customers pay, in rupees" required><MoneyInput value={f.price} onChange={set('price')} /></Field>
              <Field label="MRP" error={errors.mrp} hint="Printed price; must be at least the selling price" required><MoneyInput value={f.mrp} onChange={set('mrp')} /></Field>
              <div className="full callout">
                {price !== null && mrp !== null ? <>Customers see <b>{formatINR(price)}</b>{off ? <> with <b className="ok-text">{off}% off</b> the MRP of <s>{formatINR(mrp)}</s></> : ' with no discount shown'}.</> : 'Enter both prices to preview the discount.'}
                <div className="muted" style={{ marginTop: 4 }}>Finish price differences are set on the Finishes tab.</div>
              </div>
            </div></Card>
            <Card title="Tax (GST)" style={{ marginTop: 16 }}>
              <div className="form-grid">
                <Field label="HSN code" error={errors.hsnCode} hint={`Printed on the GST invoice. Leave blank to use the shop default${taxDefaults.hsn ? ` (${taxDefaults.hsn})` : ''}.`}>
                  <Input value={f.hsnCode} onChange={set('hsnCode')} inputMode="numeric" maxLength={8} placeholder={taxDefaults.hsn || 'e.g. 9403'} autoComplete="off" />
                </Field>
                <Field label="GST rate" error={errors.gstRate} hint="Prices include GST; the invoice splits it out.">
                  <Select value={f.gstRate === '' ? '' : String(f.gstRate)} onChange={set('gstRate')} options={[{ value: '', label: `Shop default${taxDefaults.rate !== '' ? ` (${taxDefaults.rate}%)` : ''}` }, ...[0, 5, 12, 18, 28].map((r) => ({ value: String(r), label: `${r}%` }))]} />
                </Field>
                <p className="full muted" style={{ fontSize: 13 }}>Shop defaults are set in Settings, Invoice &amp; GST. Furniture is usually HSN 9401 (seating) or 9403 (other furniture).</p>
              </div>
            </Card>
          </TabPanel>

          <TabPanel id="specs" value={tab}><SpecsTab f={f} setF={setF} error={errors.specs} /></TabPanel>
          <TabPanel id="seo" value={tab}>
            <Card><div className="form-grid">
              <Field label="Meta title" error={errors.metaTitle} hint={`${f.metaTitle.length}/200. Shown in search results; about 60 characters works best.`} className="full"><Input value={f.metaTitle} onChange={set('metaTitle')} maxLength={200} /></Field>
              <Field label="Meta description" error={errors.metaDescription} hint={`${f.metaDescription.length}/400. About 155 characters works best.`} className="full"><Textarea value={f.metaDescription} onChange={set('metaDescription')} maxLength={400} /></Field>
              <div className="full callout" aria-label="Search result preview">
                <div className="eyebrow">Search preview</div>
                <div style={{ color: '#1a0dab', fontSize: 18 }}>{f.metaTitle || f.name || 'Product title'}</div>
                <div className="muted">{f.metaDescription || f.description.slice(0, 155) || 'The description shown under the title in search results.'}</div>
              </div>
            </div></Card>
          </TabPanel>

          {isNew && tab === 'stock' ? (
            <TabPanel id="stock" value={tab}>
              <Card><div className="form-grid">
                <Field label="Opening stock" error={errors.stock} hint="Units on hand right now. Change it later with a stock adjustment."><Input inputMode="numeric" value={f.stock} onChange={set('stock')} /></Field>
                <Field label="Low-stock threshold" error={errors.lowStockThreshold} hint="Flag the product as low when available units reach this number"><Input inputMode="numeric" value={f.lowStockThreshold} onChange={set('lowStockThreshold')} /></Field>
              </div></Card>
            </TabPanel>
          ) : null}
        </fieldset>

        {!ro && ['basics', 'pricing', 'specs', 'seo', 'stock'].includes(tab) && !(tab === 'stock' && !isNew) ? (
          <div className="sticky-actions">
            <Button type="submit" variant="primary" loading={busy}>{isNew ? 'Create product' : 'Save changes'}</Button>
            <Button onClick={() => nav('/products')} disabled={busy}>{dirty ? 'Cancel' : 'Back to list'}</Button>
            {dirty ? <span className="unsaved-dot" role="status">Unsaved changes</span> : null}
          </div>
        ) : null}
      </form>

      {!isNew && tab === 'stock' ? <StockTab product={product} onProduct={setProduct} /> : null}
      {tab === 'images' ? (isNew ? <NeedsSave what="images" /> : <ProductImages product={product} onProduct={setProduct} ro={ro} />) : null}
      {tab === 'finishes' ? (isNew ? <NeedsSave what="finishes" /> : <FinishesTab product={product} onProduct={setProduct} ro={ro} />) : null}

      <ConfirmDialog open={dupOpen} title="Duplicate this product?" confirmLabel="Create copy" busy={busy} onConfirm={duplicate} onCancel={() => setDupOpen(false)}>
        <p>A draft copy of <b>{product?.name}</b> is created with the same details, finishes, specs and photos, and no stock. {dirty ? 'Unsaved changes on this page are not included.' : ''}</p>
      </ConfirmDialog>
      <ConfirmDialog open={delOpen} title="Delete this product for good?" confirmLabel="Delete permanently" danger busy={busy} onConfirm={deleteForGood} onCancel={() => setDelOpen(false)}>
        <p><b>{product?.name}</b>, its photos, reviews and wishlist entries are removed. This cannot be undone.</p>
        <p className="muted">Products that were ever ordered are kept for your records and stay archived (hidden from the shop).</p>
        {delErr ? <div className="form-error" role="alert">{delErr}</div> : null}
      </ConfirmDialog>
      <ConfirmDialog open={archiveOpen} title="Archive this product?" confirmLabel="Archive product" danger busy={busy} onConfirm={archive} onCancel={() => setArchiveOpen(false)}>
        <p><b>{product?.name}</b> will be hidden from the shop. Existing orders are unaffected. You can restore it by setting the status back to Active.</p>
        {archiveErr ? <div className="form-error" role="alert">{archiveErr}</div> : null}
      </ConfirmDialog>
    </>
  )
}

function NeedsSave({ what }) {
  return <Card><EmptyState icon="package" title={`Save the product first`}>Open the Basics and Pricing tabs, fill them in and choose Create product. You will land back here to add {what}.</EmptyState></Card>
}

function ColorInput({ value, onChange, ...rest }) {
  const valid = /^#[0-9a-fA-F]{6}$/.test(value)
  return (
    <div className="color-row">
      <input type="color" aria-label="Pick a colour" value={valid ? value : '#7b1e2e'} onChange={(e) => onChange(e.target.value.toUpperCase())} />
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder="#7B1E2E" maxLength={7} autoComplete="off" {...rest} />
    </div>
  )
}

/* ───────── Specs ───────── */
function SpecsTab({ f, setF, error }) {
  const rows = f.specs
  const update = (id, patch) => setF((s) => ({ ...s, specs: s.specs.map((r) => (r.id === id ? { ...r, ...patch } : r)) }))
  const add = () => setF((s) => ({ ...s, specs: [...s.specs, { id: `n${Date.now()}${s.specs.length}`, key: '', value: '', type: 'string' }] }))
  const dups = duplicateSpecKeys(rows)
  return (
    <Card title="Specifications" actions={<Button size="sm" icon="plus" onClick={add} disabled={rows.length >= 40}>Add spec</Button>}>
      <datalist id="spec-hints">{SPEC_HINTS.map((h) => <option key={h} value={h} />)}</datalist>
      {error ? <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{error}</div> : null}
      {!rows.length ? <EmptyState icon="file" title="No specifications yet">Add details such as dimensions, weight or warranty. They are shown on the product page.</EmptyState> : (
        <div className="stack" style={{ gap: 12 }}>
          {rows.map((r, i) => (
            <div key={r.id} className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,2fr) auto', alignItems: 'end' }}>
              <Field label={`Spec ${i + 1} name`} error={dups.has(r.key.trim().toLowerCase()) ? 'Duplicate name' : r.key.length > 60 ? 'Max 60 characters' : undefined}><Input list="spec-hints" value={r.key} maxLength={60} onChange={(e) => update(r.id, { key: e.target.value })} /></Field>
              <Field label={`Spec ${i + 1} value`} error={r.value.length > 300 ? 'Max 300 characters' : undefined}><Input value={r.value} maxLength={300} onChange={(e) => update(r.id, { value: e.target.value })} /></Field>
              <IconButton label={`Remove spec ${i + 1}`} icon="trash" danger onClick={() => setF((s) => ({ ...s, specs: s.specs.filter((x) => x.id !== r.id) }))} />
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

/* ───────── Stock (existing products) ───────── */
function StockTab({ product, onProduct }) {
  const toast = useToast()
  const { can } = useAuth() // staff adjust quantities; the stock rules (threshold, per-finish counting) need an admin
  const s = product.stock || { onHand: 0, reserved: 0, available: 0, lowStockThreshold: 3 }
  const byFinish = !!product.stockByFinish
  const finishes = (product.finishes || []).map((x) => ({ id: x.id, name: x.name, tone: x.tone, isActive: x.isActive, ...(x.stock || { onHand: 0, reserved: 0, available: 0 }) }))
  const row = { productId: product.id, sku: product.sku, name: product.name, onHand: s.onHand, reserved: s.reserved, available: s.available, stockByFinish: byFinish, finishes }
  const [adjust, setAdjust] = useState(null) // null, or { finishId }
  const [hist, setHist] = useState(false)
  const [thr, setThr] = useState(String(s.lowStockThreshold))
  const [thrErr, setThrErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [modeBusy, setModeBusy] = useState(false)
  const [modeErr, setModeErr] = useState('')
  useEffect(() => { setThr(String(s.lowStockThreshold)) }, [s.lowStockThreshold])
  const refresh = async () => onProduct(await api.get(`/admin/products/${product.id}`))
  const saveThr = async () => {
    if (!/^\d{1,5}$/.test(thr.trim())) { setThrErr('Whole number, 0 or more'); return }
    setThrErr(''); setBusy(true)
    try {
      const r = await api.put(`/admin/inventory/${product.id}/settings`, { lowStockThreshold: Number(thr) })
      onProduct({ ...product, stock: { ...s, lowStockThreshold: r.lowStockThreshold } })
      toast.success('Low-stock threshold saved.')
    } catch (e) { setThrErr(e.message) } finally { setBusy(false) }
  }
  const setMode = async (on) => {
    setModeErr(''); setModeBusy(true)
    try {
      await api.put(`/admin/inventory/${product.id}/settings`, { stockByFinish: on })
      await refresh()
      toast.success(on ? 'Stock is now counted per finish. All units were put on the first finish: adjust each finish to split them.' : 'Stock is counted for the product as a whole again.')
    } catch (e) {
      setModeErr(e.code === 'NO_FINISHES' ? 'Add at least one active finish on the Finishes tab first.' : e.code === 'STOCK_RESERVED' ? `${e.message}.` : e.message)
    } finally { setModeBusy(false) }
  }
  return (
    <Card title="Stock">
      <div className="grid cols-3 stock-stats" style={{ marginBottom: 16 }}>
        {[['On hand', s.onHand], ['Reserved by open orders', s.reserved], ['Available to sell', s.available]].map(([l, v]) => <div key={l} className="card stat"><span className="label">{l}{byFinish ? ' (all finishes)' : ''}</span><span className="value">{formatNumber(v)}</span></div>)}
      </div>
      <div className="field" style={{ marginBottom: 16 }}>
        <Switch label="Count stock per finish" checked={byFinish} disabled={modeBusy || !can.write} onChange={setMode} />
        <div className="hint">{byFinish ? 'Each finish has its own count; customers cannot order a finish that has run out. Combos take units from the first finish.' : 'Turn on when finishes are stocked separately (for example Teak and Walnut).'}</div>
        {modeErr ? <div className="err" role="alert"><Icon name="alert" size={16} />{modeErr}</div> : null}
      </div>
      {byFinish ? (
        <div className="table-wrap" style={{ marginBottom: 16 }}>
          <table className="data">
            <caption className="sr-only">Stock per finish</caption>
            <thead><tr><th>Finish</th><th className="num">On hand</th><th className="num">Reserved</th><th className="num">Available</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {finishes.map((x) => (
                <tr key={x.id}>
                  <td><span className="swatch" style={{ background: x.tone || 'var(--cream-2)', display: 'inline-block', verticalAlign: 'middle', marginRight: 8 }} aria-hidden="true" />{x.name}{x.isActive ? null : <span className="muted"> (hidden)</span>}</td>
                  <td className="num">{formatNumber(x.onHand)}</td>
                  <td className="num">{formatNumber(x.reserved)}</td>
                  <td className="num">{x.available === 0 ? <Chip tone="err">Sold out</Chip> : formatNumber(x.available)}</td>
                  <td className="num"><Button size="sm" onClick={() => setAdjust({ finishId: x.id })} aria-label={`Adjust stock of ${x.name}`}>Adjust</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <div className="row" style={{ marginBottom: 16 }}>
        <Button variant="primary" icon="inventory" onClick={() => setAdjust({ finishId: finishes[0]?.id })}>Adjust stock</Button>
        <Button icon="history" onClick={() => setHist(true)}>Stock history</Button>
      </div>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <Field label="Low-stock threshold" error={thrErr} hint="Flag as low when available units reach this number"><Input inputMode="numeric" value={thr} onChange={(e) => setThr(e.target.value)} style={{ maxWidth: 160 }} /></Field>
        <Button onClick={saveThr} loading={busy} disabled={!can.write || thr === String(s.lowStockThreshold)}>Save threshold</Button>
      </div>
      <AdjustStockModal open={!!adjust} row={adjust ? { ...row, finishId: adjust.finishId } : row} onClose={() => setAdjust(null)}
        onDone={async (r) => { setAdjust(null); await refresh(); toast.success(`Stock updated: ${r.onHand} on hand${byFinish ? ' in total' : ''}.`) }} />
      <MovementsDrawer open={hist} row={row} onClose={() => setHist(false)} />
    </Card>
  )
}

/* ───────── Finishes ───────── */
function FinishesTab({ product, onProduct, ro }) {
  const toast = useToast()
  const list = product.finishes || []
  const [edit, setEdit] = useState(null) // null | {} (new) | finish
  const [rm, setRm] = useState(null)
  const [busy, setBusy] = useState(false)
  const del = async () => {
    setBusy(true)
    try { const r = await api.del(`/admin/products/${product.id}/finishes/${rm.id}`); onProduct({ ...product, finishes: r.finishes }); toast.success(`Finish “${rm.name}” deleted.`); setRm(null) } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }
  return (
    <Card title="Finishes" actions={!ro ? <Button size="sm" icon="plus" onClick={() => setEdit({})}>Add finish</Button> : null}>
      <p className="muted" style={{ marginBottom: 12 }}>Finishes are the options customers pick on the product page (wood stain, fabric colour). The price difference is added to the selling price.</p>
      {!list.length ? <EmptyState icon="tag" title="No finishes">This product is sold in a single finish.</EmptyState> : (
        <ul className="stack" style={{ gap: 8 }}>
          {list.map((x) => (
            <li key={x.id} className="row between card" style={{ padding: '10px 14px' }}>
              <span className="row"><span className="swatch" style={{ background: x.tone || 'var(--cream-2)' }} aria-hidden="true" /><b>{x.name}</b>{!x.isActive ? <Chip tone="neutral">Hidden</Chip> : null}</span>
              <span className="row"><span className="mono">{x.priceDelta === 0 ? 'No price change' : `${x.priceDelta > 0 ? '+' : '−'}${formatINR(Math.abs(x.priceDelta))}`}</span>
                {!ro ? <><IconButton label={`Edit finish ${x.name}`} icon="edit" onClick={() => setEdit(x)} /><IconButton label={`Delete finish ${x.name}`} icon="trash" danger onClick={() => setRm(x)} /></> : null}</span>
            </li>
          ))}
        </ul>
      )}
      <FinishModal key={edit?.id || 'new'} open={!!edit} finish={edit} product={product} onClose={() => setEdit(null)} onSaved={(r) => { onProduct({ ...product, finishes: r.finishes }); setEdit(null); toast.success('Finish saved.') }} />
      <ConfirmDialog open={!!rm} title="Delete this finish?" confirmLabel="Delete finish" danger busy={busy} onConfirm={del} onCancel={() => setRm(null)}><p>Customers will no longer be able to choose “{rm?.name}”. Existing orders are not affected.</p></ConfirmDialog>
    </Card>
  )
}

function FinishModal({ open, finish, product, onClose, onSaved }) {
  const isEdit = !!finish?.id
  const [f, setF] = useState({ name: finish?.name || '', tone: finish?.tone || '', priceDelta: finish ? String(finish.priceDelta ?? 0) : '0', isActive: finish?.isActive ?? true })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    const delta = parseSignedMoney(f.priceDelta)
    if (!f.name.trim()) errs.name = 'Enter a name'
    if (delta === null) errs.priceDelta = 'Rupees, may be negative (e.g. -2500)'
    if (f.tone && !/^#[0-9a-fA-F]{6}$/.test(f.tone)) errs.tone = 'Colour must look like #7B1E2E'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const body = { name: f.name.trim(), tone: f.tone || null, priceDelta: delta, isActive: f.isActive }
      const r = isEdit ? await api.put(`/admin/products/${product.id}/finishes/${finish.id}`, body) : await api.post(`/admin/products/${product.id}/finishes`, body)
      onSaved(r)
    } catch (er) {
      setErrors({ ...er.fieldErrors, ...uniqueFieldErrors(er), form: Object.keys(er.fieldErrors).length || er.code === 'CONFLICT' ? undefined : er.message })
    } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={busy ? undefined : onClose} title={isEdit ? 'Edit finish' : 'Add finish'}
      footer={<><Button onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" type="submit" form="finish-form" loading={busy}>Save finish</Button></>}>
      <form id="finish-form" onSubmit={submit} noValidate className="stack">
        {errors.form ? <div className="form-error" role="alert">{errors.form}</div> : null}
        <Field label="Name" error={errors.name} required><Input value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} data-autofocus /></Field>
        <Field label="Swatch colour" error={errors.tone} hint="Optional"><ColorInput value={f.tone} onChange={(v) => setF({ ...f, tone: v })} /></Field>
        <Field label="Price difference" error={errors.priceDelta} hint="Added to the selling price; use a minus for a cheaper finish" required><MoneyInput value={f.priceDelta} onChange={(e) => setF({ ...f, priceDelta: e.target.value })} /></Field>
        <Switch label="Available to customers" checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} />
      </form>
    </Modal>
  )
}
