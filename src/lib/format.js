// Money, dates and small formatters. Money is always rupees (numbers) in the API; shown with Indian digit grouping.
const TZ = 'Asia/Kolkata'

/** Indian grouping: 123456 -> 1,23,456 (no Intl dependency so it is identical in every browser and in tests). */
export function groupIndian(intString) {
  const neg = intString.startsWith('-')
  const d = neg ? intString.slice(1) : intString
  if (d.length <= 3) return intString
  const last3 = d.slice(-3)
  const rest = d.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')
  return `${neg ? '-' : ''}${rest},${last3}`
}

/** formatINR(123456) -> "₹1,23,456"; fractions are shown only when present (₹1,299.50). */
export function formatINR(value, { fractions = 'auto' } = {}) {
  if (value === null || value === undefined || value === '' || Number.isNaN(Number(value))) return '—'
  const n = Math.round(Number(value) * 100) / 100
  const neg = n < 0
  const abs = Math.abs(n)
  const hasFraction = Math.round(abs * 100) % 100 !== 0
  const showFraction = fractions === 'always' || (fractions === 'auto' && hasFraction)
  const [i, f = ''] = abs.toFixed(2).split('.')
  return `${neg ? '-' : ''}₹${groupIndian(i)}${showFraction ? `.${f}` : ''}`
}

/** Compact rupees for chart axes: 1500 -> ₹1.5K, 250000 -> ₹2.5L, 30000000 -> ₹3Cr */
export function formatINRCompact(value) {
  const n = Number(value) || 0
  const a = Math.abs(n)
  const trim = (x) => String(Math.round(x * 10) / 10).replace(/\.0$/, '')
  const sign = n < 0 ? '-' : ''
  if (a >= 1e7) return `${sign}₹${trim(a / 1e7)}Cr`
  if (a >= 1e5) return `${sign}₹${trim(a / 1e5)}L`
  if (a >= 1e3) return `${sign}₹${trim(a / 1e3)}K`
  return `${sign}₹${Math.round(a)}`
}

export const formatNumber = (n) => (n === null || n === undefined ? '—' : groupIndian(String(Math.round(Number(n)))))

/** Parse user-typed rupees ("1,23,456.50", "₹ 999") -> number, or null if it is not a valid amount with <= 2 decimals. */
export function parseMoney(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null
  const s = String(input ?? '').replace(/[₹,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  return Number(s)
}

/** Whole non-negative integer from a text field, or null. */
export function parseIntStrict(input) {
  const s = String(input ?? '').trim()
  return /^-?\d{1,9}$/.test(s) ? Number(s) : null
}

const dtf = (opts) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...opts })
const FMT = {
  date: dtf({ day: 'numeric', month: 'short', year: 'numeric' }),
  dateTime: dtf({ day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }),
  time: dtf({ hour: 'numeric', minute: '2-digit', hour12: true }),
  short: dtf({ day: 'numeric', month: 'short' }),
  parts: new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
}
const asDate = (v) => (v instanceof Date ? v : new Date(v))
const valid = (d) => d instanceof Date && !Number.isNaN(d.getTime())

export function formatDateTime(v) {
  if (!v) return '—'
  const d = asDate(v)
  return valid(d) ? `${FMT.dateTime.format(d).replace(/\bam\b/i, 'am').replace(/\bpm\b/i, 'pm')} IST` : '—'
}
export function formatDate(v) {
  if (!v) return '—'
  // Plain YYYY-MM-DD (delivery date) must not shift with the viewer's timezone: format it as a calendar date.
  const s = String(v)
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-').map(Number)
    return new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, d)))
  }
  const d = asDate(v)
  return valid(d) ? FMT.date.format(d) : '—'
}
export function formatShortDate(ymd) {
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number)
  if (!y) return String(ymd)
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(Date.UTC(y, m - 1, d)))
}

/** Today (or any instant) as YYYY-MM-DD in IST. */
export function istDate(d = new Date()) {
  const p = Object.fromEntries(FMT.parts.formatToParts(d).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}
export function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** ISO instant -> value for <input type="datetime-local"> in IST ("2026-11-29T10:30"). */
export function isoToIstLocal(iso) {
  if (!iso) return ''
  const d = asDate(iso)
  if (!valid(d)) return ''
  const p = Object.fromEntries(FMT.parts.formatToParts(d).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}
/** datetime-local value (interpreted as IST) -> ISO string with +05:30 offset (what the API wants), or null. */
export function istLocalToIso(local) {
  if (!local) return null
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null
  return `${local}:00+05:30`
}

export function relativeTime(v, now = Date.now()) {
  const d = asDate(v)
  if (!valid(d)) return ''
  const s = Math.round((now - d.getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 14) return `${Math.floor(s / 86400)} d ago`
  return formatDate(d)
}

export const pluralize = (n, one, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`
export const titleCase = (s) => String(s || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
export const maskPhone = (p) => String(p || '')
export const percent = (n, digits = 1) => (n === null || n === undefined ? '—' : `${Number(n).toFixed(digits).replace(/\.0+$/, '')}%`)
