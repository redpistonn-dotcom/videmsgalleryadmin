import { useState } from 'react'
import { api } from '../lib/api.js'
import { addDays, formatDate, formatDateTime, formatINR, formatNumber, istDate, percent, relativeTime } from '../lib/format.js'
import { usePageTitle, useQuery, useUrlState } from '../lib/hooks.js'
import { HBars, SalesChart, fillDays } from '../ui/Charts.jsx'
import { Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LoadingBlock, PageHeader, Select, Stat } from '../ui/index.jsx'

const PRESETS = [{ label: 'Last 7 days', days: 6 }, { label: 'Last 30 days', days: 29 }, { label: 'Last 90 days', days: 89 }]
const FILL_NOTE = 'Visitor data fills in as shoppers use the storefront. Nothing is collected until the shop is live and visited; orders and revenue appear as soon as orders are placed.'
const FUNNEL_LABEL = { product_view: 'Viewed a product', add_to_cart: 'Added to cart', begin_checkout: 'Started checkout', order_placed: 'Placed an order' }

function Panel({ q, title, children, isEmpty, empty, actions }) {
  return (
    <Card title={title} actions={actions}>
      {q.error && !q.data ? <ErrorState error={q.error} onRetry={q.reload} /> : !q.data ? <LoadingBlock lines={5} /> : isEmpty(q.data) ? empty : children(q.data)}
    </Card>
  )
}

