// Newsletter subscribers: list, search, status filter, CSV export (subscribed only) and erasure of one address.
import { useEffect, useState } from 'react'
import { api, saveBlob } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { formatDate, formatDateTime, formatNumber } from '../lib/format.js'
import { useDebounced, usePageTitle, useQuery, useUrlState } from '../lib/hooks.js'
import { NEWSLETTER_SOURCE, NEWSLETTER_STATUS } from '../lib/reviews.js'
import { Button, Card, Chip, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, IconButton, PageHeader, Pagination, SearchBox, Select, useToast } from '../ui/index.jsx'

const LIMIT = 25
const DEFAULTS = { status: 'all', q: '', page: '1' }
const STATUS_OPTIONS = [{ value: 'all', label: 'Everyone' }, { value: 'subscribed', label: 'Subscribed' }, { value: 'unsubscribed', label: 'Unsubscribed' }]
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

export default function Newsletter() {
  usePageTitle('Newsletter')
  const { can } = useAuth()
  const toast = useToast()
  const [f, setF] = useUrlState(DEFAULTS)
  const [text, setText] = useState(f.q)
  const dq = useDebounced(text, 350)
  useEffect(() => { if (dq !== f.q) setF({ q: dq }) }, [dq]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setText(f.q) }, [f.q])
  const page = Math.max(1, Number(f.page) || 1)
  const { data, error, loading, reload } = useQuery(
    (signal) => api.get('/admin/newsletter', { status: f.status, q: f.q, page, limit: LIMIT }, { signal }),
    [f.status, f.q, page],
  )
  const totals = useQuery(async (signal) => {
    const [s, u] = await Promise.all(['subscribed', 'unsubscribed'].map((st) => api.get('/admin/newsletter', { status: st, limit: 1 }, { signal })))
    return { subscribed: s.total, unsubscribed: u.total }
  }, [])
  const [exporting, setExporting] = useState(false)
  const [removing, setRemoving] = useState(null)
  const [busy, setBusy] = useState(false)

  const exportCsv = async () => {
    setExporting(true)
    try { saveBlob(await api.blob('/admin/newsletter/export.csv'), `newsletter-subscribers-${today()}.csv`); toast.success('Subscriber list downloaded.') } catch (e) { toast.error(e.message) } finally { setExporting(false) }
  }
  const remove = async () => {
    setBusy(true)
    try {
      await api.del(`/admin/newsletter/${removing.id}`)
      toast.success('Address deleted.')
      setRemoving(null)
      reload(); totals.reload()
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  if (error && !data && (error.status === 404 || error.status === 501)) {
    return (
      <>
        <PageHeader title="Newsletter" />
        <Card><ErrorState error={{ ...error, message: 'This server does not have the newsletter list yet. Update the backend to the latest version.' }} onRetry={reload} title="Newsletter is not available yet" /></Card>
      </>
    )
  }

  const filtersOn = !!(f.q || f.status !== 'all')
  const clear = () => { setText(''); setF({ q: '', status: 'all' }) }
  const cols = [
    { key: 'email', header: 'Email', cell: (r) => <span className="cell-main wrap-anywhere">{r.email}</span> },
    { key: 'status', header: 'Status', cell: (r) => { const s = NEWSLETTER_STATUS[r.status] || { tone: 'neutral', label: r.status }; return <Chip tone={s.tone}>{s.label}</Chip> } },
    { key: 'source', header: 'Signed up from', cell: (r) => NEWSLETTER_SOURCE[r.source] || r.source || '—' },
    { key: 'since', header: 'Subscribed', cell: (r) => <span className="nowrap" title={formatDateTime(r.subscribedAt)}>{formatDate(r.subscribedAt)}</span> },
    { key: 'left', header: 'Unsubscribed', cell: (r) => (r.unsubscribedAt ? <span className="nowrap" title={formatDateTime(r.unsubscribedAt)}>{formatDate(r.unsubscribedAt)}</span> : <span className="muted">—</span>) },
    ...(can.write ? [{ key: 'act', header: <span className="sr-only">Actions</span>, label: '', cell: (r) => <IconButton label={`Delete ${r.email}`} icon="trash" danger onClick={() => setRemoving(r)} /> }] : []),
  ]

  return (
    <>
      <PageHeader title="Newsletter" subtitle="People who asked for offers and new-arrival emails. Send campaigns from your email tool using the exported list."
        actions={<Button icon="download" onClick={exportCsv} loading={exporting} disabled={!totals.data?.subscribed && !totals.loading && !totals.error}>Export subscribers (CSV)</Button>} />
      <div className="grid cols-3" style={{ marginBottom: 16 }}>
        <div className="card stat"><span className="label">Subscribed</span><span className="value">{totals.data ? formatNumber(totals.data.subscribed) : '—'}</span><span className="hint">Included in the export</span></div>
        <div className="card stat"><span className="label">Unsubscribed</span><span className="value">{totals.data ? formatNumber(totals.data.unsubscribed) : '—'}</span><span className="hint">Never exported or emailed</span></div>
        <div className="card stat"><span className="label">About the export</span><span className="hint" style={{ fontSize: 13, color: 'var(--ink)' }}>Each row has a personal unsubscribe link. Put it in the footer of every email you send.</span></div>
      </div>
      <form className="filters" onSubmit={(e) => e.preventDefault()} role="search" aria-label="Filter subscribers">
        <SearchBox label="Search by email" value={text} onChange={setText} placeholder="Email address" />
        <Field label="Status"><Select value={f.status} onChange={(e) => setF({ status: e.target.value })} options={STATUS_OPTIONS} /></Field>
        {filtersOn ? <Button variant="ghost" onClick={clear}>Clear filters</Button> : null}
      </form>
      <Card pad={false}>
        <DataTable columns={cols} rows={data?.items} loading={loading} error={error} onRetry={reload} caption="Newsletter subscribers"
          empty={filtersOn
            ? <EmptyState icon="search" title="No one matches" action={<Button onClick={clear}>Clear filters</Button>}>Try another email address or status.</EmptyState>
            : <EmptyState icon="mail" title="No subscribers yet">People appear here when they sign up in the website footer, at checkout or in their account.</EmptyState>} />
        {data ? <Pagination page={data.page} totalPages={data.totalPages || Math.max(1, Math.ceil(data.total / LIMIT))} total={data.total} limit={LIMIT} onPage={(p) => setF({ page: p }, { keepPage: true })} noun="people" /> : null}
      </Card>
      <ConfirmDialog open={!!removing} title="Delete this address?" confirmLabel="Delete address" danger busy={busy} onConfirm={remove} onCancel={() => setRemoving(null)}>
        <p><b className="wrap-anywhere">{removing?.email}</b> is erased from the list completely, with no copy kept. Use this when someone asks you to forget them.</p>
        <p className="muted" style={{ marginTop: 8 }}>{removing?.status === 'subscribed' ? 'If they only want fewer emails, they can unsubscribe with the link in any email instead.' : 'They have already unsubscribed and are never exported.'} This cannot be undone.</p>
      </ConfirmDialog>
    </>
  )
}
