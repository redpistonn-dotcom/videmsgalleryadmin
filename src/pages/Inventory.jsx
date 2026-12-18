import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { formatNumber } from '../lib/format.js'
import { useDebounced, usePageTitle, useQuery, useUrlState } from '../lib/hooks.js'
import { Button, Card, Check, Chip, DataTable, EmptyState, LinkButton, PageHeader, Pagination, SearchBox, Switch, useToast } from '../ui/index.jsx'
import { AdjustStockModal, InlineNumber, MovementsDrawer } from '../ui/Stock.jsx'

const LIMIT = 25

export default function Inventory() {
  usePageTitle('Inventory')
  const { can } = useAuth()
  const toast = useToast()
  const [f, setF] = useUrlState({ low: '', q: '', page: '1' })
  const [text, setText] = useState(f.q)
  const dq = useDebounced(text, 350)
  useEffect(() => { if (dq !== f.q) setF({ q: dq }) }, [dq]) // eslint-disable-line react-hooks/exhaustive-deps
  const page = Math.max(1, Number(f.page) || 1)
  const low = f.low === '1'
  const { data, error, loading, reload, setData } = useQuery((signal) => api.get('/admin/inventory', { low: low ? 'true' : '', q: f.q, page, limit: LIMIT }, { signal }), [low, f.q, page])
  const [adjust, setAdjust] = useState(null)
  const [history, setHistory] = useState(null)

  const patchRow = (updated) => setData((d) => (d ? { ...d, items: d.items.map((r) => (r.productId === updated.productId ? { ...r, ...updated } : r)) } : d))

  const saveThreshold = async (row, value) => {
    const r = await api.put(`/admin/inventory/${row.productId}/settings`, { lowStockThreshold: value })
    patchRow(r)
    toast.success(`Low-stock threshold for ${row.name} set to ${value}.`)
  }
  const saveBackorder = async (row, value) => {
    patchRow({ productId: row.productId, allowBackorder: value })
    try {
      const r = await api.put(`/admin/inventory/${row.productId}/settings`, { allowBackorder: value })
      patchRow(r)
      toast.success(value ? `${row.name} can now be backordered.` : `Backorders turned off for ${row.name}.`)
    } catch (e) {
      patchRow({ productId: row.productId, allowBackorder: !value })
      toast.error(e.message)
    }
  }

  const cols = [
    { key: 'name', header: 'Product', cell: (r) => <div><div className="cell-main">{r.name}</div><div className="cell-sub mono">{r.sku}{r.status !== 'active' ? ` · ${r.status}` : ''}</div>{r.stockByFinish ? <div className="cell-sub">{(r.finishes || []).map((x) => `${x.name} ${formatNumber(x.available)}`).join(' · ')}</div> : null}</div> },
    { key: 'onHand', header: 'On hand', num: true, cell: (r) => formatNumber(r.onHand) },
    { key: 'reserved', header: 'Reserved', num: true, cell: (r) => formatNumber(r.reserved) },
    { key: 'available', header: 'Available', num: true, cell: (r) => <b>{formatNumber(r.available)}</b> },
    { key: 'status', header: 'Level', cell: (r) => (r.available === 0 ? <Chip tone="err">Out of stock</Chip> : r.low ? <Chip tone="warn">Low stock</Chip> : <Chip tone="ok">In stock</Chip>) },
    { key: 'threshold', header: 'Low at', num: true, cell: (r) => <InlineNumber value={r.lowStockThreshold} label={`low-stock threshold for ${r.name}`} disabled={!can.write} onSave={(v) => saveThreshold(r, v)} /> },
    { key: 'backorder', header: 'Backorder', cell: (r) => <Switch label={<span className="sr-only">Allow backorder for {r.name}</span>} checked={r.allowBackorder} disabled={!can.write} onChange={(v) => saveBackorder(r, v)} /> },
    { key: 'actions', header: <span className="sr-only">Actions</span>, label: '', cell: (r) => <div className="row" style={{ justifyContent: 'flex-end' }}><Button size="sm" variant="primary" onClick={() => setAdjust(r)}>Adjust</Button><Button size="sm" icon="history" onClick={() => setHistory(r)}>History</Button></div> },
  ]

  return (
    <>
      <PageHeader
        title="Inventory"
        subtitle="On hand minus reserved (units held by open orders) is what customers can buy. Every change is recorded with a reason. Add a product to create its inventory record."
        actions={can.write ? <><LinkButton to="/categories">Add category</LinkButton><LinkButton to="/products/new" variant="primary">Add product</LinkButton></> : null}
      />
      <form className="filters" onSubmit={(e) => e.preventDefault()} role="search" aria-label="Filter inventory">
        <SearchBox label="Search stock" value={text} onChange={setText} placeholder="Product name or SKU" />
        <div className="field" style={{ flex: '0 0 auto' }}><Check label="Low stock only" checked={low} onChange={(e) => setF({ low: e.target.checked ? '1' : '' })} /></div>
      </form>
      <Card pad={false}>
        <DataTable columns={cols} rows={data?.items} rowKey={(r) => r.productId} loading={loading} error={error} onRetry={reload} caption="Stock levels"
          empty={<EmptyState icon="inventory" title={low ? 'Nothing is low on stock' : 'No products found'}>{low ? 'Every active product is above its low-stock threshold.' : 'Try a different search.'}</EmptyState>} />
        {data ? <Pagination page={data.page} totalPages={data.totalPages} total={data.total} limit={LIMIT} onPage={(p) => setF({ page: p }, { keepPage: true })} noun="products" /> : null}
      </Card>
      <AdjustStockModal open={!!adjust} row={adjust} onClose={() => setAdjust(null)} onDone={(r) => { patchRow(r); setAdjust(null); toast.success(`Stock updated: ${r.name} now has ${r.onHand} on hand.`) }} />
      <MovementsDrawer open={!!history} row={history} onClose={() => setHistory(null)} />
    </>
  )
}
