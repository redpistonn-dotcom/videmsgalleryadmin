import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { formatINR, formatNumber } from '../lib/format.js'
import { useDebounced, usePageTitle, useQuery, useUrlState } from '../lib/hooks.js'
import { Button, Card, Check, Chip, ConfirmDialog, DataTable, EmptyState, Field, LinkButton, PageHeader, Pagination, SearchBox, Select, useToast } from '../ui/index.jsx'
import { InlineNumber } from '../ui/Stock.jsx'

const LIMIT = 20
const STATUS_TONE = { active: 'ok', draft: 'warn', archived: 'neutral' }
const BULK = {
  activate: { label: 'Publish', done: 'published', title: 'Publish the selected products?', body: 'They become visible in the shop.' },
  draft: { label: 'Move to draft', done: 'moved to draft', title: 'Move the selected products to draft?', body: 'They are hidden from the shop until you publish them again.' },
  archive: { label: 'Archive', done: 'archived', title: 'Archive the selected products?', body: 'They are hidden from the shop. Products used by an active combo are skipped. Nothing is deleted.' },
}
const SORTS = [{ value: 'newest', label: 'Newest first' }, { value: 'name', label: 'Name A-Z' }, { value: 'price_asc', label: 'Price: low to high' }, { value: 'price_desc', label: 'Price: high to low' }, { value: 'stock_asc', label: 'Stock: lowest first' }]

export function stockChip(s) {
  if (!s) return <span className="muted">—</span>
  if (s.available === 0) return <Chip tone="err">Out of stock</Chip>
  if (s.available <= s.lowStockThreshold) return <Chip tone="warn">Low · {s.available}</Chip>
  return <Chip tone="ok">In stock · {formatNumber(s.available)}</Chip>
}

