import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../lib/api.js'
import { formatDate, formatDateTime, formatINR, titleCase } from '../lib/format.js'
import { usePageTitle, useQuery } from '../lib/hooks.js'
import { ACTION_LABEL, DESTRUCTIVE, FLOW, NOTIFIES, STATUS_LABEL, consequenceText, isStepDone, nextActions } from '../lib/orderRules.js'
import { Button, Card, Chip, ConfirmDialog, EmptyState, ErrorState, Field, Icon, Input, LinkButton, LoadingBlock, PageHeader, PayChip, StatusChip, Textarea, UnsavedGuard, useToast } from '../ui/index.jsx'
import { invoiceAvailability } from '../lib/invoice.js'

const TEMPLATE = { order_confirmed: 'Order confirmed', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' }
const NOTE_TONE = { queued: 'warn', sent: 'info', delivered: 'ok', read: 'ok', failed: 'err' }

export default function OrderDetail() {
  const { id } = useParams()
  const { data: order, error, loading, reload, setData } = useQuery((signal) => api.get(`/admin/orders/${encodeURIComponent(id)}`, undefined, { signal }), [id])
  usePageTitle(order ? `Order ${order.orderNo}` : 'Order')
  const toast = useToast()
  const [pending, setPending] = useState(null) // status the user is about to apply
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  const [del, setDel] = useState({ date: '', note: '' })
  const [delErr, setDelErr] = useState({})
  const [delBusy, setDelBusy] = useState(false)
  useEffect(() => { if (order) setDel({ date: order.deliveryDate ? String(order.deliveryDate).slice(0, 10) : '', note: order.deliveryNote || '' }) }, [order?.id, order?.deliveryDate, order?.deliveryNote]) // eslint-disable-line react-hooks/exhaustive-deps
  const delDirty = !!order && (del.date !== (order.deliveryDate ? String(order.deliveryDate).slice(0, 10) : '') || del.note !== (order.deliveryNote || ''))

  if (error && !order) return <Card><ErrorState error={error} onRetry={reload} title={error.status === 404 ? 'Order not found' : undefined} /></Card>
  if (!order) return <Card><LoadingBlock lines={8} label="Loading order" /></Card>

  const actions = nextActions(order.status, order.allowedNext)

  const apply = async () => {
    setBusy(true)
    setActionError('')
    try {
      const r = await api.patch(`/admin/orders/${encodeURIComponent(order.id)}/status`, { status: pending, note: note.trim() || undefined })
      setData(r)
      toast.success(`Order ${r.orderNo} is now ${STATUS_LABEL[r.status].toLowerCase()}.`)
      setPending(null)
      setNote('')
    } catch (e) {
      setActionError(e.status === 409 ? 'That status change is no longer allowed. The order was updated elsewhere; the page has been refreshed.' : e.message)
      if (e.status === 409) reload()
    } finally { setBusy(false) }
  }

  const saveDelivery = async (e) => {
    e.preventDefault()
    setDelErr({})
    setDelBusy(true)
    try {
      const r = await api.patch(`/admin/orders/${encodeURIComponent(order.id)}/delivery`, { deliveryDate: del.date || null, deliveryNote: del.note.trim() || null })
      setData(r)
      toast.success('Delivery details saved.')
    } catch (er) {
      const fe = er.fieldErrors
      setDelErr({ date: fe.deliveryDate, note: fe.deliveryNote, form: Object.keys(fe).length ? '' : er.message })
    } finally { setDelBusy(false) }
  }

  const t = order.totals
  const a = order.address
  const addressLines = [a.line1, a.line2, a.landmark && `Landmark: ${a.landmark}`, `${a.city}, ${a.state} ${a.pincode}`].filter(Boolean)
  const directionsUrl = a.location
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${a.location.latitude},${a.location.longitude}`)}`
    : null
  const mapPinUrl = a.location
    ? `https://www.openstreetmap.org/?mlat=${a.location.latitude}&mlon=${a.location.longitude}#map=16/${a.location.latitude}/${a.location.longitude}`
    : null
  const flowStep = FLOW.includes(order.status) ? order.status : null
  const invoice = invoiceAvailability(order)

  return (
    <>
      <UnsavedGuard dirty={delDirty && !delBusy} />
      <PageHeader
        back={{ to: '/orders', label: 'All orders' }}
        title={<span className="mono">{order.orderNo}</span>}
        subtitle={`Placed ${formatDateTime(order.placedAt)}`}
        actions={(
          <div className="row no-print head-actions">
            <Button icon="print" onClick={() => window.print()}>Print order</Button>
            {invoice.available
              ? <LinkButton to={`/orders/${encodeURIComponent(order.id || order.orderNo)}/invoice`} icon="file" variant="primary">Tax invoice</LinkButton>
              : <span className="why-disabled"><Button icon="file" disabled aria-describedby="invoice-why">Tax invoice</Button><small id="invoice-why">{invoice.reason}</small></span>}
          </div>
        )}
      />
      <div className="row" style={{ marginBottom: 16 }}>
        <StatusChip status={order.status} /><PayChip status={order.paymentStatus} />
        {order.zone ? <Chip tone="neutral" dot={false}>{order.zone === 'within' ? 'Within delivery radius' : 'Outside delivery radius'}</Chip> : null}
      </div>

      {flowStep ? (
        <Card className="no-print" style={{ marginBottom: 16 }}>
          <ol className="progress" aria-label="Order progress">
            {FLOW.map((s) => <li key={s} className={s === order.status ? 'now' : isStepDone(order.status, s) ? 'done' : ''} aria-current={s === order.status ? 'step' : undefined}>{STATUS_LABEL[s]}</li>)}
          </ol>
        </Card>
      ) : null}

      <div className="grid side order-layout">
        <div className="stack">
          <Card title="Items">
            <div>
              {order.items.map((i) => (
                <div className="item-row" key={i.id}>
                  <div style={{ minWidth: 0 }}>
                    <div><b>{i.name}</b> <span className="muted">× {i.qty}</span></div>
                    {i.meta || i.finish ? <div className="muted" style={{ fontSize: 13 }}>{[i.meta, i.finish && `Finish: ${i.finish}`].filter(Boolean).join(' · ')}</div> : null}
                    {i.config?.length ? (
                      <div className="combo-cfg" aria-label={`Combo configuration for ${i.name}`}>
                        {i.config.map((c) => (
                          <div className="line" key={c.slotId || c.slot}>
                            <span><b>{c.slot}</b>: {c.qty > 1 ? `${c.qty} × ` : ''}{c.name}</span>
                            <span>{c.delta === 0 ? <span className="muted">Default piece</span> : <span className={c.delta > 0 ? 'warn-text' : 'ok-text'}>Swapped, {c.delta > 0 ? '+' : '−'}{formatINR(Math.abs(c.delta))}</span>}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="right mono"><div>{formatINR(i.lineTotal)}</div><div className="muted" style={{ fontSize: 12.5 }}>{formatINR(i.unitPrice)} each</div></div>
                </div>
              ))}
            </div>
            <hr className="sep" />
            <div className="totals">
              <div className="line"><span>Subtotal</span><span className="mono">{formatINR(t.subtotal)}</span></div>
              {t.discount > 0 ? <div className="line"><span>Discount{t.coupon ? <> (<span className="kbd">{t.coupon}</span>)</> : null}</span><span className="mono ok-text">−{formatINR(t.discount)}</span></div> : null}
              <div className="line"><span>Shipping</span><span className="mono">{t.shippingToBeConfirmed ? <span className="warn-text">To be confirmed</span> : t.shipping === 0 ? <span className="ok-text">Free</span> : formatINR(t.shipping)}</span></div>
              <div className="line grand"><span>Total</span><span className="mono">{formatINR(t.total)}</span></div>
              {t.shippingToBeConfirmed ? <p className="muted" style={{ fontSize: 13 }}>The delivery address is outside the delivery radius. Shipping is not in this total; agree it with the customer.</p> : null}
            </div>
          </Card>

          <Card title="Payments">
            {order.payments.length ? (
              <ul className="stack" style={{ gap: 8 }}>
                {order.payments.map((p) => (
                  <li key={p.id} className="row between"><span><b>{formatINR(p.amount)}</b> <span className="muted">via {p.provider}{p.method ? ` (${p.method})` : ''}</span></span><span className="row"><span className="muted">{formatDateTime(p.at)}</span><Chip tone={p.status === 'success' ? 'ok' : p.status === 'failed' ? 'err' : 'warn'}>{titleCase(p.status)}</Chip></span></li>
                ))}
              </ul>
            ) : <p className="muted">No payment has been recorded for this order yet.</p>}
          </Card>

          <Card title="WhatsApp messages">
            {order.notifications.length ? (
              <ul className="stack" style={{ gap: 10 }}>
                {order.notifications.map((n) => (
                  <li key={n.id}>
                    <div className="row between"><b>{TEMPLATE[n.template] || titleCase(n.template)}</b><Chip tone={NOTE_TONE[n.status] || 'neutral'}>{titleCase(n.status)}</Chip></div>
                    <div className="muted" style={{ fontSize: 12.5 }}>{formatDateTime(n.at)} · {n.attempts} attempt{n.attempts === 1 ? '' : 's'}{n.status === 'queued' ? ' · waiting to be sent' : ''}</div>
                    {n.error ? <div className="err-text" style={{ fontSize: 13 }}>{n.error}</div> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="muted">No messages have been queued for this order.</p>}
          </Card>
        </div>

        <div className="stack">
          <Card title="Update status" className="no-print">
            {actions.length ? (
              <div className="stack" style={{ gap: 10 }}>
                {actions.map((s) => (
                  <Button key={s} variant={DESTRUCTIVE.has(s) ? 'outline-danger' : 'primary'} className="btn-block" onClick={() => { setPending(s); setNote(''); setActionError('') }}>{ACTION_LABEL[s] || STATUS_LABEL[s]}</Button>
                ))}
                <p className="muted" style={{ fontSize: 12.5 }}>Only the moves allowed from “{STATUS_LABEL[order.status]}” are shown.</p>
              </div>
            ) : <EmptyState icon="check" title={`This order is ${STATUS_LABEL[order.status].toLowerCase()}`}>No further status changes are possible.</EmptyState>}
          </Card>

          <Card title="Customer">
            <dl className="kv">
              <dt>Name</dt><dd>{order.customer.name}</dd>
              <dt>Phone</dt><dd>
                <a href={`tel:+91${order.customer.phone}`} className="mono tel-link">{order.customer.phone}</a>
                {/^\d{10}$/.test(order.customer.phone || '') ? <div className="contact-actions" style={{ marginTop: 8 }}><a className="btn btn-secondary btn-sm" href={`tel:+91${order.customer.phone}`}><Icon name="phone" size={16} /> Call</a><a className="btn btn-secondary btn-sm" href={`https://wa.me/91${order.customer.phone}?text=${encodeURIComponent(`Hi ${order.customer.name.split(' ')[0]}, this is about your order ${order.orderNo}.`)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></div> : null}
              </dd>
              {order.customer.email ? <><dt>Email</dt><dd>{order.customer.email}</dd></> : null}
              <dt>Address</dt><dd>{addressLines.map((l, i) => <div key={i}>{l}</div>)}
                {mapPinUrl && <div className="row" style={{ gap: 12, marginTop: 8 }}><a href={mapPinUrl} target="_blank" rel="noopener noreferrer">View pin in OpenStreetMap</a><a href={directionsUrl} target="_blank" rel="noopener noreferrer">Open directions</a></div>}
              </dd>
              {order.notes ? <><dt>Customer note</dt><dd>{order.notes}</dd></> : null}
            </dl>
          </Card>

          <Card title="Delivery" className="no-print">
            <form onSubmit={saveDelivery} noValidate className="stack">
              {delErr.form ? <div className="form-error" role="alert">{delErr.form}</div> : null}
              <Field label="Delivery date" error={delErr.date} hint={order.deliveryDate ? `Currently ${formatDate(order.deliveryDate)}` : 'Not scheduled yet'}><Input type="date" value={del.date} onChange={(e) => setDel({ ...del, date: e.target.value })} /></Field>
              <Field label="Admin note" error={delErr.note} hint={`${del.note.length}/500`}><Textarea value={del.note} maxLength={500} onChange={(e) => setDel({ ...del, note: e.target.value })} /></Field>
              <div className="form-actions"><Button type="submit" variant="primary" loading={delBusy} disabled={!delDirty}>Save delivery details</Button>{delDirty ? <span className="unsaved-dot">Unsaved</span> : null}</div>
            </form>
          </Card>
          <Card title="Delivery" className="print-only">
            <dl className="kv"><dt>Delivery date</dt><dd>{order.deliveryDate ? formatDate(order.deliveryDate) : 'Not scheduled'}</dd><dt>Note</dt><dd>{order.deliveryNote || '—'}</dd></dl>
          </Card>

          <Card title="Status history">
            <ol className="timeline" aria-label="Status history">
              {[...order.history].reverse().map((h, i) => (
                <li key={i}>
                  <div><b>{STATUS_LABEL[h.to] || h.to}</b>{h.from ? <span className="muted"> (from {STATUS_LABEL[h.from] || h.from})</span> : <span className="muted"> (order placed)</span>}</div>
                  <div className="muted" style={{ fontSize: 12.5 }}>{formatDateTime(h.at)}{h.by ? ` · ${h.by}` : ''}</div>
                  {h.note ? <div style={{ fontSize: 13 }}>“{h.note}”</div> : null}
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={!!pending}
        title={pending ? `${ACTION_LABEL[pending] || STATUS_LABEL[pending]}?` : ''}
        confirmLabel={pending ? ACTION_LABEL[pending] : 'Confirm'}
        danger={pending ? DESTRUCTIVE.has(pending) : false}
        busy={busy}
        onConfirm={apply}
        onCancel={() => { setPending(null); setActionError('') }}
      >
        <p>Order <b>{order.orderNo}</b> will move from <b>{STATUS_LABEL[order.status]}</b> to <b>{pending ? STATUS_LABEL[pending] : ''}</b>.</p>
        {pending && DESTRUCTIVE.has(pending) ? <div className="callout err"><Icon name="alert" size={16} /> {consequenceText(order.status, pending)}</div> : null}
        {pending === 'confirmed' ? <p className="muted">The reserved stock is converted to a sale.</p> : null}
        {pending && NOTIFIES[pending] ? <p className="muted">A WhatsApp {NOTIFIES[pending]} is queued for the customer.</p> : null}
        <Field label="Note (optional, saved in the history)"><Textarea value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} style={{ minHeight: 64 }} /></Field>
        {actionError ? <div className="form-error" role="alert">{actionError}</div> : null}
      </ConfirmDialog>
    </>
  )
}
