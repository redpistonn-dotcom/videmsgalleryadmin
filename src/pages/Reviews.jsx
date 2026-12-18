// Review moderation: queue with counts per status, approve, reject with a reason, reply, delete, product filter.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { formatDate, formatDateTime, formatNumber, relativeTime } from '../lib/format.js'
import { useDebounced, usePageTitle, useQuery, useUrlState } from '../lib/hooks.js'
import { REJECT_REASONS, REVIEW_LIMITS, reviewCounts, reviewStatus, stars, validateReject, validateReply } from '../lib/reviews.js'
import { Button, Card, Chip, ConfirmDialog, EmptyState, ErrorState, Field, Icon, LoadingBlock, Modal, PageHeader, Pagination, SearchBox, Select, Tabs, Textarea, useToast } from '../ui/index.jsx'

const LIMIT = 20
const DEFAULTS = { status: 'pending', q: '', productId: '', page: '1' }
const STATUS_TABS = [['pending', 'Waiting'], ['approved', 'Published'], ['rejected', 'Rejected'], ['all', 'All']]

export default function Reviews() {
  usePageTitle('Reviews')
  const { can } = useAuth()
  const toast = useToast()
  const [f, setF] = useUrlState(DEFAULTS)
  const [text, setText] = useState(f.q)
  const dq = useDebounced(text, 350)
  useEffect(() => { if (dq !== f.q) setF({ q: dq }) }, [dq]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setText(f.q) }, [f.q])
  const page = Math.max(1, Number(f.page) || 1)
  const status = STATUS_TABS.some(([k]) => k === f.status) ? f.status : 'pending'
  const { data, error, loading, reload, setData } = useQuery(
    (signal) => api.get('/admin/reviews', { status, q: f.q, productId: f.productId, page, limit: LIMIT }, { signal }),
    [status, f.q, f.productId, page],
  )
  const products = useQuery((signal) => api.get('/admin/products', { sort: 'name', limit: 100 }, { signal }).catch(() => null), [])
  const [busyId, setBusyId] = useState('')
  const [rejecting, setRejecting] = useState(null)
  const [replying, setReplying] = useState(null)
  const [removing, setRemoving] = useState(null)

  const counts = reviewCounts(data?.counts)
  const items = data?.items || []
  const productName = items.find((r) => r.product?.id === f.productId)?.product?.name
  const productOptions = useMemo(() => {
    const list = (products.data?.items || []).map((p) => ({ value: p.id, label: p.name }))
    if (f.productId && !list.some((o) => o.value === f.productId)) list.unshift({ value: f.productId, label: productName || 'Selected product' })
    return list
  }, [products.data, f.productId, productName])
  const filtersOn = !!(f.q || f.productId)
  const clear = () => { setText(''); setF({ q: '', productId: '' }) }

  const patch = async (r, body, okText) => {
    setBusyId(r.id)
    try {
      const next = await api.patch(`/admin/reviews/${r.id}`, body)
      setData((d) => (d ? { ...d, items: d.items.map((x) => (x.id === r.id ? next : x)) } : d))
      toast.success(okText)
      reload()
      return next
    } catch (e) { toast.error(e.message); throw e } finally { setBusyId('') }
  }
  const remove = async () => {
    const r = removing
    setBusyId(r.id)
    try {
      await api.del(`/admin/reviews/${r.id}`)
      setRemoving(null)
      toast.success('Review deleted.')
      reload()
    } catch (e) { toast.error(e.message) } finally { setBusyId('') }
  }

  const tabs = STATUS_TABS.map(([id, label]) => ({ id, label: <>{label}<span className={`count-pill${id === 'pending' && counts.pending ? ' hot' : ''}`}>{formatNumber(counts[id])}</span></> }))

  return (
    <>
      <PageHeader title="Reviews" subtitle="Customers who bought a product can review it. Reviews appear on the product page only after you publish them." />
      <Tabs tabs={tabs} value={status} onChange={(s) => setF({ status: s })} label="Review status" />
      <form className="filters" onSubmit={(e) => e.preventDefault()} role="search" aria-label="Filter reviews">
        <SearchBox label="Search reviews" value={text} onChange={setText} placeholder="Words, customer or product" />
        <Field label="Product"><Select value={f.productId} onChange={(e) => setF({ productId: e.target.value })} placeholder="All products" options={productOptions} /></Field>
        {filtersOn ? <Button variant="ghost" onClick={clear}>Clear filters</Button> : null}
      </form>
      {!can.write ? <div className="callout info" style={{ marginBottom: 16 }}>You have view-only access. An owner or admin can publish, reject or answer reviews.</div> : null}

      <div role="tabpanel" id={`panel-${status}`} aria-labelledby={`tab-${status}`}>
        {error && !data ? <Card><ErrorState error={error} onRetry={reload} title={error.status === 404 ? 'Reviews are not available yet' : undefined} /></Card>
          : !data ? <Card><LoadingBlock lines={6} label="Loading reviews" /></Card>
          : !items.length ? (
            <Card>{filtersOn
              ? <EmptyState icon="search" title="No reviews match" action={<Button onClick={clear}>Clear filters</Button>}>Try other words or another product.</EmptyState>
              : status === 'pending' ? <EmptyState icon="checkCircle" title="All caught up">No reviews are waiting for approval. New ones appear here as customers write them.</EmptyState>
              : <EmptyState icon="star" title="No reviews here yet">Reviews you {status === 'rejected' ? 'reject' : 'publish'} are listed here.</EmptyState>}
            </Card>
          ) : (
            <div className="stack" aria-busy={loading}>
              <ul className="review-list" aria-label="Reviews">
                {items.map((r) => (
                  <li key={r.id}>
                    <ReviewCard r={r} canWrite={can.write} busy={busyId === r.id}
                      onApprove={() => patch(r, { status: 'approved' }, 'Review published.').catch(() => {})}
                      onReject={() => setRejecting(r)} onReply={() => setReplying(r)} onDelete={() => setRemoving(r)}
                      onProduct={() => setF({ productId: r.product?.id })} filtered={!!f.productId} />
                  </li>
                ))}
              </ul>
              <Card pad={false}><Pagination page={data.page} totalPages={data.totalPages || Math.max(1, Math.ceil(data.total / LIMIT))} total={data.total} limit={LIMIT} onPage={(p) => setF({ page: p }, { keepPage: true })} noun="reviews" /></Card>
            </div>
          )}
      </div>

      <RejectModal review={rejecting} onClose={() => setRejecting(null)} onSubmit={async (reason) => { await patch(rejecting, { status: 'rejected', rejectReason: reason }, rejecting.status === 'rejected' ? 'Reason updated.' : 'Review rejected.'); setRejecting(null) }} />
      <ReplyModal review={replying} onClose={() => setReplying(null)} onSubmit={async (reply) => { await patch(replying, { reply }, reply ? 'Reply saved.' : 'Reply removed.'); setReplying(null) }} />
      <ConfirmDialog open={!!removing} title="Delete this review?" confirmLabel="Delete review" danger busy={busyId === removing?.id} onConfirm={remove} onCancel={() => setRemoving(null)}>
        <p>The review{removing?.title ? <> “<b className="wrap-anywhere">{removing.title}</b>”</> : null} by {removing?.author || 'the customer'} is removed for good and the product rating is recalculated. This cannot be undone.</p>
        <p className="muted" style={{ marginTop: 8 }}>To hide a review but keep a record of it, reject it instead.</p>
      </ConfirmDialog>
    </>
  )
}

