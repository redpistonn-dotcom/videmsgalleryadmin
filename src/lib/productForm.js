// Product form <-> API mapping (pure, unit tested).
import { parseIntStrict, parseMoney } from './format.js'

export const BLANK_PRODUCT = {
  name: '', sku: '', slug: '', categoryId: '', status: 'draft', kind: '', tone: '', tag: '', material: '', description: '',
  price: '', mrp: '', hsnCode: '', gstRate: '', metaTitle: '', metaDescription: '', stock: '0', lowStockThreshold: '3', specs: [],
}

let specSeq = 0
const specId = () => `s${++specSeq}`

export function specsToRows(specs) {
  return Object.entries(specs || {}).map(([key, value]) => ({ id: specId(), key, value: String(value), type: typeof value }))
}

/** Keep the original JSON type when the text still means the same kind of value (numbers stay numbers). */
export function coerceSpec(text, type) {
  const t = String(text).trim()
  if (type === 'number' && /^-?\d+(\.\d+)?$/.test(t)) return Number(t)
  if (type === 'boolean' && /^(true|false)$/i.test(t)) return t.toLowerCase() === 'true'
  return String(text).trim()
}

export function rowsToSpecs(rows) {
  const out = {}
  for (const r of rows) {
    const k = r.key.trim()
    if (!k) continue
    out[k] = coerceSpec(r.value, r.type)
  }
  return out
}

export function duplicateSpecKeys(rows) {
  const seen = new Set()
  const dup = new Set()
  for (const r of rows) {
    const k = r.key.trim().toLowerCase()
    if (!k) continue
    if (seen.has(k)) dup.add(k)
    seen.add(k)
  }
  return dup
}

const num = (v) => (v === null || v === undefined ? '' : String(v))

export function toForm(p) {
  return {
    name: p.name || '', sku: p.sku || '', slug: p.slug || '', categoryId: p.categoryId || '', status: p.status || 'draft', kind: p.kind || '', tone: p.tone || '', tag: p.tag || '',
    material: p.material || '', description: p.description || '', price: num(p.price), mrp: num(p.mrp), hsnCode: p.hsnCode || '', gstRate: num(p.gstRate), metaTitle: p.metaTitle || '', metaDescription: p.metaDescription || '',
    stock: '0', lowStockThreshold: num(p.stock?.lowStockThreshold ?? 3), specs: specsToRows(p.specs),
  }
}

/** Request body for POST (create) or PUT (edit). Empty optional text becomes null (clears it on the server). */
export function toBody(f, { isNew }) {
  const body = {
    sku: f.sku.trim(), name: f.name.trim(), categoryId: f.categoryId, price: parseMoney(f.price), mrp: parseMoney(f.mrp), status: f.status,
    description: f.description.trim() || null, material: f.material.trim() || null, kind: f.kind.trim() || null, tone: f.tone.trim() || null, tag: f.tag.trim() || null,
    specs: rowsToSpecs(f.specs), metaTitle: f.metaTitle.trim() || null, metaDescription: f.metaDescription.trim() || null,
    // Blank = use the shop defaults from Settings > Invoice & GST.
    hsnCode: String(f.hsnCode ?? '').trim() || null, gstRate: f.gstRate === '' || f.gstRate === undefined ? null : Number(f.gstRate),
  }
  if (f.slug.trim()) body.slug = f.slug.trim()
  if (isNew) {
    body.stock = parseIntStrict(f.stock || '0') ?? 0
    body.lowStockThreshold = parseIntStrict(f.lowStockThreshold || '3') ?? 3
  }
  return body
}

/** Which tab each form field lives on (to flag tabs that contain errors). */
export const FIELD_TAB = {
  name: 'basics', sku: 'basics', slug: 'basics', categoryId: 'basics', status: 'basics', kind: 'basics', tone: 'basics', tag: 'basics', material: 'basics', description: 'basics',
  price: 'pricing', mrp: 'pricing', hsnCode: 'pricing', gstRate: 'pricing', specs: 'specs', stock: 'stock', lowStockThreshold: 'stock', metaTitle: 'seo', metaDescription: 'seo',
}
export const tabsWithErrors = (errors) => new Set(Object.keys(errors).map((k) => FIELD_TAB[k.split('.')[0]]).filter(Boolean))

/** Parse a signed rupee amount for finish price differences ("-2,500", "1200.50"). */
export function parseSignedMoney(input) {
  const s = String(input ?? '').replace(/[₹,\s]/g, '')
  if (s === '' || s === '-') return null
  return /^-?\d+(\.\d{1,2})?$/.test(s) ? Number(s) : null
}

/** Build ordered PATCH operations so images end up at sortOrder 0..n-1 in the given order. */
export function reorderOps(images, from, to) {
  const next = images.slice()
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next.map((img, i) => ({ id: img.id, sortOrder: i })).filter((op) => images.find((x) => x.id === op.id)?.sortOrder !== op.sortOrder)
}
