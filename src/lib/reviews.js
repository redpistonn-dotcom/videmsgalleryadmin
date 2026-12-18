// Review moderation and newsletter helpers (pure, unit tested).

export const REVIEW_STATUS = {
  pending: { tone: 'warn', label: 'Waiting for approval' },
  approved: { tone: 'ok', label: 'Published' },
  rejected: { tone: 'err', label: 'Rejected' },
}
export const reviewStatus = (s) => REVIEW_STATUS[s] || { tone: 'neutral', label: String(s || '') }

export const REVIEW_LIMITS = { rejectReason: 200, reply: 1000 }
/** Quick picks for the reject dialog (shown to the customer in their account). */
export const REJECT_REASONS = [
  'The review is not about the product',
  'It contains personal details (phone, address, email)',
  'It uses offensive language',
  'It looks like spam or advertising',
]

/** "★★★★☆" plus a sentence for screen readers. */
export function stars(rating) {
  const n = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)))
  return { text: '★'.repeat(n) + '☆'.repeat(5 - n), label: `${n} out of 5 stars` }
}

export function validateReject(reason) {
  const r = String(reason ?? '').trim()
  if (!r) return 'Tell the customer why (they see this in their account)'
  if (r.length > REVIEW_LIMITS.rejectReason) return `At most ${REVIEW_LIMITS.rejectReason} characters`
  return ''
}
export function validateReply(text) {
  const r = String(text ?? '').trim()
  if (r.length > REVIEW_LIMITS.reply) return `At most ${REVIEW_LIMITS.reply} characters`
  return ''
}

/** Counts for the status tabs; `all` is derived when the API does not send it. */
export function reviewCounts(c) {
  const pending = Number(c?.pending) || 0
  const approved = Number(c?.approved) || 0
  const rejected = Number(c?.rejected) || 0
  return { pending, approved, rejected, all: Number(c?.all) || pending + approved + rejected }
}

/** How many rows have `field` within the last `days` days. */
export function countSince(items, field, days, now = Date.now()) {
  const since = now - days * 86_400_000
  return (Array.isArray(items) ? items : []).filter((i) => { const t = new Date(i?.[field]).getTime(); return Number.isFinite(t) && t >= since }).length
}

export const NEWSLETTER_STATUS = {
  subscribed: { tone: 'ok', label: 'Subscribed' },
  unsubscribed: { tone: 'neutral', label: 'Unsubscribed' },
}
export const NEWSLETTER_SOURCE = { footer: 'Website footer', checkout: 'Checkout', account: 'Customer account' }