export default function Analytics() {
  usePageTitle('Analytics')
  const today = istDate()
  const [f, setF] = useUrlState({ from: addDays(today, -29), to: today })
  const [by, setBy] = useState('views')
  const [gran, setGran] = useState('day')
  const bad = f.from > f.to
  const range = { from: f.from, to: f.to }
  const dep = [f.from, f.to]
  const guard = (fn) => (signal) => (bad ? Promise.resolve(null) : fn(signal))
  const ov = useQuery(guard((s) => api.get('/admin/analytics/overview', range, { signal: s })), dep)
  const sales = useQuery(guard((s) => api.get('/admin/analytics/sales-over-time', { ...range, granularity: gran }, { signal: s })), [...dep, gran])
  const top = useQuery(guard((s) => api.get('/admin/analytics/top-products', { ...range, by, limit: 10 }, { signal: s })), [...dep, by])
  const cats = useQuery(guard((s) => api.get('/admin/analytics/top-categories', range, { signal: s })), dep)
  const coupons = useQuery(guard((s) => api.get('/admin/analytics/coupons', range, { signal: s })), dep)
  const funnel = useQuery(guard((s) => api.get('/admin/analytics/funnel', range, { signal: s })), dep)
  const carts = useQuery(guard((s) => api.get('/admin/analytics/abandoned-carts', { ...range, limit: 25 }, { signal: s })), dep)
  const o = ov.data

  return (
    <>
      <PageHeader title="Analytics" subtitle="How shoppers use the site and what they buy. Dates are in IST." />
      <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label="Date range">
        <Field label="From" className="date" error={bad ? 'Start must be before the end' : undefined}><Input type="date" value={f.from} max={f.to} onChange={(e) => setF({ from: e.target.value || addDays(today, -29) })} /></Field>
        <Field label="To" className="date"><Input type="date" value={f.to} min={f.from} max={today} onChange={(e) => setF({ to: e.target.value || today })} /></Field>
        <div className="row" role="group" aria-label="Quick ranges">{PRESETS.map((p) => <Button key={p.label} size="sm" onClick={() => setF({ from: addDays(today, -p.days), to: today })}>{p.label}</Button>)}</div>
      </form>

      <section aria-label="Key numbers" className="grid cols-4" style={{ marginBottom: 16 }}>
        {ov.error && !o ? <div className="card" style={{ gridColumn: '1 / -1' }}><ErrorState error={ov.error} onRetry={ov.reload} /></div> : !o ? Array.from({ length: 8 }, (_, i) => <div key={i} className="card card-pad"><LoadingBlock lines={2} /></div>) : (
          <>
            <Stat accent label="Visitors" value={formatNumber(o.visitors)} hint="Distinct browsers that visited" />
            <Stat accent label="Customers who ordered" value={formatNumber(o.customersWhoOrdered)} hint="Distinct phone numbers" />
            <Stat label="Left without ordering" value={formatNumber(o.visitorsWithoutOrder)} hint="Visitors with no order in this period" />
            <Stat label="Unfinished carts" value={formatNumber(o.unfinishedCarts.count)} hint={`${formatINR(o.unfinishedCarts.value)} left in carts`} tone={o.unfinishedCarts.count ? 'warn' : undefined} />
            <Stat label="Orders" value={formatNumber(o.totalOrders)} hint="Excludes cancelled and refunded" />
            <Stat accent label="Revenue" value={formatINR(o.revenue)} hint={o.pendingPaymentValue ? `${formatINR(o.pendingPaymentValue)} still awaiting payment` : 'Confirmed orders and later'} />
            <Stat label="Average order value" value={o.averageOrderValue == null ? '—' : formatINR(o.averageOrderValue)} hint="Revenue per confirmed order" />
            <Stat label="Conversion" value={o.visitors ? percent((o.customersWhoOrdered / o.visitors) * 100) : '—'} hint="Customers who ordered ÷ visitors" />
          </>
        )}
      </section>
      {o && !o.visitors ? <div className="callout info" style={{ marginBottom: 16 }}>{FILL_NOTE}</div> : null}

      <div className="stack">
        <Panel q={sales} title="Sales over time" isEmpty={(d) => !d.items.length}
          actions={<div className="segmented" role="group" aria-label="Group by">{['day', 'week', 'month'].map((g) => <button key={g} type="button" aria-pressed={gran === g} onClick={() => setGran(g)}>{g[0].toUpperCase() + g.slice(1)}</button>)}</div>}
          empty={<EmptyState icon="chart" title="No sales in this period">Revenue is charted here once orders are confirmed. Try a longer date range.</EmptyState>}>
          {(d) => <SalesChart items={d.granularity === 'day' ? fillDays(d.items, d.from, d.to) : d.items} granularity={d.granularity} />}
        </Panel>

        <div className="grid cols-2" style={{ alignItems: 'start' }}>
          <Panel q={top} title="Top products" isEmpty={(d) => !d.items.length}
            actions={<Select aria-label="Rank products by" value={by} onChange={(e) => setBy(e.target.value)} style={{ width: 150 }} options={[{ value: 'views', label: 'Most viewed' }, { value: 'clicks', label: 'Most clicked' }, { value: 'adds', label: 'Added to cart' }, { value: 'orders', label: 'Most ordered' }]} />}
            empty={<EmptyState icon="products" title="No activity yet">{by === 'orders' ? 'Products appear here once they are ordered.' : FILL_NOTE}</EmptyState>}>
            {(d) => <HBars rows={d.items.map((i) => ({ label: i.name, sub: i.sku, value: i.count }))} format={(n) => `${formatNumber(n)}${by === 'orders' ? ' sold' : ''}`} />}
          </Panel>
          <Panel q={cats} title="Popular categories" isEmpty={(d) => !d.items.some((c) => c.categoryViews + c.productViews + c.unitsSold > 0)}
            empty={<EmptyState icon="tag" title="No category activity yet">{FILL_NOTE}</EmptyState>}>
            {(d) => <HBars rows={d.items.filter((c) => c.categoryViews + c.productViews + c.unitsSold > 0).slice(0, 8).map((c) => ({ label: c.name, sub: `${formatNumber(c.unitsSold)} sold · ${formatINR(c.revenue)}`, value: c.categoryViews + c.productViews }))} format={(n) => `${formatNumber(n)} views`} />}
          </Panel>
        </div>

        <div className="grid cols-2" style={{ alignItems: 'start' }}>
          <Panel q={funnel} title="Shopping funnel" isEmpty={(d) => !d.steps.some((s) => s.visitors > 0)} empty={<EmptyState icon="filter" title="No funnel data yet">{FILL_NOTE}</EmptyState>}>
            {(d) => {
              const max = Math.max(1, d.steps[0]?.visitors || 0, ...d.steps.map((s) => s.visitors))
              return (
                <>
                <p className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}>Distinct visitors at each step. The percentage is the share of the step before.</p>
                <ol className="funnel" aria-label="Funnel steps">
                  {d.steps.map((s) => (
                    <li className="funnel-step" key={s.step}>
                      <span><b>{FUNNEL_LABEL[s.step]}</b></span>
                      <span className="funnel-bar" role="presentation"><i style={{ width: `${(s.visitors / max) * 100}%` }} /></span>
                      <span className="mono"><b>{formatNumber(s.visitors)}</b>{s.rateFromPrevious != null && s.rateFromPrevious <= 100 ? <span className="muted"> · {percent(s.rateFromPrevious)}</span> : null}</span>
                    </li>
                  ))}
                </ol>
                </>
              )
            }}
          </Panel>
          <Panel q={coupons} title="Coupon performance" isEmpty={(d) => !d.items.length} empty={<EmptyState icon="coupon" title="No coupon used in this period">When customers use a code, its orders, discount and revenue are listed here.</EmptyState>}>
            {(d) => <DataTable rows={d.items} rowKey={(r) => r.couponId} caption="Coupon performance" columns={[
              { key: 'code', header: 'Code', cell: (c) => <b className="mono">{c.code}</b> },
              { key: 'uses', header: 'Orders', num: true, cell: (c) => formatNumber(c.uses) },
              { key: 'disc', header: 'Discount given', num: true, cell: (c) => formatINR(c.discountGiven) },
              { key: 'rev', header: 'Order value', num: true, cell: (c) => formatINR(c.revenue) },
            ]} />}
          </Panel>
        </div>

        <Panel q={carts} title="Unfinished carts" isEmpty={(d) => !d.items.length}
          empty={<EmptyState icon="cart" title="No abandoned carts in this period">A cart appears here when a shopper adds items and leaves for over an hour without ordering. {FILL_NOTE}</EmptyState>}>
          {(d) => <>
            <p className="muted" style={{ marginBottom: 8 }}>Anonymous browsers only: carts are not linked to a name or phone until an order is placed.</p>
            <DataTable rows={d.items} caption="Unfinished carts" columns={[
              { key: 'visitor', header: 'Browser', cell: (c) => <span className="mono">{c.visitorId.slice(0, 10)}…</span> },
              { key: 'items', header: 'Items', num: true, cell: (c) => c.itemCount },
              { key: 'value', header: 'Cart value', num: true, cell: (c) => formatINR(c.subtotal) },
              { key: 'when', header: 'Last activity', cell: (c) => <span title={formatDateTime(c.updatedAt)}>{relativeTime(c.updatedAt)}</span> },
            ]} />
          </>}
        </Panel>
      </div>
    </>
  )
}