function ReviewCard({ r, canWrite, busy, onApprove, onReject, onReply, onDelete, onProduct, filtered }) {
  const s = reviewStatus(r.status)
  const st = stars(r.rating)
  return (
    <article className={`card review-card s-${r.status}`} aria-labelledby={`rv-${r.id}`}>
      <div className="rv-head">
        <span className="rv-stars" role="img" aria-label={st.label}>{st.text}</span>
        <Chip tone={s.tone}>{s.label}</Chip>
        <span className="muted rv-date" title={formatDateTime(r.createdAt)}>{relativeTime(r.createdAt)}</span>
      </div>
      <h3 id={`rv-${r.id}`} className="rv-title wrap-anywhere">{r.title || <span className="muted">(No title)</span>}</h3>
      {r.body ? <p className="rv-body wrap-anywhere">{r.body}</p> : null}
      <dl className="rv-meta">
        <div><dt>Product</dt><dd>{r.product?.id ? <Link to={`/products/${r.product.id}`}>{r.product.name}</Link> : r.product?.name}{!filtered && r.product?.id ? <> · <button type="button" className="linkbtn" onClick={onProduct}>Only this product</button></> : null}</dd></div>
        <div><dt>By</dt><dd className="wrap-anywhere">{r.customer?.id ? <Link to={`/customers/${r.customer.id}`}>{r.author || r.customer.name}</Link> : r.author || 'Customer'}<span className="verified-line"><Icon name="checkCircle" size={14} />Verified purchase</span></dd></div>
        {r.orderNo ? <div><dt>Order</dt><dd><Link to={`/orders/${encodeURIComponent(r.orderNo)}`} className="mono">{r.orderNo}</Link></dd></div> : null}
        <div><dt>Written</dt><dd>{formatDate(r.createdAt)}</dd></div>
      </dl>
      {r.status === 'rejected' && r.rejectReason ? <div className="callout err rv-note"><b>Reason shown to the customer:</b> <span className="wrap-anywhere">{r.rejectReason}</span></div> : null}
      {r.reply?.body ? (
        <div className="rv-reply">
          <div className="row between"><b>Reply from the shop</b>{r.reply.at ? <span className="muted" style={{ fontSize: 12.5 }}>{formatDate(r.reply.at)}</span> : null}</div>
          <p className="wrap-anywhere">{r.reply.body}</p>
        </div>
      ) : null}
      {canWrite ? (
        <div className="rv-actions">
          {r.status !== 'approved' ? <Button size="sm" variant="primary" icon="check" loading={busy} onClick={onApprove}>Publish</Button> : null}
          {r.status !== 'rejected' ? <Button size="sm" icon="ban" disabled={busy} onClick={onReject}>{r.status === 'approved' ? 'Unpublish' : 'Reject'}</Button> : <Button size="sm" icon="edit" disabled={busy} onClick={onReject}>Edit reason</Button>}
          <Button size="sm" icon="reply" disabled={busy} onClick={onReply}>{r.reply?.body ? 'Edit reply' : 'Reply'}</Button>
          <Button size="sm" variant="ghost" icon="trash" className="danger-text" disabled={busy} onClick={onDelete}>Delete</Button>
        </div>
      ) : null}
    </article>
  )
}

