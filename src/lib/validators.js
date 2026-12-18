// Client-side validation. Mirrors the API's zod rules so people get instant, field-level messages;
// the server stays the authority and its `details` are shown on the same fields.
import { parseIntStrict, parseMoney } from './format.js'

const SKU_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const HEX_RE = /^#[0-9a-fA-F]{6}$/

export const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120)

export function validateProduct(f, { isNew }) {
  const e = {}
  if (!f.name.trim() || f.name.trim().length < 2) e.name = 'Enter a name (at least 2 characters)'
  else if (f.name.length > 200) e.name = 'Name is too long (max 200)'
  if (!SKU_RE.test(f.sku.trim())) e.sku = 'SKU: 2-40 letters, digits, . _ -'
  if (f.slug.trim() && !SLUG_RE.test(f.slug.trim())) e.slug = 'Lowercase letters, digits and hyphens only'
  if (!f.categoryId) e.categoryId = 'Choose a category'
  const price = parseMoney(f.price)
  const mrp = parseMoney(f.mrp)
  if (price === null || price <= 0) e.price = 'Enter a price in rupees (max 2 decimals)'
  if (mrp === null || mrp <= 0) e.mrp = 'Enter the MRP in rupees (max 2 decimals)'
  if (price !== null && mrp !== null && mrp < price && !e.price && !e.mrp) e.mrp = 'MRP must be at least the selling price'
  if (f.tone && !HEX_RE.test(f.tone)) e.tone = 'Colour must look like #7B1E2E'
  if (f.tag.length > 30) e.tag = 'At most 30 characters'
  if (f.material.length > 200) e.material = 'At most 200 characters'
  if (f.description.length > 5000) e.description = 'At most 5000 characters'
  if (f.metaTitle.length > 200) e.metaTitle = 'At most 200 characters'
  if (f.metaDescription.length > 400) e.metaDescription = 'At most 400 characters'
  const hsn = String(f.hsnCode ?? '').trim()
  if (hsn && !/^\d{4,8}$/.test(hsn)) e.hsnCode = '4 to 8 digits, e.g. 9403 (or leave blank for the shop default)'
  if (f.gstRate !== undefined && f.gstRate !== '' && ![0, 5, 12, 18, 28].includes(Number(f.gstRate))) e.gstRate = 'Choose 0, 5, 12, 18 or 28 %'
  if (isNew) {
    const st = parseIntStrict(f.stock || '0')
    if (st === null || st < 0) e.stock = 'Whole number, 0 or more'
    const lt = parseIntStrict(f.lowStockThreshold || '3')
    if (lt === null || lt < 0) e.lowStockThreshold = 'Whole number, 0 or more'
  }
  return e
}

export function validateCategory(f) {
  const e = {}
  if (f.name.trim().length < 2) e.name = 'Enter a name (at least 2 characters)'
  if (f.slug.trim() && !SLUG_RE.test(f.slug.trim())) e.slug = 'Lowercase letters, digits and hyphens only'
  if (f.tone && !HEX_RE.test(f.tone)) e.tone = 'Colour must look like #7B1E2E'
  if (f.imageUrl && !/^https?:\/\/\S+$/i.test(f.imageUrl)) e.imageUrl = 'Must start with http:// or https://'
  const so = parseIntStrict(f.sortOrder || '0')
  if (so === null || so < 0) e.sortOrder = 'Whole number, 0 or more'
  return e
}

