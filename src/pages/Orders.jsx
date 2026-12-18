import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api.js'
import { formatDateTime, formatINR } from '../lib/format.js'
import { useDebounced, usePageTitle, useQuery, useUrlState } from '../lib/hooks.js'
import { ORDER_STATUSES, PAYMENT_LABEL, PAYMENT_STATUSES, STATUS_LABEL } from '../lib/orderRules.js'
import { Button, Card, DataTable, EmptyState, Field, Input, PageHeader, Pagination, PayChip, SearchBox, Select, StatusChip } from '../ui/index.jsx'

const LIMIT = 20

export default function Orders() {
  usePageTitle('Orders')
  const nav = useNavigate()
  const [f, setF] = useUrlState({ status: '', payment: '', from: '', to: '', q: '', page: '1' })
  const [text, setText] = useState(f.q)
  const dq = useDebounced(text, 350)
  useEffect(() => { if (dq !== f.q) setF({ q: dq }) }, [dq]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setText(f.q) }, [f.q])

  const page = Math.max(1, Number(f.page) || 1)
  const badRange = f.from && f.to && f.to < f.from
  const { data, error, loading, reload } = useQuery(
    (signal) => (badRange ? Promise.resolve(null) : api.get('/admin/orders', { status: f.status, payment: f.payment, from: f.from, to: f.to, q: f.q, page, limit: LIMIT }, { signal })),
    [f.status, f.payment, f.from, f.to, f.q, page],
  )
  const filtersOn = !!(f.status || f.payment || f.from || f.to || f.q)

  const cols = [
    { key: 'orderNo', header: 'Order', cell: (o) => <Link to={`/orders/${o.id}`} className="cell-main">{o.orderNo}</Link> },
    { key: 'customer', header: 'Customer', cell: (o) => <div><div className="cell-main">{o.customerName}</div><div className="cell-sub mono">{o.phone} · {o.city}</div></div> },
    { key: 'status', header: 'Status', cell: (o) => <StatusChip status={o.status} /> },
    { key: 'pay', header: 'Payment', cell: (o) => <PayChip status={o.paymentStatus} /> },
    { key: 'items', header: 'Items', num: true, cell: (o) => o.itemCount },
    { key: 'total', header: 'Total', num: true, cell: (o) => <div><b>{formatINR(o.total)}</b>{o.shippingToBeConfirmed ? <div className="cell-sub">+ shipping TBC</div> : null}</div> },
    { key: 'placedAt', header: 'Placed', cell: (o) => <span className="nowrap">{formatDateTime(o.placedAt)}</span> },
  ]

  return (
    <>
      <PageHeader title="Orders" subtitle="Search by order number, customer name or phone. Click an order to manage it." />
      <form className="filters" onSubmit={(e) => e.preventDefault()} role="search" aria-label="Filter orders">
        <SearchBox label="Search orders" value={text} onChange={setText} placeholder="Order no, name or phone" />
        <Field label="Status"><Select value={f.status} onChange={(e) => setF({ status: e.target.value })} placeholder="All statuses" options={ORDER_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} /></Field>
        <Field label="Payment"><Select value={f.payment} onChange={(e) => setF({ payment: e.target.value })} placeholder="Any payment" options={PAYMENT_STATUSES.map((s) => ({ value: s, label: PAYMENT_LABEL[s] }))} /></Field>
        <Field label="From (IST)" className="date" error={badRange ? 'Must be before the end date' : undefined}><Input type="date" value={f.from} max={f.to || undefined} onChange={(e) => setF({ from: e.target.value })} /></Field>
        <Field label="To (IST)" className="date"><Input type="date" value={f.to} min={f.from || undefined} onChange={(e) => setF({ to: e.target.value })} /></Field>
        {filtersOn ? <Button variant="ghost" onClick={() => { setText(''); setF({ status: '', payment: '', from: '', to: '', q: '' }) }}>Clear filters</Button> : null}
      </form>
      <Card pad={false}>
        <DataTable
          columns={cols} rows={data?.items} loading={loading} error={error} onRetry={reload} caption="Orders" onRowClick={(o) => nav(`/orders/${o.id}`)}
          empty={filtersOn ? <EmptyState icon="search" title="No orders match these filters" action={<Button onClick={() => { setText(''); setF({ status: '', payment: '', from: '', to: '', q: '' }) }}>Clear filters</Button>}>Try a different status, date range or search.</EmptyState> : <EmptyState icon="orders" title="No orders yet">When customers place orders on the storefront they appear here.</EmptyState>}
        />
        {data ? <Pagination page={data.page} totalPages={data.totalPages} total={data.total} limit={LIMIT} onPage={(p) => setF({ page: p }, { keepPage: true })} noun="orders" /> : null}
      </Card>
    </>
  )
}
