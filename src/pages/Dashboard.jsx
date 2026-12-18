import { Link } from 'react-router-dom'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { addDays, formatDate, formatDateTime, formatINR, formatNumber, istDate, relativeTime } from '../lib/format.js'
import { useQuery, usePageTitle } from '../lib/hooks.js'
import { countSince } from '../lib/reviews.js'
import { SalesChart, fillDays } from '../ui/Charts.jsx'
import { Card, DataTable, EmptyState, ErrorState, Icon, LinkButton, LoadingBlock, PageHeader, PayChip, Stat, StatusChip } from '../ui/index.jsx'

const QUICK = [
  { to: '/orders?status=pending_payment', label: 'Pending orders', icon: 'orders' },
  { to: '/products/new', label: 'Add product', icon: 'plus', write: true },
  { to: '/inventory?low=1', label: 'Low stock', icon: 'inventory' },
  { to: '/coupons', label: 'Coupons', icon: 'coupon' },
  { to: '/analytics', label: 'Analytics', icon: 'chart' },
  { to: '/import', label: 'Bulk import', icon: 'upload', need: 'import' },
]

export default function Dashboard() {
  usePageTitle('Dashboard')
  const { admin, can } = useAuth()
  const dash = useQuery((signal) => api.get('/admin/dashboard', undefined, { signal }), [])
  const today = istDate()
  const from = addDays(today, -13)
  const sales = useQuery((signal) => api.get('/admin/analytics/sales-over-time', { from, to: today, granularity: 'day' }, { signal }), [today])
  const d = dash.data
  // Phase 3 cards; hidden when the server does not have these lists (older backend) instead of showing an error.
  const extra = useQuery(async (signal) => {
    const [rv, nl] = await Promise.all([
      api.get('/admin/reviews', { status: 'pending', limit: 1 }, { signal }).catch(() => null),
      api.get('/admin/newsletter', { status: 'subscribed', limit: 100 }, { signal }).catch(() => null),
    ])
    const fresh = nl ? countSince(nl.items, 'subscribedAt', 7) : null
    return { pendingReviews: rv ? Number(rv.counts?.pending ?? rv.total) || 0 : null, newSubs: fresh, newSubsMore: !!nl && fresh === nl.items.length && nl.total > nl.items.length }
  }, [])
  const x = extra.data

  const cols = [
    { key: 'orderNo', header: 'Order', cell: (o) => <Link to={`/orders/${o.id}`} className="cell-main">{o.orderNo}</Link> },
    { key: 'customerName', header: 'Customer', cell: (o) => o.customerName },
    { key: 'status', header: 'Status', cell: (o) => <StatusChip status={o.status} /> },
    { key: 'pay', header: 'Payment', cell: (o) => <PayChip status={o.paymentStatus} /> },
    { key: 'total', header: 'Total', num: true, cell: (o) => formatINR(o.total) },
    { key: 'placedAt', header: 'Placed', cell: (o) => <span title={formatDateTime(o.placedAt)}>{relativeTime(o.placedAt)}</span> },
  ]

  return (
    <>
      <PageHeader title={`Welcome${admin?.name ? `, ${admin.name.split(' ')[0]}` : ''}`} subtitle={d ? `Today, ${formatDate(d.date)} (IST)` : 'Here is how the shop is doing.'} actions={<LinkButton to="/orders" variant="primary" icon="orders">All orders</LinkButton>} />

      {dash.error && !d ? <Card><ErrorState error={dash.error} onRetry={dash.reload} /></Card> : (
        <section aria-label="Today at a glance" className="grid cols-4" style={{ marginBottom: 16 }}>
          {!d ? Array.from({ length: 4 }, (_, i) => <div key={i} className="card card-pad"><LoadingBlock lines={3} /></div>) : (
            <>
              <Stat accent label="Orders today" value={formatNumber(d.todayOrders)} hint="Excludes cancelled and refunded" to="/orders" />
              <Stat accent label="Revenue today" value={formatINR(d.todayRevenue)} hint="Confirmed orders and later" />
              <Stat label="Pending payment" value={formatNumber(d.pendingOrders)} hint="Awaiting confirmation" to="/orders?status=pending_payment" tone={d.pendingOrders ? 'warn' : undefined} />
              <Stat label="Low stock" value={formatNumber(d.lowStockCount)} hint="Active products at or below threshold" to="/inventory?low=1" tone={d.lowStockCount ? 'warn' : undefined} />
              <Stat label="To fulfil" value={formatNumber(d.toFulfil)} hint="Confirmed, processing or packed" to="/orders?status=confirmed" />
              <Stat label="Out for delivery" value={formatNumber(d.outForDelivery)} to="/orders?status=out_for_delivery" />
              {x?.pendingReviews != null ? <Stat label="Reviews to check" value={formatNumber(x.pendingReviews)} hint={x.pendingReviews ? 'Waiting for approval' : 'All caught up'} to="/reviews" tone={x.pendingReviews ? 'warn' : undefined} /> : null}
              {x?.newSubs != null ? <Stat label="New subscribers" value={`${formatNumber(x.newSubs)}${x.newSubsMore ? '+' : ''}`} hint="Newsletter sign-ups, last 7 days" to="/newsletter" /> : null}
            </>
          )}
        </section>
      )}

      <div className="grid side" style={{ marginBottom: 16 }}>
        <Card title="Revenue, last 14 days">
          {sales.error && !sales.data ? <ErrorState error={sales.error} onRetry={sales.reload} /> : !sales.data ? <LoadingBlock lines={6} /> : sales.data.items.length === 0 ? (
            <EmptyState icon="chart" title="No sales in the last 14 days">Revenue appears here as soon as orders are confirmed.</EmptyState>
          ) : <SalesChart items={fillDays(sales.data.items, from, today)} height={220} />}
        </Card>
        <Card title="Quick links">
          <div className="quick">
            {QUICK.filter((q) => (!q.write || can.write) && (!q.need || can[q.need])).map((q) => <Link key={q.to} to={q.to}><Icon name={q.icon} />{q.label}</Link>)}
          </div>
        </Card>
      </div>

      <Card title="Recent orders" actions={<Link to="/orders">View all</Link>} pad={false}>
        <div style={{ paddingTop: 8 }}>
          <DataTable columns={cols} rows={d?.recentOrders} loading={dash.loading} error={d ? null : dash.error} onRetry={dash.reload} caption="Recent orders"
            empty={<EmptyState icon="orders" title="No orders yet">Orders placed on the storefront will show up here.</EmptyState>} />
        </div>
      </Card>
    </>
  )
}