export function validateCoupon(f, { isNew }) {
  const e = {}
  if (isNew && !/^[A-Za-z0-9_-]{3,30}$/.test(f.code.trim())) e.code = '3-30 characters: letters, digits, _ or -'
  const v = parseMoney(f.value)
  if (v === null || v <= 0) e.value = f.discountType === 'percent' ? 'Enter a percent between 1 and 100' : 'Enter an amount in rupees'
  else if (f.discountType === 'percent' && (v < 1 || v > 100 || !Number.isInteger(v))) e.value = 'Whole percent between 1 and 100'
  if (f.minSubtotal !== '' && parseMoney(f.minSubtotal) === null) e.minSubtotal = 'Amount in rupees'
  if (f.maxDiscount !== '' && (parseMoney(f.maxDiscount) === null || parseMoney(f.maxDiscount) <= 0)) e.maxDiscount = 'Amount in rupees, above 0'
  for (const k of ['usageLimitTotal', 'usageLimitPerCustomer']) {
    if (f[k] !== '') { const n = parseIntStrict(f[k]); if (n === null || n < 1) e[k] = 'Whole number, 1 or more' }
  }
  if (f.startsAt && f.endsAt && f.endsAt <= f.startsAt) e.endsAt = 'End must be after the start'
  if (f.description.length > 300) e.description = 'At most 300 characters'
  return e
}

export function validateZone(f) {
  const e = {}
  if (f.name.trim().length < 2) e.name = 'Enter a name (at least 2 characters)'
  const ch = parseMoney(f.charge || '0')
  if (ch === null) e.charge = 'Amount in rupees'
  if (f.freeAbove !== '' && parseMoney(f.freeAbove) === null) e.freeAbove = 'Amount in rupees'
  if (f.radiusKm !== '') { const n = parseIntStrict(f.radiusKm); if (n === null || n < 1 || n > 5000) e.radiusKm = 'Whole km, 1-5000' }
  const mn = f.estDaysMin === '' ? null : parseIntStrict(f.estDaysMin)
  const mx = f.estDaysMax === '' ? null : parseIntStrict(f.estDaysMax)
  if (f.estDaysMin !== '' && (mn === null || mn < 0 || mn > 120)) e.estDaysMin = 'Whole days, 0-120'
  if (f.estDaysMax !== '' && (mx === null || mx < 0 || mx > 120)) e.estDaysMax = 'Whole days, 0-120'
  if (mn !== null && mx !== null && mx < mn && !e.estDaysMax) e.estDaysMax = 'Must be at least the minimum'
  return e
}

/** slots: [{ label, defaultProductId, qty, options: [productId] }] */
export function validateCombo(f) {
  const e = {}
  if (f.name.trim().length < 2) e.name = 'Enter a name (at least 2 characters)'
  if (f.slug.trim() && !SLUG_RE.test(f.slug.trim())) e.slug = 'Lowercase letters, digits and hyphens only'
  const base = parseMoney(f.basePrice)
  const mrp = parseMoney(f.mrp)
  if (base === null || base <= 0) e.basePrice = 'Enter the combo price in rupees'
  if (mrp === null || mrp <= 0) e.mrp = 'Enter the MRP in rupees'
  if (base !== null && mrp !== null && mrp < base && !e.basePrice && !e.mrp) e.mrp = 'MRP must be at least the combo price'
  if (f.imageUrl && !/^https?:\/\/\S+$/i.test(f.imageUrl)) e.imageUrl = 'Must start with http:// or https://'
  if (!f.slots.length) e.slots = 'Add at least one slot'
  f.slots.forEach((s, i) => {
    if (!s.label.trim()) e[`slots.${i}.label`] = 'Name this slot (e.g. Sofa)'
    if (!s.defaultProductId) e[`slots.${i}.defaultProductId`] = 'Pick the default product'
    const q = parseIntStrict(s.qty)
    if (q === null || q < 1 || q > 50) e[`slots.${i}.qty`] = '1-50'
    if (s.defaultProductId && !s.options.includes(s.defaultProductId)) e[`slots.${i}.options`] = 'The default product must be one of the options'
    else if (!s.options.length) e[`slots.${i}.options`] = 'Add at least one option'
  })
  return e
}

export function validatePasswordChange({ currentPassword, newPassword, confirm }) {
  const e = {}
  if (!currentPassword) e.currentPassword = 'Enter your current password'
  if (newPassword.length < 12) e.newPassword = 'Use at least 12 characters'
  else if (newPassword === currentPassword) e.newPassword = 'Must differ from the current password'
  if (confirm !== newPassword) e.confirm = 'Passwords do not match'
  return e
}

export const hasErrors = (e) => Object.keys(e).length > 0
