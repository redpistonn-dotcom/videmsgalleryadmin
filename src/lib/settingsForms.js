// Settings forms (store profile, home content, invoice & GST): form <-> API value mapping and client-side validation.
// Pure and unit tested. The API validates the same rules and stays the authority; its field errors map back onto the
// same dotted paths used here (see serverFieldErrors).
import { couponState } from './coupons.js'
import { PINCODE_RE } from './csv.js'

/** States and union territories with GST state codes, spelled as the server stores them (it accepts "&" or "and"). */
export const STATES = [
  ['Andaman and Nicobar Islands', '35'], ['Andhra Pradesh', '37'], ['Arunachal Pradesh', '12'], ['Assam', '18'], ['Bihar', '10'], ['Chandigarh', '04'],
  ['Chhattisgarh', '22'], ['Dadra and Nagar Haveli and Daman and Diu', '26'], ['Delhi', '07'], ['Goa', '30'], ['Gujarat', '24'], ['Haryana', '06'],
  ['Himachal Pradesh', '02'], ['Jammu and Kashmir', '01'], ['Jharkhand', '20'], ['Karnataka', '29'], ['Kerala', '32'], ['Ladakh', '38'], ['Lakshadweep', '31'],
  ['Madhya Pradesh', '23'], ['Maharashtra', '27'], ['Manipur', '14'], ['Meghalaya', '17'], ['Mizoram', '15'], ['Nagaland', '13'], ['Odisha', '21'],
  ['Puducherry', '34'], ['Punjab', '03'], ['Rajasthan', '08'], ['Sikkim', '11'], ['Tamil Nadu', '33'], ['Telangana', '36'], ['Tripura', '16'],
  ['Uttar Pradesh', '09'], ['Uttarakhand', '05'], ['West Bengal', '19'],
].map(([name, code]) => ({ name, code }))
const stateKey = (v) => String(v || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
/** Saved spelling -> the option name ("Jammu & Kashmir" -> "Jammu and Kashmir"); unknown text is returned unchanged. */
export const canonicalState = (v) => STATES.find((s) => stateKey(s.name) === stateKey(v))?.name || String(v || '')
export const stateCodeOf = (name) => STATES.find((s) => s.name === canonicalState(name))?.code || ''

export const GST_RATES = [0, 5, 12, 18, 28]
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
export const HSN_RE = /^[0-9]{4,8}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const CHIP_CODE_RE = /^[A-Z0-9]{1,20}$/

const str = (v) => (v === null || v === undefined ? '' : String(v))
const has = (v) => str(v).trim() !== ''

/** Indian phone digits: strips spaces, dashes, brackets, a +91 / 91 / 0 prefix. Returns the 10 digits or null. */
export function normalizePhone(input) {
  let d = str(input).replace(/[\s\-()./]/g, '')
  if (!d) return null
  if (d.startsWith('+')) d = d.slice(1)
  if (!/^\d+$/.test(d)) return null
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return /^\d{10}$/.test(d) && !d.startsWith('0') ? d : null
}

/** https only (no http, no javascript:, no spaces). */
export function isHttpsUrl(v) {
  const s = str(v).trim()
  if (!/^https:\/\/[^\s]+$/i.test(s)) return false
  try { const u = new URL(s); return u.protocol === 'https:' && !!u.hostname && u.hostname.includes('.') } catch { return false }
}
/** A link inside the shop ("/shop?cat=sofas") or an https URL. Protocol-relative "//x" is refused. */
export const isSiteHref = (v) => /^\/(?!\/)[^\s]*$/.test(str(v).trim()) || isHttpsUrl(v)

/* ───────── Store profile (`settings.store`) ───────── */
export const SOCIALS = [
  { key: 'instagram', label: 'Instagram', example: 'https://instagram.com/videmsgallery' },
  { key: 'facebook', label: 'Facebook', example: 'https://facebook.com/videmsgallery' },
  { key: 'youtube', label: 'YouTube', example: 'https://youtube.com/@videmsgallery' },
  { key: 'pinterest', label: 'Pinterest', example: 'https://pinterest.com/videmsgallery' },
]

export function storeToForm(s) {
  const v = s && typeof s === 'object' ? s : {}
  const a = v.address && typeof v.address === 'object' ? v.address : {}
  const so = v.social && typeof v.social === 'object' ? v.social : {}
  return {
    name: str(v.name), tagline: str(v.tagline), phone: str(v.phone), whatsapp: str(v.whatsapp), email: str(v.email),
    address: { line1: str(a.line1), line2: str(a.line2), city: str(a.city), state: a.state ? canonicalState(a.state) : '', pincode: str(a.pincode) },
    mapUrl: str(v.mapUrl), hours: str(v.hours),
    social: Object.fromEntries(SOCIALS.map(({ key }) => [key, str(so[key])])),
  }
}

export function validateStore(f) {
  const e = {}
  const name = f.name.trim()
  if (name.length < 2) e.name = 'Enter the shop name (at least 2 characters)'
  else if (name.length > 100) e.name = 'At most 100 characters'
  if (f.tagline.length > 160) e.tagline = 'At most 160 characters'
  for (const k of ['phone', 'whatsapp']) if (has(f[k]) && !normalizePhone(f[k])) e[k] = 'Enter a 10-digit number, e.g. 98765 43210 or 040 2345 6789'
  if (has(f.email) && (!EMAIL_RE.test(f.email.trim()) || f.email.length > 254)) e.email = 'Enter an email address like hello@example.com'
  const a = f.address
  for (const k of ['line1', 'line2', 'city']) if (a[k].length > 120) e[`address.${k}`] = 'At most 120 characters'
  if (has(a.pincode) && !PINCODE_RE.test(a.pincode.trim())) e['address.pincode'] = 'Enter a 6-digit pincode'
  if (has(f.mapUrl) && !isHttpsUrl(f.mapUrl)) e.mapUrl = 'Paste the full link starting with https://'
  if (f.hours.length > 300) e.hours = 'At most 300 characters'
  else if (f.hours.split('\n').length > 8) e.hours = 'At most 8 lines'
  for (const { key } of SOCIALS) if (has(f.social[key]) && !isHttpsUrl(f.social[key])) e[`social.${key}`] = 'Paste the full link starting with https://'
  return e
}

/** The value saved under `store`. Empty optional fields are left out (they are hidden in the shop, never faked).
 *  The server schema is strict: only the known keys plus the seeded `currency: 'INR'` are sent. */
export function storeToBody(f, prev) {
  const out = { ...(prev?.currency === 'INR' ? { currency: 'INR' } : {}), name: f.name.trim() }
  const t = (v) => str(v).trim()
  if (t(f.tagline)) out.tagline = t(f.tagline)
  if (has(f.phone)) out.phone = normalizePhone(f.phone) || t(f.phone)
  if (has(f.whatsapp)) out.whatsapp = normalizePhone(f.whatsapp) || t(f.whatsapp)
  if (t(f.email)) out.email = t(f.email).toLowerCase()
  const address = {}
  for (const k of ['line1', 'line2', 'city', 'state', 'pincode']) if (t(f.address[k])) address[k] = t(f.address[k])
  if (Object.keys(address).length) out.address = address
  if (t(f.mapUrl)) out.mapUrl = t(f.mapUrl)
  const hours = f.hours.split('\n').map((l) => l.trim()).filter(Boolean).join('\n')
  if (hours) out.hours = hours
  const social = {}
  for (const { key } of SOCIALS) if (t(f.social[key])) social[key] = t(f.social[key])
  if (Object.keys(social).length) out.social = social
  return out
}

/* ───────── Home content (`settings.home`) ───────── */
export const HOME_LIMITS = { announcement: 120, chips: 6, code: 20, title: 40, note: 80, trust: 4, trustText: 40 }

let rowSeq = 0
const rowId = () => `r${++rowSeq}`

export function homeToForm(h) {
  const v = h && typeof h === 'object' ? h : {}
  const a = v.announcement && typeof v.announcement === 'object' ? v.announcement : {}
  return {
    announcement: { text: str(a.text), href: str(a.href), active: a.active === true },
    offerChips: (Array.isArray(v.offerChips) ? v.offerChips : []).slice(0, HOME_LIMITS.chips).map((c) => ({ id: rowId(), code: str(c?.code), title: str(c?.title ?? c?.text), note: str(c?.note) })),
    trust: (Array.isArray(v.trust) ? v.trust : []).slice(0, HOME_LIMITS.trust).map((t) => ({ id: rowId(), text: str(t) })),
  }
}
export const blankChip = () => ({ id: rowId(), code: '', title: '', note: '' })
export const blankTrust = () => ({ id: rowId(), text: '' })

export function validateHome(f) {
  const e = {}
  const a = f.announcement
  const text = a.text.trim()
  if (a.active && !text) e['announcement.text'] = 'Write the message, or switch the bar off'
  else if (text.length > HOME_LIMITS.announcement) e['announcement.text'] = `At most ${HOME_LIMITS.announcement} characters`
  if (has(a.href) && !isSiteHref(a.href)) e['announcement.href'] = 'Use a shop path like /shop or a full https:// link'
  if (f.offerChips.length > HOME_LIMITS.chips) e.offerChips = `At most ${HOME_LIMITS.chips} offers`
  const seen = new Set()
  f.offerChips.forEach((c, i) => {
    const code = c.code.trim().toUpperCase()
    if (!code) e[`offerChips.${i}.code`] = 'Enter the coupon code'
    else if (!CHIP_CODE_RE.test(code)) e[`offerChips.${i}.code`] = `Capital letters and digits only, up to ${HOME_LIMITS.code}`
    else if (seen.has(code)) e[`offerChips.${i}.code`] = 'This code is already listed'
    seen.add(code)
    if (!c.title.trim()) e[`offerChips.${i}.title`] = 'Enter a short headline, e.g. 10% off'
    else if (c.title.trim().length > HOME_LIMITS.title) e[`offerChips.${i}.title`] = `At most ${HOME_LIMITS.title} characters`
    if (c.note.trim().length > HOME_LIMITS.note) e[`offerChips.${i}.note`] = `At most ${HOME_LIMITS.note} characters`
  })
  if (f.trust.length > HOME_LIMITS.trust) e.trust = `At most ${HOME_LIMITS.trust} lines`
  f.trust.forEach((t, i) => {
    if (!t.text.trim()) e[`trust.${i}`] = 'Write the line or remove it'
    else if (t.text.trim().length > HOME_LIMITS.trustText) e[`trust.${i}`] = `At most ${HOME_LIMITS.trustText} characters`
  })
  return e
}

export function homeToBody(f) {
  const announcement = { text: f.announcement.text.trim(), active: !!f.announcement.active && !!f.announcement.text.trim() }
  if (f.announcement.href.trim()) announcement.href = f.announcement.href.trim()
  return {
    announcement,
    offerChips: f.offerChips.map((c) => { const o = { code: c.code.trim().toUpperCase(), title: c.title.trim() }; if (c.note.trim()) o.note = c.note.trim(); return o }),
    trust: f.trust.map((t) => t.text.trim()).filter(Boolean),
  }
}

/**
 * Is the code on an offer chip a coupon customers can use right now? Checked against GET /admin/coupons.
 * -> { tone: 'ok'|'warn'|'err'|'neutral', label, ok }
 */
const STATE_TEXT = { scheduled: 'Coupon has not started yet', expired: 'Coupon has expired', inactive: 'Coupon is switched off', used_up: 'Coupon is used up' }
export function chipCouponStatus(code, coupons, now = new Date()) {
  const c = str(code).trim().toUpperCase()
  if (!c) return { tone: 'neutral', label: 'Enter a code', ok: false }
  if (!Array.isArray(coupons)) return { tone: 'neutral', label: 'Checking coupons…', ok: false }
  const found = coupons.find((x) => str(x.code).toUpperCase() === c)
  if (!found) return { tone: 'err', label: 'No coupon with this code', ok: false }
  const st = couponState(found, now)
  return st === 'live' ? { tone: 'ok', label: 'Active coupon', ok: true } : { tone: 'warn', label: STATE_TEXT[st] || 'Coupon is not active', ok: false }
}

/* ───────── Invoice & GST (`settings.invoice`) ───────── */
export function invoiceToForm(v) {
  const s = v && typeof v === 'object' ? v : {}
  return {
    legalName: str(s.legalName), gstin: str(s.gstin), address: str(s.address), stateName: s.stateName ? canonicalState(s.stateName) : '', stateCode: str(s.stateCode || ''),
    defaultGstRate: s.defaultGstRate === undefined || s.defaultGstRate === null ? '18' : String(s.defaultGstRate),
    defaultHsn: str(s.defaultHsn ?? '9403'), invoicePrefix: str(s.invoicePrefix ?? 'VG'), footerNote: str(s.footerNote),
  }
}

export function validateInvoice(f) {
  const e = {}
  if (f.legalName.length > 200) e.legalName = 'At most 200 characters'
  const g = f.gstin.trim().toUpperCase()
  if (g && !GSTIN_RE.test(g)) e.gstin = '15 characters, e.g. 36ABCDE1234F1Z5 (or leave blank if not registered)'
  else if (g && f.stateCode && g.slice(0, 2) !== f.stateCode) e.gstin = `A GSTIN registered in ${f.stateName || 'this state'} starts with ${f.stateCode}`
  if (f.address.length > 500) e.address = 'At most 500 characters'
  if (!f.stateName) e.stateName = 'Choose the state the shop is registered in'
  if (!GST_RATES.includes(Number(f.defaultGstRate)) || f.defaultGstRate === '') e.defaultGstRate = 'Choose a GST rate'
  if (!HSN_RE.test(f.defaultHsn.trim())) e.defaultHsn = '4 to 8 digits, e.g. 9403'
  // GST rule 46(b): an invoice number has at most 16 characters, so the prefix is 1-2 characters (VG/2026-27/00001)
  if (!/^[A-Z0-9]{1,2}$/.test(f.invoicePrefix.trim().toUpperCase())) e.invoicePrefix = '1 or 2 capital letters or digits, e.g. VG'
  if (f.footerNote.length > 500) e.footerNote = 'At most 500 characters'
  return e
}

export function invoiceToBody(f) {
  return {
    legalName: f.legalName.trim(), gstin: f.gstin.trim().toUpperCase(), address: f.address.split('\n').map((l) => l.trim()).filter(Boolean).join('\n'),
    stateName: f.stateName, stateCode: f.stateCode || stateCodeOf(f.stateName), defaultGstRate: Number(f.defaultGstRate),
    defaultHsn: f.defaultHsn.trim(), invoicePrefix: f.invoicePrefix.trim().toUpperCase(), footerNote: f.footerNote.trim(),
  }
}

/** Invoice number preview for the current Indian financial year (April-March): VG/2026-27/00001. */
export function invoiceNumberPreview(prefix, date = new Date()) {
  const y = date.getUTCFullYear()
  const start = date.getUTCMonth() >= 3 ? y : y - 1
  return `${(prefix || 'VG').trim().toUpperCase() || 'VG'}/${start}-${String(start + 1).slice(2)}/00001`
}

/* ───────── Server errors -> form fields ───────── */
/** API details paths look like "settings.store.address.pincode" (or "store.address.pincode"): strip down to the form path. */
export function serverFieldErrors(err, key) {
  const out = {}
  const list = Array.isArray(err?.details) ? err.details : []
  for (const d of list) {
    if (!d || typeof d.message !== 'string') continue
    let p = String(d.path ?? '').replace(/^body\./, '').replace(/^settings\./, '')
    if (p === key) p = 'form'
    else if (p.startsWith(`${key}.`)) p = p.slice(key.length + 1)
    if (p && !(p in out)) out[p] = d.message
  }
  return out
}
