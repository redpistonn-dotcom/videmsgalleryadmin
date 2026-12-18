// Abandoned carts: option lists, the "who can be e-mailed" rule (mirrors the server), contact links and wording.
export const IDLE_OPTIONS = [
  { value: '1', label: '1 hour or more' },
  { value: '6', label: '6 hours or more' },
  { value: '24', label: '1 day or more' },
  { value: '72', label: '3 days or more' },
  { value: '168', label: '7 days or more' },
  { value: '720', label: '30 days or more' },
]

export const WHO_OPTIONS = [
  { value: 'all', label: 'Everyone' },
  { value: 'customers', label: 'Signed-in customers' },
  { value: 'guests', label: 'Anonymous visitors' },
]

export const SKIP_LABEL = {
  no_account: 'Anonymous visitor, nobody to contact',
  no_email: 'No email address',
  no_consent: "Has not agreed to receive offers",
  recently_contacted: 'Already contacted recently',
  duplicate: 'Same customer already in this send',
  cart_gone: 'Cart changed or was emptied',
}

const DAY = 86_400_000

/** Why this row cannot get a promotional e-mail right now (null = it can). The server enforces the same rules. */
export function promoBlock(item, cooldownDays = 3, now = Date.now()) {
  const c = item.customer
  if (!c) return 'no_account'
  if (!c.email) return 'no_email'
  if (!c.marketingOptIn) return 'no_consent'
  if (item.lastPromo?.status === 'sent' && now - new Date(item.lastPromo.at).getTime() < cooldownDays * DAY) return 'recently_contacted'
  return null
}

export const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || ''

/** "Halo Arc Floor Lamp × 2, Aria Sofa" */
export function linesText(lines, max = 3) {
  const parts = (lines || []).map((l) => `${l.name}${l.qty > 1 ? ` × ${l.qty}` : ''}`)
  return parts.length > max ? `${parts.slice(0, max).join(', ')} and ${parts.length - max} more` : parts.join(', ')
}

const digits = (p) => String(p || '').replace(/\D/g, '').slice(-10)
export const telLink = (phone) => (digits(phone).length === 10 ? `tel:+91${digits(phone)}` : null)

export function callScript(item) {
  const name = firstName(item.customer?.name)
  return `Hi${name ? ` ${name}` : ''}, we noticed you left ${linesText(item.lines, 2) || 'some items'} in your cart. Can we help you complete your order?`
}

/** wa.me opens a chat in the admin's own WhatsApp with the text ready to send; nothing goes through the server. */
export const whatsappLink = (item) => (digits(item.customer?.phone).length === 10 ? `https://wa.me/91${digits(item.customer.phone)}?text=${encodeURIComponent(callScript(item))}` : null)

export const DEFAULT_PROMO = {
  subject: 'You left something in your cart',
  message: 'Hi {{name}},\n\nYou left a few pieces in your cart. They are still waiting for you, and we are happy to help with any questions about sizes, finishes or delivery.\n\nWarm regards,\nThe team',
}

export function sendSummary(r) {
  const parts = []
  if (r.sent) parts.push(`${r.sent} sent`)
  if (r.failed) parts.push(`${r.failed} failed`)
  if (r.skipped) parts.push(`${r.skipped} skipped`)
  return parts.join(', ') || 'Nothing was sent'
}
