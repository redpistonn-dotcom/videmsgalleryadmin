import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { ERASE_WORD, customerActions, customerErrorMessage, displayPhone, eraseReady, eventLabel, isWarningEvent, loginMethods, openOrders, statusInfo } from '../lib/customers.js'
import { formatDate, formatDateTime, formatINR, formatNumber, relativeTime } from '../lib/format.js'
import { usePageTitle, useQuery } from '../lib/hooks.js'
import { Button, Card, Chip, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Icon, Input, LoadingBlock, Modal, PageHeader, PayChip, Stat, StatusChip, Textarea, useToast } from '../ui/index.jsx'

const ORDERS_SHOWN = 10

export default function CustomerDetail() {
  const { id } = useParams()
  const { role } = useAuth()
  const toast = useToast()
  const { data: c, error, reload, setData } = useQuery((signal) => api.get(`/admin/customers/${encodeURIComponent(id)}`, undefined, { signal }), [id])
  usePageTitle(c ? c.name : 'Customer')
  const [dialog, setDialog] = useState(null) // 'deactivate' | 'reactivate' | 'erase'
  const [reason, setReason] = useState('')
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [dlgError, setDlgError] = useState('')
  const [allOrders, setAllOrders] = useState(false)

  if (error && !c) return <Card><ErrorState error={error} onRetry={reload} title={error.status === 404 ? 'Customer not found' : undefined} /></Card>
  if (!c) return <Card><LoadingBlock lines={8} label="Loading customer" /></Card>

  const can = customerActions(c, role)
  const st = statusInfo(c.status)
  const methods = loginMethods(c)
  const open = openOrders(c.orderList)
  const orders = c.orderList || []
  const shownOrders = allOrders ? orders : orders.slice(0, ORDERS_SHOWN)
  const erased = c.status === 'anonymised'

  const openDialog = (d) => { setDialog(d); setReason(''); setTyped(''); setDlgError('') }
  const close = () => { if (!busy) setDialog(null) }

  const setActive = async (active) => {
    if (reason.length > 200) { setDlgError('Keep the reason under 200 characters.'); return }
    setBusy(true); setDlgError('')
    try {
      const r = await api.patch(`/admin/customers/${c.id}`, { active, reason: reason.trim() || undefined })
      setData((d) => ({ ...d, ...r }))
      setDialog(null)
      toast.success(active ? `${c.name} can sign in again.` : `${c.name} is deactivated and signed out everywhere.`)
      reload()
    } catch (e) { setDlgError(customerErrorMessage(e)) } finally { setBusy(false) }
  }
  const erase = async () => {
    if (!eraseReady(typed)) return
    setBusy(true); setDlgError('')
    try {
      await api.post(`/admin/customers/${c.id}/erase`, { confirm: ERASE_WORD })
      setDialog(null)
      toast.success('The customer’s personal data has been erased. Their orders are kept.')
      reload()
    } catch (e) {
      setDlgError(e.status === 404 && !/customer/i.test(e.message || '') ? 'Erasing customers is not available on this server yet.' : customerErrorMessage(e))
    } finally { setBusy(false) }
  }

  const orderCols = [
    { key: 'orderNo', header: 'Order', cell: (o) => <Link to={`/orders/${encodeURIComponent(o.orderNo)}`} className="cell-main mono">{o.orderNo}</Link> },
    { key: 'status', header: 'Status', cell: (o) => <StatusChip status={o.status} /> },
    { key: 'pay', header: 'Payment', cell: (o) => <PayChip status={o.paymentStatus} /> },
    { key: 'total', header: 'Total', num: true, cell: (o) => <div><b>{formatINR(o.total)}</b>{o.shippingToBeConfirmed ? <div className="cell-sub">+ shipping TBC</div> : null}</div> },
    { key: 'placedAt', header: 'Placed', cell: (o) => <span className="nowrap">{formatDateTime(o.placedAt)}</span> },
  ]

  return (
    <>
      <PageHeader
        back={{ to: '/customers', label: 'All customers' }}
        title={c.name}
        subtitle={erased ? 'Personal data erased. Orders are kept as accounting records.' : `First seen ${formatDate(c.createdAt)}${c.registered ? ` · account created ${formatDate(c.registeredAt)}` : ' · guest checkout only'}`}
        actions={(can.deactivate || can.reactivate || can.erase) ? (
          <>
            {can.deactivate ? <Button variant="secondary" icon="userX" onClick={() => openDialog('deactivate')}>Deactivate account</Button> : null}
            {can.reactivate ? <Button variant="primary" icon="userCheck" onClick={() => openDialog('reactivate')}>Reactivate account</Button> : null}
            {can.erase ? <Button variant="outline-danger" icon="trash" onClick={() => openDialog('erase')}>Erase personal data</Button> : null}
          </>
        ) : null}
      />
      <div className="row" style={{ marginBottom: 16 }}>
        <Chip tone={st.tone}>{st.label}</Chip>
        {c.status === 'deactivated' ? <span className="muted" style={{ fontSize: 13 }}>Cannot sign in. Orders and details are kept.</span> : null}
        {c.activeSessions ? <Chip tone="info" dot={false}>Signed in on {formatNumber(c.activeSessions)} device{c.activeSessions === 1 ? '' : 's'}</Chip> : null}
      </div>

      <section aria-label="Order summary" className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat accent label="Orders" value={formatNumber(c.orders?.live ?? 0)} hint={c.orders?.cancelled ? `${formatNumber(c.orders.cancelled)} cancelled or refunded` : 'Excludes cancelled and refunded'} />
        <Stat accent label="Total spent" value={formatINR(c.orders?.lifetimeValue ?? 0)} hint="Confirmed orders and later" />
        <Stat label="Average order" value={c.orders?.averageOrderValue ? formatINR(c.orders.averageOrderValue) : '—'} />
        <Stat label="Last order" value={c.orders?.lastOrderAt ? relativeTime(c.orders.lastOrderAt) : '—'} hint={c.orders?.firstOrderAt ? `First order ${formatDate(c.orders.firstOrderAt)}` : 'No orders yet'} />
      </section>

      <div className="grid side">
        <div className="stack">
          <Card title={`Orders (${formatNumber(orders.length)})`} pad={false}>
            <div style={{ paddingTop: 8 }}>
              <DataTable columns={orderCols} rows={shownOrders} rowKey={(o) => o.orderNo} caption="Orders of this customer"
                empty={<EmptyState icon="orders" title="No orders yet">{c.registered ? 'This customer has an account but has not ordered.' : 'Nothing to show.'}</EmptyState>} />
              {orders.length > ORDERS_SHOWN ? <div className="pager"><span>Showing {formatNumber(shownOrders.length)} of {formatNumber(orders.length)}</span><Button size="sm" onClick={() => setAllOrders(!allOrders)}>{allOrders ? 'Show fewer' : 'Show all orders'}</Button></div> : null}
            </div>
          </Card>

          <Card title={`Saved addresses (${formatNumber(c.addressCount ?? c.addresses?.length ?? 0)})`}>
            {c.addresses?.length ? (
              <ul className="addr-list">
                {c.addresses.map((a) => (
                  <li key={a.id} className="addr">
                    <div className="row between"><b>{a.label || a.name}</b>{a.isDefault ? <Chip tone="gold" dot={false}>Default</Chip> : null}</div>
                    <div className="muted">{a.name}{displayPhone(a.phone) ? ` · ${displayPhone(a.phone)}` : ''}</div>
                    <div>{[a.line1, a.line2, a.landmark && `Landmark: ${a.landmark}`].filter(Boolean).join(', ')}</div>
                    <div>{a.city}, {a.state} {a.pincode}</div>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">{erased ? 'Removed when the customer was erased.' : 'No saved addresses. Guest orders keep their own delivery address.'}</p>}
            <p className="muted" style={{ marginTop: 12, fontSize: 13 }}><Icon name="heart" size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />Wishlist: {formatNumber(c.wishlistSize ?? 0)} item{c.wishlistSize === 1 ? '' : 's'}</p>
          </Card>
        </div>

        <div className="stack">
          <Card title="Contact">
            <dl className="kv">
              <dt>Name</dt><dd>{c.name}</dd>
              <dt>Phone</dt><dd>{displayPhone(c.phone) ? <a className="mono tel-link" href={`tel:+91${c.phone}`}>{displayPhone(c.phone)}</a> : '—'}</dd>
              <dt>Email</dt><dd>{c.email ? <a className="tel-link wrap-anywhere" href={`mailto:${c.email}`}>{c.email}</a> : '—'}</dd>
              <dt>Last sign-in</dt><dd>{c.lastLoginAt ? formatDateTime(c.lastLoginAt) : c.registered ? 'Never' : 'No account'}</dd>
            </dl>
          </Card>

          <Card title="Sign-in methods">
            {methods.length ? (
              <ul className="stack" style={{ gap: 10 }}>
                {methods.map((m) => (
                  <li key={m.kind} className="method">
                    <Icon name={m.kind === 'email' ? 'mail' : 'phone'} size={18} />
                    <div style={{ minWidth: 0 }}>
                      <div><b>{m.label}</b></div>
                      <div className="muted wrap-anywhere" style={{ fontSize: 13 }}>{m.kind === 'phone' ? displayPhone(m.identifier) || m.identifier : m.identifier}</div>
                      <div className="row" style={{ gap: 6, marginTop: 4 }}>
                        {m.verified ? <Chip tone="ok">Verified</Chip> : <Chip tone="warn">Not verified</Chip>}
                        {m.locked ? <Chip tone="err">Locked after failed attempts</Chip> : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">{erased ? 'Removed when the customer was erased.' : 'No sign-in method: this customer checked out as a guest.'}</p>}
          </Card>

          <Card title="Consent">
            <dl className="kv">
              <dt>WhatsApp updates</dt><dd>{c.consent?.whatsappOptIn ? <span className="ok-text">Yes</span> : 'No'}<div className="muted" style={{ fontSize: 12.5 }}>Order and delivery messages</div></dd>
              <dt>Marketing</dt><dd>{c.consent?.marketingOptIn ? <span className="ok-text">Yes</span> : 'No'}<div className="muted" style={{ fontSize: 12.5 }}>Offers and news</div></dd>
            </dl>
          </Card>

          {c.recentSecurityEvents?.length ? (
            <Card title="Account activity">
              <ol className="timeline" aria-label="Recent account activity">
                {c.recentSecurityEvents.map((e, i) => (
                  <li key={i}>
                    <div className={isWarningEvent(e.event) ? 'warn-text' : undefined}><b>{eventLabel(e.event)}</b></div>
                    <div className="muted" style={{ fontSize: 12.5 }}>{formatDateTime(e.at)}</div>
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}
        </div>
      </div>

      <ConfirmDialog open={dialog === 'deactivate'} title="Deactivate this account?" confirmLabel="Deactivate account" danger busy={busy} onConfirm={() => setActive(false)} onCancel={close}>
        <p><b>{c.name}</b> will be signed out on every device and will not be able to sign in. Their orders, addresses and details stay as they are, and you can reactivate the account at any time.</p>
        <Field label="Reason (optional, kept in the audit log)" hint={`${reason.length}/200`}><Textarea value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} style={{ minHeight: 64 }} placeholder="e.g. Asked us to close the account" /></Field>
        {dlgError ? <div className="form-error" role="alert">{dlgError}</div> : null}
      </ConfirmDialog>
      <ConfirmDialog open={dialog === 'reactivate'} title="Reactivate this account?" confirmLabel="Reactivate account" busy={busy} onConfirm={() => setActive(true)} onCancel={close}>
        <p><b>{c.name}</b> will be able to sign in again with their existing email, password or phone.</p>
        <Field label="Reason (optional, kept in the audit log)" hint={`${reason.length}/200`}><Textarea value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} style={{ minHeight: 64 }} /></Field>
        {dlgError ? <div className="form-error" role="alert">{dlgError}</div> : null}
      </ConfirmDialog>

      <Modal open={dialog === 'erase'} onClose={close} dismissible={!busy} wide title="Erase this customer’s personal data?"
        footer={<><Button onClick={close} disabled={busy} data-autofocus>Cancel</Button><Button variant="danger" icon="trash" loading={busy} disabled={!eraseReady(typed) || open.length > 0} onClick={erase}>Erase permanently</Button></>}>
        <div className="stack" style={{ gap: 14 }}>
          <p>Use this when <b>{c.name}</b> asks the shop to delete their data. It cannot be undone.</p>
          {open.length ? (
            <div className="callout err" role="alert"><b>{formatNumber(open.length)} order{open.length === 1 ? ' is' : 's are'} still in progress</b> ({open.map((o) => o.orderNo).join(', ')}). Deliver, cancel or refund {open.length === 1 ? 'it' : 'them'} first; the server refuses to erase a customer with open orders.</div>
          ) : null}
          <div className="grid cols-2 erase-grid">
            <div className="erase-col removed">
              <h3><Icon name="trash" size={16} />Removed now</h3>
              <ul>
                <li>Name, phone number and email (shown as “Erased customer”)</li>
                <li>Passwords and sign-in methods; signed out on every device</li>
                <li>Saved addresses and wishlist</li>
                <li>WhatsApp and marketing consent</li>
              </ul>
            </div>
            <div className="erase-col kept">
              <h3><Icon name="archive" size={16} />Kept</h3>
              <ul>
                <li>Orders, payments and invoices: the shop must keep them as tax records, including the delivery details printed on them</li>
                <li>Sales totals and reports (amounts only)</li>
              </ul>
            </div>
          </div>
          <Field label={`Type ${ERASE_WORD} to confirm`} hint="Capital letters, exactly as shown"><Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} disabled={busy || open.length > 0} /></Field>
          {dlgError ? <div className="form-error" role="alert">{dlgError}</div> : null}
        </div>
      </Modal>
    </>
  )
}
