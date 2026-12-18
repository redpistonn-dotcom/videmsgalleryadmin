// Customers who filled a cart and never ordered: since when, what is in it, how to reach them (call, WhatsApp chat, promotional e-mail).
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api.js'
import { DEFAULT_PROMO, IDLE_OPTIONS, SKIP_LABEL, WHO_OPTIONS, callScript, linesText, promoBlock, sendSummary, telLink, whatsappLink } from '../lib/abandoned.js'
import { useAuth } from '../lib/auth.jsx'
import { displayPhone } from '../lib/customers.js'
import { formatDateTime, formatINR, formatNumber, pluralize, relativeTime } from '../lib/format.js'
import { usePageTitle, useQuery, useUrlState } from '../lib/hooks.js'
import { Button, Card, Check, Chip, DataTable, EmptyState, Field, Icon, Input, Modal, PageHeader, Pagination, Select, Stat, Textarea, useToast } from '../ui/index.jsx'
import { initials } from './Customers.jsx'

const LIMIT = 25 // the server sends at most 25 e-mails per request, so one page is one send
const DEFAULTS = { idle: '1', who: 'all', page: '1' }

export default function AbandonedCarts() {
  usePageTitle('Abandoned carts')
  const { can } = useAuth()
  const toast = useToast()
  const [f, setF] = useUrlState(DEFAULTS)
  const page = Math.max(1, Number(f.page) || 1)
  const { data, error, loading, reload } = useQuery(
    (signal) => api.get('/admin/abandoned-carts', { idleHours: f.idle, who: f.who, page, limit: LIMIT }, { signal }),
    [f.idle, f.who, page],
  )
  const [picked, setPicked] = useState(() => new Set())
  const [composing, setComposing] = useState(null) // snapshot of the selection when the dialog opened: the list reloads after a send
  useEffect(() => { setPicked(new Set()) }, [f.idle, f.who, page, data?.items])

  const items = data?.items
  const cooldown = data?.cooldownDays ?? 3
  const pickedItems = useMemo(() => (items || []).filter((i) => picked.has(i.id)), [items, picked])
  const mailable = pickedItems.filter((i) => !promoBlock(i, cooldown))
  const allOnPage = !!items?.length && items.every((i) => picked.has(i.id))
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const toggleAll = () => setPicked(allOnPage ? new Set() : new Set(items.map((i) => i.id)))
  const filtersOn = f.idle !== DEFAULTS.idle || f.who !== DEFAULTS.who
  const idleLabel = IDLE_OPTIONS.find((o) => o.value === f.idle)?.label.replace(' or more', '').toLowerCase() || `${f.idle} hours`

  const cols = [
    ...(can.write ? [{
      key: 'pick', className: 'check-col', label: '',
      header: <input type="checkbox" checked={allOnPage} onChange={toggleAll} aria-label="Select every cart on this page" />,
      cell: (r) => <label className="row-check"><input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select the cart of ${r.customer?.name || 'an anonymous visitor'}`} /><span className="row-check-text" aria-hidden="true">Select</span></label>,
    }] : []),
    {
      key: 'who', header: 'Customer',
      cell: (r) => (r.customer ? (
        <div className="cust-cell">
          <span className="avatar sm" aria-hidden="true">{initials(r.customer.name)}</span>
          <div style={{ minWidth: 0 }}>
            <Link to={`/customers/${r.customer.id}`} className="cell-main">{r.customer.name}</Link>
            <div className="cell-sub wrap-anywhere">{[displayPhone(r.customer.phone), r.customer.email].filter(Boolean).join(' · ') || '—'}</div>
          </div>
        </div>
      ) : <div><span className="cell-main muted">Anonymous visitor</span><div className="cell-sub">Not signed in, no contact details</div></div>),
    },
    {
      key: 'cart', header: 'In the cart',
      cell: (r) => (
        <div>
          <div className="cell-main wrap-anywhere">{linesText(r.lines, 3)}</div>
          <div className="cell-sub">{formatNumber(r.itemCount)} {r.itemCount === 1 ? 'item' : 'items'} · <b>{formatINR(r.subtotal)}</b></div>
        </div>
      ),
    },
    {
      key: 'since', header: 'In cart since',
      cell: (r) => <div><span className="nowrap" title={formatDateTime(r.startedAt)}>{relativeTime(r.startedAt)}</span><div className="cell-sub nowrap">{formatDateTime(r.startedAt)}</div></div>,
    },
    { key: 'last', header: 'Last activity', cell: (r) => <span className="nowrap" title={formatDateTime(r.lastActivityAt)}>{relativeTime(r.lastActivityAt)}</span> },
    {
      key: 'reach', header: 'Contact',
      cell: (r) => {
        if (!r.customer) return <span className="muted">—</span>
        const tel = telLink(r.customer.phone)
        const wa = whatsappLink(r)
        return (
          <div className="contact-cell">
            <div className="contact-actions">
              {tel ? <a className="btn btn-secondary btn-sm" href={tel} aria-label={`Call ${r.customer.name}`} title={callScript(r)}><Icon name="phone" size={16} /> Call</a> : null}
              {wa ? <a className="btn btn-secondary btn-sm" href={wa} target="_blank" rel="noopener noreferrer" aria-label={`Open a WhatsApp chat with ${r.customer.name}`} title="Opens WhatsApp with a message ready to send">WhatsApp</a> : null}
            </div>
            <div className="cell-sub">{r.customer.marketingOptIn ? <Chip tone="ok" dot={false}>Offers OK</Chip> : <Chip tone="neutral" dot={false}>No offers consent</Chip>}</div>
          </div>
        )
      },
    },
    {
      key: 'promo', header: 'Last emailed',
      cell: (r) => (r.lastPromo
        ? <div><span className="nowrap" title={formatDateTime(r.lastPromo.at)}>{relativeTime(r.lastPromo.at)}</span><div className="cell-sub wrap-anywhere">{r.lastPromo.status === 'failed' ? 'Failed: ' : ''}{r.lastPromo.subject}</div></div>
        : <span className="muted">Never</span>),
    },
  ]

  const s = data?.summary
  return (
    <>
      <PageHeader title="Abandoned carts" subtitle="Customers who added things to their cart and did not order. Call them, chat on WhatsApp, or email an offer to those who agreed to hear from you." />
      {s ? (
        <div className="grid cols-4" style={{ marginBottom: 16 }}>
          <Stat accent label="Carts waiting" value={formatNumber(s.carts)} hint={`Idle for ${idleLabel} or more`} />
          <Stat label="Value in carts" value={formatINR(s.value)} hint="At today's prices" />
          <Stat label="Signed-in customers" value={formatNumber(s.customers)} hint={`${pluralize(s.guests, 'anonymous visitor')}, cannot be contacted`} />
          <Stat label="Can get offers by email" value={formatNumber(s.marketingReachable)} hint="Customers who agreed to offers" />
        </div>
      ) : null}
      <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label="Filter abandoned carts">
        <Field label="Left in the cart for"><Select value={f.idle} onChange={(e) => setF({ idle: e.target.value })} options={IDLE_OPTIONS} /></Field>
        <Field label="Show"><Select value={f.who} onChange={(e) => setF({ who: e.target.value })} options={WHO_OPTIONS} /></Field>
        {filtersOn ? <Button variant="ghost" onClick={() => setF({ idle: DEFAULTS.idle, who: DEFAULTS.who })}>Reset</Button> : null}
      </form>
      {can.write && picked.size ? (
        <div className="bulk-bar" role="region" aria-label="Selected carts">
          <span><b>{picked.size}</b> selected{mailable.length !== picked.size ? ` · ${mailable.length} can get an email` : ''}</span>
          <Button variant="primary" icon="mail" onClick={() => setComposing({ picked: pickedItems, mailable })} disabled={!data?.emailConfigured}>Send promotional email</Button>
          <Button variant="ghost" onClick={() => setPicked(new Set())}>Clear selection</Button>
        </div>
      ) : null}
      {data && !data.emailConfigured ? <p className="muted" role="status" style={{ margin: '0 0 12px' }}>Email is not set up on the server yet (SMTP settings), so promotional emails can't be sent. Calls and WhatsApp chats still work.</p> : null}
      {can.write && items?.length ? <div className="mobile-select-all"><Check label={allOnPage ? 'Unselect all on this page' : 'Select all on this page'} checked={allOnPage} onChange={toggleAll} /></div> : null}
      <Card pad={false}>
        <DataTable
          columns={cols} rows={items} loading={loading} error={error} onRetry={reload} caption="Abandoned carts"
          empty={<EmptyState icon="cart" title={filtersOn ? 'No carts match' : 'No abandoned carts right now'}>{filtersOn ? 'Try a shorter time or show everyone.' : 'When someone leaves items in their cart for an hour or more, they appear here.'}</EmptyState>}
        />
        {data ? <Pagination page={data.page} totalPages={data.totalPages} total={data.total} limit={LIMIT} onPage={(p) => setF({ page: p }, { keepPage: true })} noun="carts" /> : null}
      </Card>
      {composing ? (
        <PromoDialog
          picked={composing.picked} mailable={composing.mailable} cooldown={cooldown}
          onClose={() => setComposing(null)}
          onDone={(r) => { toast.success(sendSummary(r)); reload() }}
        />
      ) : null}
    </>
  )
}

function PromoDialog({ picked, mailable, cooldown, onClose, onDone }) {
  const [subject, setSubject] = useState(DEFAULT_PROMO.subject)
  const [message, setMessage] = useState(DEFAULT_PROMO.message)
  const [coupon, setCoupon] = useState('')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState({})
  const [formErr, setFormErr] = useState('')
  const [result, setResult] = useState(null)

  const send = async () => {
    const e = {}
    if (subject.trim().length < 3) e.subject = 'Write a subject of at least 3 characters'
    if (message.trim().length < 10) e.message = 'Write a message of at least 10 characters'
    setErrors(e)
    setFormErr('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const r = await api.post('/admin/abandoned-carts/promote', { cartIds: picked.map((i) => i.id), subject: subject.trim(), message: message.trim(), couponCode: coupon.trim() || undefined })
      setResult(r)
      onDone(r)
    } catch (err) {
      const d = Array.isArray(err.details) ? err.details : []
      const m = Object.fromEntries(d.map((x) => [x.path, x.message]))
      if (Object.keys(m).length) setErrors(m)
      else setFormErr(err.status === 501 ? "Email isn't set up on the server yet." : err.message)
    } finally { setBusy(false) }
  }

  if (result) {
    const byCart = new Map(picked.map((i) => [i.id, i]))
    const skipped = result.results.filter((x) => x.result !== 'sent')
    return (
      <Modal open onClose={onClose} title="Promotional email" footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
        <p role="status"><b>{sendSummary(result)}.</b></p>
        {skipped.length ? (
          <ul className="plain-list">
            {skipped.map((x) => <li key={x.cartId}>{byCart.get(x.cartId)?.customer?.name || 'Anonymous visitor'}: {x.result === 'failed' ? 'the mail server refused it, try again later' : (SKIP_LABEL[x.reason] || x.reason)}</li>)}
          </ul>
        ) : null}
      </Modal>
    )
  }

  const skipping = picked.length - mailable.length
  return (
    <Modal
      open onClose={busy ? undefined : onClose} dismissible={!busy} wide title="Send a promotional email"
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" icon="mail" loading={busy} onClick={send} disabled={!mailable.length}>Send to {mailable.length} {mailable.length === 1 ? 'customer' : 'customers'}</Button></>}
    >
      {formErr ? <p className="form-error" role="alert">{formErr}</p> : null}
      <p className="muted" style={{ marginTop: 0 }}>
        {mailable.length
          ? <>It will go to <b>{mailable.length}</b> of the {picked.length} selected. </>
          : <>None of the {picked.length} selected can get an email right now. </>}
        {skipping ? <>{skipping} will be skipped: anonymous visitors, customers who did not agree to offers, and anyone emailed in the last {cooldown} days.</> : null}
      </p>
      <div style={{ display: 'grid', gap: 14 }}>
      <Field label="Subject" required error={errors.subject}><Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} data-autofocus /></Field>
      <Field label="Message" required error={errors.message} hint="Write {{name}} where the customer's first name should appear. Their cart items and a button back to the cart are added automatically.">
        <Textarea rows={7} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1500} />
      </Field>
      <Field label="Coupon code (optional)" error={errors.couponCode} hint="Shown in the email. It must be an active coupon (see Coupons).">
        <Input value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} maxLength={40} placeholder="e.g. COMEBACK10" autoComplete="off" />
      </Field>
      </div>
    </Modal>
  )
}