function RejectModal({ review, onClose, onSubmit }) {
  const [choice, setChoice] = useState('')
  const [other, setOther] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!review) return
    const cur = review.rejectReason || ''
    setChoice(cur ? (REJECT_REASONS.includes(cur) ? cur : 'other') : REJECT_REASONS[0])
    setOther(cur && !REJECT_REASONS.includes(cur) ? cur : '')
    setErr('')
  }, [review])
  const reason = choice === 'other' ? other : choice
  const submit = async (e) => {
    e?.preventDefault()
    const v = validateReject(reason)
    setErr(v)
    if (v) return
    setBusy(true)
    try { await onSubmit(reason.trim()) } catch (er) { setErr(er.message) } finally { setBusy(false) }
  }
  const editing = review?.status === 'rejected'
  return (
    <Modal open={!!review} onClose={busy ? undefined : onClose} title={editing ? 'Change the reason' : review?.status === 'approved' ? 'Unpublish this review?' : 'Reject this review?'}
      description="The review stays hidden from the shop. The customer sees the reason in their account."
      footer={<><Button onClick={onClose} disabled={busy}>Cancel</Button><Button variant="danger" loading={busy} onClick={submit}>{editing ? 'Save reason' : 'Reject review'}</Button></>}>
      <form onSubmit={submit} noValidate className="stack">
        <fieldset className="radio-list">
          <legend className="label">Reason</legend>
          {REJECT_REASONS.map((x) => (
            <label key={x} className="radio"><input type="radio" name="reject-reason" value={x} checked={choice === x} onChange={() => setChoice(x)} /><span>{x}</span></label>
          ))}
          <label className="radio"><input type="radio" name="reject-reason" value="other" checked={choice === 'other'} onChange={() => setChoice('other')} /><span>Another reason</span></label>
        </fieldset>
        {choice === 'other' ? (
          <Field label="Reason for the customer" error={err} hint={`${other.trim().length}/${REVIEW_LIMITS.rejectReason}`}>
            <Textarea value={other} onChange={(e) => setOther(e.target.value)} maxLength={REVIEW_LIMITS.rejectReason} autoFocus />
          </Field>
        ) : err ? <div className="form-error" role="alert">{err}</div> : null}
      </form>
    </Modal>
  )
}

function ReplyModal({ review, onClose, onSubmit }) {
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  useEffect(() => { if (review) { setText(review.reply?.body || ''); setErr('') } }, [review])
  const save = async (value, which) => {
    const v = validateReply(value)
    setErr(v)
    if (v) return
    setBusy(which)
    try { await onSubmit(value.trim() || null) } catch (er) { setErr(er.message) } finally { setBusy('') }
  }
  const had = !!review?.reply?.body
  return (
    <Modal open={!!review} onClose={busy ? undefined : onClose} title={had ? 'Edit your reply' : 'Reply to this review'}
      description={review?.status === 'approved' ? 'Your reply is shown under the review on the product page.' : 'Your reply is shown under the review once the review is published.'}
      footer={<>
        {had ? <Button variant="ghost" className="danger-text" icon="trash" loading={busy === 'remove'} disabled={!!busy} onClick={() => save('', 'remove')}>Remove reply</Button> : null}
        <Button onClick={onClose} disabled={!!busy}>Cancel</Button>
        <Button variant="primary" loading={busy === 'save'} disabled={!!busy || !text.trim()} onClick={() => save(text, 'save')}>Save reply</Button>
      </>}>
      {review ? <blockquote className="rv-quote wrap-anywhere"><span className="rv-stars" aria-hidden="true">{stars(review.rating).text}</span> <b>{review.title}</b>{review.body ? <><br />{review.body.length > 280 ? `${review.body.slice(0, 280)}…` : review.body}</> : null}</blockquote> : null}
      <Field label="Your reply" error={err} hint={`${text.trim().length}/${REVIEW_LIMITS.reply}. Be friendly and specific; never include personal details.`}>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={REVIEW_LIMITS.reply} style={{ minHeight: 140 }} autoFocus />
      </Field>
    </Modal>
  )
}
