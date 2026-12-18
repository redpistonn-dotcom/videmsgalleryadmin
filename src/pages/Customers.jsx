import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api.js'
import { CUSTOMER_SORTS, CUSTOMER_STATUSES, CUSTOMER_TYPES, displayPhone, statusInfo } from '../lib/customers.js'
import { formatDate, formatINR, formatNumber, relativeTime } from '../lib/format.js'
import { useDebounced, usePageTitle, useQuery, useUrlState } from '../lib/hooks.js'
import { Button, Card, Chip, DataTable, EmptyState, Field, Icon, PageHeader, Pagination, SearchBox, Select } from '../ui/index.jsx'

const LIMIT = 20
const DEFAULTS = { q: '', type: 'all', status: '', sort: 'recent', page: '1' }

export default function Customers() {
  usePageTitle('Customers')
  const nav = useNavigate()
  const [f, setF] = useUrlState(DEFAULTS)
  const [text, setText] = useState(f.q)
  const dq = useDebounced(text, 350)
  useEffect(() => { if (dq !== f.q) setF({ q: dq }) }, [dq]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setText(f.q) }, [f.q])
  const page = Math.max(1, Number(f.page) || 1)
  const { data, error, loading, reload } = useQuery(
    (signal) => api.get('/admin/customers', { q: f.q, type: f.type, status: f.status, sort: f.sort, page, limit: LIMIT }, { signal }),
    [f.q, f.type, f.status, f.sort, page],
  )
  const filtersOn = !!(f.q || f.type !== 'all' || f.status)
  const clear = () => { setText(''); setF({ q: '', type: 'all', status: '' }) }
  const sort = { key: f.sort, dir: f.sort === 'name' ? 'asc' : 'desc' }

  const cols = [
    {
      key: 'name', header: 'Customer', sortKey: 'name',
      cell: (c) => (
        <div className="cust-cell">
          <span className="avatar sm" aria-hidden="true">{initials(c.name)}</span>
          <div style={{ minWidth: 0 }}>
            <Link to={`/customers/${c.id}`} className="cell-main">{c.name}</Link>
            <div className="cell-sub wrap-anywhere">{[displayPhone(c.phone), c.email].filter(Boolean).join(' · ') || '—'}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'status', header: 'Account',
      cell: (c) => {
        const s = statusInfo(c.status)
        return <div><Chip tone={s.tone}>{s.label}</Chip>{c.registered && (c.login?.emailVerified || c.login?.phoneVerified) ? <div className="cell-sub verified-line"><Icon name="checkCircle" size={14} />{[c.login.phoneVerified && 'Phone', c.login.emailVerified && 'Email'].filter(Boolean).join(' + ')} verified</div> : null}</div>
      },
    },
    { key: 'orders', header: 'Orders', num: true, sortKey: 'orders', cell: (c) => <div><b>{formatNumber(c.orders?.live ?? 0)}</b>{c.orders?.cancelled ? <div className="cell-sub">{formatNumber(c.orders.cancelled)} cancelled</div> : null}</div> },
    { key: 'value', header: 'Total spent', num: true, sortKey: 'value', cell: (c) => <div><b>{formatINR(c.orders?.lifetimeValue ?? 0)}</b>{c.orders?.averageOrderValue ? <div className="cell-sub">avg {formatINR(c.orders.averageOrderValue)}</div> : null}</div> },
    { key: 'last', header: 'Last order', cell: (c) => (c.orders?.lastOrderAt ? <span className="nowrap" title={formatDate(c.orders.lastOrderAt)}>{relativeTime(c.orders.lastOrderAt)}</span> : <span className="muted">No orders yet</span>) },
    { key: 'joined', header: 'First seen', sortKey: 'recent', cell: (c) => <span className="nowrap">{formatDate(c.createdAt)}</span> },
  ]

  return (
    <>
      <PageHeader title="Customers" subtitle="Everyone who has ordered or created an account. Open a customer to see their orders, sign-in methods and consent." />
      <form className="filters" onSubmit={(e) => e.preventDefault()} role="search" aria-label="Filter customers">
        <SearchBox label="Search customers" value={text} onChange={setText} placeholder="Name, phone or email" />
        <Field label="Type"><Select value={f.type} onChange={(e) => setF({ type: e.target.value })} options={CUSTOMER_TYPES} /></Field>
        <Field label="Status"><Select value={f.status} onChange={(e) => setF({ status: e.target.value })} placeholder="Any status" options={CUSTOMER_STATUSES} /></Field>
        <Field label="Sort by"><Select value={f.sort} onChange={(e) => setF({ sort: e.target.value })} options={CUSTOMER_SORTS} /></Field>
        {filtersOn ? <Button variant="ghost" onClick={clear}>Clear filters</Button> : null}
      </form>
      <Card pad={false}>
        <DataTable
          columns={cols} rows={data?.items} loading={loading} error={error} onRetry={reload} caption="Customers"
          sort={sort} onSort={(k) => setF({ sort: k })} onRowClick={(c) => nav(`/customers/${c.id}`)}
          empty={filtersOn
            ? <EmptyState icon="search" title="No customers match" action={<Button onClick={clear}>Clear filters</Button>}>Try a different name, phone number or filter.</EmptyState>
            : <EmptyState icon="users" title="No customers yet">People appear here when they place an order or create an account on the storefront.</EmptyState>}
        />
        {data ? <Pagination page={data.page} totalPages={data.totalPages} total={data.total} limit={LIMIT} onPage={(p) => setF({ page: p }, { keepPage: true })} noun="customers" /> : null}
      </Card>
    </>
  )
}

export const initials = (name) => (String(name || '?').trim().split(/\s+/).map((s) => s[0]).join('').slice(0, 2).toUpperCase() || '?')
