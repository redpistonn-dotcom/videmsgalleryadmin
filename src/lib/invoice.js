// Invoice helpers (pure, unit tested). The API computes every amount; the admin only lays them out.

/**
 * Whether an order can have a tax invoice yet. The number is assigned when the order first reaches "confirmed", so an
 * order that was confirmed earlier (even if later cancelled or refunded) keeps its invoice.
 */
export function invoiceAvailability(order) {
  if (!order) return { available: false, reason: '' }
  if (order.invoiceNo || order.invoice?.number) return { available: true, reason: '' }
  if (order.confirmedAt) return { available: true, reason: '' }
  if (order.status === 'pending_payment') return { available: false, reason: 'The invoice is created when the order is confirmed.' }
  if (order.status === 'cancelled') return { available: false, reason: 'This order was cancelled before it was confirmed, so no invoice was issued.' }
  if (['confirmed', 'processing', 'packed', 'out_for_delivery', 'delivered', 'refunded'].includes(order.status)) return { available: true, reason: '' }
  return { available: false, reason: 'The invoice is created when the order is confirmed.' }
}

/** Message for the invoice page when the API refuses (409 INVOICE_NOT_AVAILABLE and friends). */
export function invoiceErrorText(err) {
  if (!err) return ''
  if (err.status === 409 || err.code === 'INVOICE_NOT_AVAILABLE') return 'There is no invoice for this order yet. It is created when the order is confirmed.'
  if (err.status === 404) return /invoice/i.test(err.message || '') ? err.message : 'This order or its invoice could not be found.'
  return err.message
}

export const isIntraState = (inv) => inv?.taxType !== 'inter'

/** "18%" / "2.5%" (half rates for CGST/SGST split). */
export function formatRate(r) {
  const n = Number(r)
  if (!Number.isFinite(n)) return ''
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`
}

/** Address text (multi-line string or array) -> lines without blanks. */
export const addressLines = (a) => (Array.isArray(a) ? a : String(a || '').split('\n')).map((l) => String(l).trim()).filter(Boolean)