export default function Products() {
  usePageTitle('Products')
  const { can } = useAuth()
  const toast = useToast()
  const nav = useNavigate()
  const [f, setF] = useUrlState({ q: '', category: '', status: '', stock: '', sort: 'newest', page: '1' })
  const [text, setText] = useState(f.q)
  const dq = useDebounced(text, 350)
  useEffect(() => { if (dq !== f.q) setF({ q: dq }) }, [dq]) // eslint-disable-line react-hooks/exhaustive-deps
  const page = Math.max(1, Number(f.page) || 1)
  const cats = useQuery((signal) => api.get('/admin/categories', undefined, { signal }), [])
  const { data, error, loading, reload, setData } = useQuery((signal) => api.get('/admin/products', { q: f.q, category: f.category, status: f.status, stock: f.stock, sort: f.sort, page, limit: LIMIT }, { signal }), [f.q, f.category, f.status, f.stock, f.sort, page])
  const [archiving, setArchiving] = useState(null)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState(() => new Set())
  const [bulk, setBulk] = useState(null) // action being confirmed
  useEffect(() => { setPicked(new Set()) }, [f.q, f.category, f.status, f.stock, f.sort, page])
  const items = data?.items
  const pickedItems = useMemo(() => (items || []).filter((p) => picked.has(p.id)), [items, picked])
  const allOnPage = !!items?.length && items.every((p) => picked.has(p.id))
  const toggle = (id) => setPicked((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const runBulk = async () => {
    setBusy(true)
    try {
      const r = await api.post('/admin/products/bulk', { ids: [...picked], action: bulk.action })
      const names = new Map(pickedItems.map((p) => [p.id, p.name]))
      const failed = r.results.filter((x) => !x.ok)
      const done = `${r.updated} ${r.updated === 1 ? 'product' : 'products'} ${BULK[bulk.action].done}`
      if (failed.length) toast.error(`${done}. Not changed: ${failed.map((x) => `${names.get(x.id) || 'a product'} (${x.code === 'PRODUCT_IN_COMBO' ? 'used by an active combo' : x.reason})`).join('; ')}`)
      else toast.success(`${done}.`)
      setBulk(null)
      setPicked(new Set())
      reload()
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }
  const filtersOn = !!(f.q || f.category || f.status || f.stock)
  const clear = () => { setText(''); setF({ q: '', category: '', status: '', stock: '' }) }

  const patch = (id, fn) => setData((d) => (d ? { ...d, items: d.items.map((p) => (p.id === id ? fn(p) : p)) } : d))
  const savePrice = async (p, price) => {
    const r = await api.put(`/admin/products/${p.id}`, { price })
    patch(p.id, (x) => ({ ...x, price: r.price, mrp: r.mrp }))
    toast.success(`Price of ${p.name} is now ${formatINR(r.price)}.`)
  }
  const saveStock = async (p, qty) => {
    const r = await api.post(`/admin/inventory/${p.id}/adjust`, { setTo: qty, reason: 'adjustment', note: 'Quick edit from product list' })
    patch(p.id, (x) => ({ ...x, stock: { ...x.stock, onHand: r.onHand, reserved: r.reserved, available: r.available, lowStockThreshold: r.lowStockThreshold } }))
    toast.success(`Stock of ${p.name} set to ${r.onHand}.`)
  }
  const archive = async () => {
    setBusy(true)
    try {
      await api.del(`/admin/products/${archiving.id}`)
      toast.success(`${archiving.name} archived. It is hidden from the shop; you can restore it by setting the status back to active.`)
      setArchiving(null)
      reload()
    } catch (e) {
      toast.error(e.code === 'PRODUCT_IN_COMBO' ? `${archiving.name} is used by an active combo. Remove it from the combo first.` : e.message)
      setArchiving(null)
    } finally { setBusy(false) }
  }

  const cols = [
    ...(can.write ? [{
      key: 'pick', className: 'check-col', label: '',
      header: <input type="checkbox" checked={allOnPage} onChange={() => setPicked(allOnPage ? new Set() : new Set(items.map((p) => p.id)))} aria-label="Select every product on this page" />,
      cell: (p) => <label className="row-check"><input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Select ${p.name}`} /><span className="row-check-text" aria-hidden="true">Select</span></label>,
    }] : []),
    { key: 'name', header: 'Product', cell: (p) => <div className="prod-cell"><span className="swatch" style={{ background: p.tone || 'var(--cream-2)' }} aria-hidden="true" /><div style={{ minWidth: 0 }}><Link to={`/products/${p.id}`} className="cell-main">{p.name}</Link><div className="cell-sub mono">{p.sku}</div></div></div> },
    { key: 'category', header: 'Category', cell: (p) => p.categoryName },
    { key: 'status', header: 'Status', cell: (p) => <Chip tone={STATUS_TONE[p.status]}>{p.status[0].toUpperCase() + p.status.slice(1)}</Chip> },
    { key: 'price', header: 'Price', num: true, cell: (p) => <div><InlineNumber money value={p.price} display={formatINR(p.price)} label={`price of ${p.name}`} disabled={!can.write} onSave={(v) => savePrice(p, v)} />{p.mrp > p.price ? <div className="cell-sub">MRP <s>{formatINR(p.mrp)}</s></div> : null}</div> },
    { key: 'stock', header: 'Stock', num: true, cell: (p) => <div>{p.stockByFinish ? <Link to={`/products/${p.id}?tab=stock`} className="cell-main" title="Counted per finish: open the Stock tab to change it">{formatNumber(p.stock?.onHand ?? 0)} on hand · per finish</Link> : <InlineNumber value={p.stock?.onHand ?? 0} display={`${formatNumber(p.stock?.onHand ?? 0)} on hand`} label={`stock of ${p.name}`} onSave={(v) => saveStock(p, v)} />}<div style={{ marginTop: 4 }}>{stockChip(p.stock)}</div></div> },
    { key: 'actions', header: <span className="sr-only">Actions</span>, label: '', cell: (p) => <div className="row" style={{ justifyContent: 'flex-end' }}><LinkButton size="sm" to={`/products/${p.id}`} icon="edit">{can.write ? 'Edit' : 'View'}</LinkButton>{can.write && p.status !== 'archived' ? <Button size="sm" variant="outline-danger" onClick={() => setArchiving(p)}>Archive</Button> : null}</div> },
  ]

  return (
    <>
      <PageHeader title="Products" subtitle="Edit price or stock right in the list; open a product for everything else."
        actions={<>{can.write ? <LinkButton to="/products/new" variant="primary" icon="plus">Add product</LinkButton> : null}<LinkButton to="/categories" icon="tag">Categories</LinkButton></>} />
      <form className="filters" onSubmit={(e) => e.preventDefault()} role="search" aria-label="Filter products">
        <SearchBox label="Search products" value={text} onChange={setText} placeholder="Name, SKU or slug" />
        <Field label="Category"><Select value={f.category} onChange={(e) => setF({ category: e.target.value })} placeholder="All categories" options={(cats.data?.items || []).map((c) => ({ value: c.slug, label: c.name }))} /></Field>
        <Field label="Status"><Select value={f.status} onChange={(e) => setF({ status: e.target.value })} placeholder="Any status" options={[{ value: 'active', label: 'Active' }, { value: 'draft', label: 'Draft' }, { value: 'archived', label: 'Archived' }]} /></Field>
        <Field label="Stock"><Select value={f.stock} onChange={(e) => setF({ stock: e.target.value })} placeholder="Any stock" options={[{ value: 'in', label: 'In stock' }, { value: 'low', label: 'Low stock' }, { value: 'out', label: 'Out of stock' }]} /></Field>
        <Field label="Sort by"><Select value={f.sort} onChange={(e) => setF({ sort: e.target.value })} options={SORTS} /></Field>
        {filtersOn ? <Button variant="ghost" onClick={clear}>Clear filters</Button> : null}
      </form>
      {can.write && picked.size ? (
        <div className="bulk-bar" role="region" aria-label="Selected products">
          <span><b>{picked.size}</b> selected</span>
          {Object.entries(BULK).map(([action, b]) => <Button key={action} variant={action === 'archive' ? 'outline-danger' : action === 'activate' ? 'primary' : 'secondary'} onClick={() => setBulk({ action })}>{b.label}</Button>)}
          <Button variant="ghost" onClick={() => setPicked(new Set())}>Clear selection</Button>
        </div>
      ) : null}
      {can.write && items?.length ? <div className="mobile-select-all"><Check label={allOnPage ? 'Unselect all on this page' : 'Select all on this page'} checked={allOnPage} onChange={() => setPicked(allOnPage ? new Set() : new Set(items.map((p) => p.id)))} /></div> : null}
      <Card pad={false}>
        <DataTable columns={cols} rows={data?.items} loading={loading} error={error} onRetry={reload} caption="Products" onRowClick={(p) => nav(`/products/${p.id}`)}
          empty={filtersOn ? <EmptyState icon="search" title="No products match" action={<Button onClick={clear}>Clear filters</Button>}>Try fewer filters or a different search.</EmptyState>
            : <EmptyState icon="products" title="No products yet" action={can.write ? <LinkButton to="/products/new" variant="primary" icon="plus">Add your first product</LinkButton> : null}>Add products one by one, or use Bulk import to load a whole catalogue.</EmptyState>} />
        {data ? <Pagination page={data.page} totalPages={data.totalPages} total={data.total} limit={LIMIT} onPage={(p) => setF({ page: p }, { keepPage: true })} noun="products" /> : null}
      </Card>
      <ConfirmDialog open={!!bulk} title={bulk ? BULK[bulk.action].title : ''} confirmLabel={bulk ? `${BULK[bulk.action].label} ${picked.size}` : ''} danger={bulk?.action === 'archive'} busy={busy} onConfirm={runBulk} onCancel={() => setBulk(null)}>
        <p>{bulk ? BULK[bulk.action].body : null}</p>
        <p className="muted">{pickedItems.slice(0, 8).map((p) => p.name).join(', ')}{picked.size > 8 ? ` and ${picked.size - 8} more` : ''}</p>
      </ConfirmDialog>
      <ConfirmDialog open={!!archiving} title="Archive this product?" confirmLabel="Archive product" danger busy={busy} onConfirm={archive} onCancel={() => setArchiving(null)}>
        <p><b>{archiving?.name}</b> will be hidden from the shop. Existing orders are not affected, and the product is not deleted: set its status back to Active to restore it.</p>
      </ConfirmDialog>
    </>
  )
}
