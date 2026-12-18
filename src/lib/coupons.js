import { formatDateTime, formatINR } from './format.js'

/** One readable sentence describing what a coupon does (mirrors the server rules). */
export function couponSummary(c) {
  if (!c) return ''
  const off = c.discountType === 'percent' ? `${Number(c.value) || 0}% off` : `${formatINR(c.value)} off`
  const parts = [off]
  if (c.discountType === 'percent' && c.maxDiscount) parts.push(`up to ${formatINR(c.maxDiscount)}`)
  if (c.minSubtotal > 0) parts.push(`on orders of ${formatINR(c.minSubtotal)} or more`)
  const r = c.rules || {}
  const scope = []
  if (r.categories?.length) scope.push(`categories: ${r.categories.join(', ')}`)
  if (r.products?.length) scope.push(`products: ${r.products.join(', ')}`)
  if (r.combos?.length) scope.push(`combos: ${r.combos.join(', ')}`)
  if (scope.length) parts.push(`only for ${scope.join('; ')}`)
  let s = parts.join(' ')
  const extra = []
  if (r.excludeSale) extra.push('not on already-discounted items')
  if (c.firstOrderOnly) extra.push('first order only')
  if (c.usageLimitPerCustomer) extra.push(`${c.usageLimitPerCustomer} use(s) per customer`)
  if (c.usageLimitTotal) extra.push(`${c.usageLimitTotal} uses in total`)
  if (c.startsAt && c.endsAt) extra.push(`valid ${formatDateTime(c.startsAt)} to ${formatDateTime(c.endsAt)}`)
  else if (c.startsAt) extra.push(`starts ${formatDateTime(c.startsAt)}`)
  else if (c.endsAt) extra.push(`ends ${formatDateTime(c.endsAt)}`)
  if (extra.length) s += `; ${extra.join('; ')}`
  return `${s}.`
}

/** 'live' | 'scheduled' | 'expired' | 'inactive' | 'used_up' */
export function couponState(c, now = new Date()) {
  if (!c.isActive) return 'inactive'
  if (c.endsAt && new Date(c.endsAt) < now) return 'expired'
  if (c.startsAt && new Date(c.startsAt) > now) return 'scheduled'
  if (c.usageLimitTotal && c.usedCount >= c.usageLimitTotal) return 'used_up'
  return 'live'
}
