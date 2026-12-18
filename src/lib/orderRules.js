// Order status rules. Mirrors backend/src/lib/constants.js TRANSITIONS; the API's `allowedNext` is the authority,
// this map is used to label things, to cross-check the server list, and for unit tests.
export const ORDER_STATUSES = ['pending_payment', 'confirmed', 'processing', 'packed', 'out_for_delivery', 'delivered', 'cancelled', 'refunded']
export const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded', 'partially_refunded']

export const TRANSITIONS = {
  pending_payment: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['packed', 'cancelled'],
  packed: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered', 'cancelled'],
  delivered: ['refunded'],
  cancelled: [],
  refunded: [],
}

export const STATUS_LABEL = {
  pending_payment: 'Pending payment',
  confirmed: 'Confirmed',
  processing: 'Processing',
  packed: 'Packed',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
}
export const PAYMENT_LABEL = { pending: 'Unpaid', paid: 'Paid', failed: 'Failed', refunded: 'Refunded', partially_refunded: 'Part refunded' }

export const ACTION_LABEL = {
  confirmed: 'Mark confirmed',
  processing: 'Start processing',
  packed: 'Mark packed',
  out_for_delivery: 'Send out for delivery',
  delivered: 'Mark delivered',
  cancelled: 'Cancel order',
  refunded: 'Mark refunded',
}

/** Statuses that need an explicit confirmation dialog. */
export const DESTRUCTIVE = new Set(['cancelled', 'refunded'])

/** WhatsApp message queued when an order enters this status (NOTIFY_ON_STATUS on the server). */
export const NOTIFIES = { confirmed: 'order confirmation', out_for_delivery: 'out-for-delivery update', delivered: 'delivery confirmation', cancelled: 'cancellation notice' }

/**
 * The buttons to show: what the server says is allowed, restricted to statuses we know the rules for.
 * If the server list ever disagrees with our map we trust the server for availability but never invent a button.
 */
export function nextActions(status, serverAllowed) {
  const list = Array.isArray(serverAllowed) ? serverAllowed : TRANSITIONS[status] || []
  const known = list.filter((s) => ORDER_STATUSES.includes(s))
  // Forward moves first, cancel/refund last.
  return [...known.filter((s) => !DESTRUCTIVE.has(s)), ...known.filter((s) => DESTRUCTIVE.has(s))]
}

export const isTerminal = (status) => (TRANSITIONS[status] || []).length === 0

/** Human text for the confirm dialog of cancel / refund (what happens to stock, coupon and payment). */
export function consequenceText(fromStatus, to) {
  if (to === 'cancelled') {
    const stock = fromStatus === 'pending_payment'
      ? 'The units reserved for this order are released back to available stock.'
      : 'The units sold on this order are returned to on-hand stock.'
    return `${stock} Any coupon use on this order is released. The customer gets a WhatsApp cancellation notice. This cannot be undone.`
  }
  if (to === 'refunded') {
    return 'The payment is marked as refunded. Stock is not returned automatically; if the goods come back, add them under Inventory with the reason "return". This cannot be undone, and the money itself must be refunded in your payment provider.'
  }
  return ''
}

export function isStepDone(status, step) {
  const flow = ['pending_payment', 'confirmed', 'processing', 'packed', 'out_for_delivery', 'delivered']
  const a = flow.indexOf(status)
  return a >= 0 && flow.indexOf(step) <= a
}
export const FLOW = ['pending_payment', 'confirmed', 'processing', 'packed', 'out_for_delivery', 'delivered']
