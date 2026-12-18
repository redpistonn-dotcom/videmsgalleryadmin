// File checks and a small upload queue (pure, unit tested). The server re-checks everything (it sniffs the real type).

// Same list the server sniffs for (services/images.js): JPEG, PNG, WebP, GIF. Every upload is re-encoded to WebP there.
export const IMAGE_TYPES = { 'image/jpeg': 'JPEG', 'image/png': 'PNG', 'image/webp': 'WebP', 'image/gif': 'GIF' }
const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif'
export const MAX_IMAGE_MB = 15
export const MAX_IMAGES_PER_PRODUCT = 20
export const MAX_FILES_PER_BATCH = 10

export const MAX_ZIP_MB = 500
export const ZIP_ACCEPT = '.zip,application/zip,application/x-zip-compressed'

export function formatBytes(n) {
  const b = Number(n) || 0
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(b < 10240 ? 1 : 0)} KB`
  return `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB`
}

/** null when the image looks acceptable, otherwise a reason a person understands. */
export function checkImageFile(file, { maxMb = MAX_IMAGE_MB } = {}) {
  if (!file) return 'No file'
  const typeOk = file.type ? !!IMAGE_TYPES[file.type] : IMAGE_EXT.test(file.name || '')
  if (!typeOk) {
    if (/heic|heif/i.test(`${file.type} ${file.name}`)) return 'iPhone HEIC photos are not supported. Export the photo as JPEG first.'
    return 'Only JPEG, PNG, WebP or GIF images can be uploaded.'
  }
  if (!file.size) return 'This file is empty.'
  if (file.size > maxMb * 1024 * 1024) return `This file is ${formatBytes(file.size)}; the limit is ${maxMb} MB per image.`
  return null
}

export function checkZipFile(file, { maxMb = MAX_ZIP_MB } = {}) {
  if (!file) return 'No file'
  if (!/\.zip$/i.test(file.name || '')) return 'Choose a .zip file. On Windows: select the photos, right-click, Send to > Compressed (zipped) folder.'
  if (!file.size) return 'This file is empty.'
  if (file.size > maxMb * 1024 * 1024) return `This archive is ${formatBytes(file.size)}; the limit is ${maxMb} MB. Split it into smaller ZIP files.`
  return null
}

/**
 * Split picked files into the ones to upload and the ones refused (with reasons), respecting the per-product limit.
 * `existing` = images already on the product; `queued` = files already waiting in the queue (by name + size, to skip repeats).
 */
export function planImageUploads(files, { existing = 0, queued = [], maxMb = MAX_IMAGE_MB, limit = MAX_IMAGES_PER_PRODUCT } = {}) {
  const accept = []
  const reject = []
  const seen = new Set(queued.map((f) => `${f.name}|${f.size}`))
  let room = Math.max(0, limit - existing - queued.length)
  for (const file of Array.from(files || [])) {
    const why = checkImageFile(file, { maxMb })
    const key = `${file.name}|${file.size}`
    if (why) reject.push({ name: file.name, reason: why })
    else if (seen.has(key)) reject.push({ name: file.name, reason: 'Already in the upload list.' })
    else if (room <= 0) reject.push({ name: file.name, reason: `A product can have at most ${limit} images.` })
    else { accept.push(file); seen.add(key); room-- }
  }
  return { accept, reject }
}

/** Run `worker(item)` over items with at most `concurrency` running at once. Resolves when all have settled. */
export async function runPool(items, worker, concurrency = 2) {
  const list = Array.from(items)
  let next = 0
  const results = new Array(list.length)
  const lane = async () => {
    while (next < list.length) {
      const i = next++
      try { results[i] = { ok: true, value: await worker(list[i], i) } } catch (error) { results[i] = { ok: false, error } }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, lane))
  return results
}

/** Upload error text for one image. */
export function uploadErrorText(err) {
  if (!err) return ''
  if (err.code === 'IMAGE_TOO_LARGE') return err.message || 'The photo has too many pixels.'
  if (err.status === 413) return 'The file is larger than the server allows.'
  if (err.status === 415 || ['UNSUPPORTED_MEDIA_TYPE', 'INVALID_IMAGE', 'INVALID_FILE_TYPE'].includes(err.code)) return err.message || 'The server could not read this as an image.'
  return err.message || 'Upload failed.'
}

/** Smallest stored rendition at least `min` px wide (server keys variants by width), else the largest, else the main url. */
export function pickVariant(img, min = 480) {
  const entries = Object.entries(img?.variants || {}).map(([w, u]) => [Number(w), u]).filter(([w, u]) => w > 0 && u).sort((a, b) => a[0] - b[0])
  if (!entries.length) return img?.url || ''
  return (entries.find(([w]) => w >= min) || entries[entries.length - 1])[1]
}

/* ───────── ZIP image import report ───────── */
/** Normalise the dry-run / apply response into counts and per-product groups for the report tables. */
export function zipReport(r) {
  const matched = Array.isArray(r?.matched) ? r.matched : []
  const unmatched = (Array.isArray(r?.unmatched) ? r.unmatched : []).map((u) => (typeof u === 'string' ? { file: u } : u))
  const rejected = Array.isArray(r?.rejected) ? r.rejected : []
  const byProduct = new Map()
  for (const m of matched) {
    const k = m.productId || m.sku
    if (!byProduct.has(k)) byProduct.set(k, { productId: m.productId, sku: m.sku, productName: m.productName, files: [] })
    byProduct.get(k).files.push(m)
  }
  for (const g of byProduct.values()) g.files.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
  return { matched, unmatched, rejected, products: [...byProduct.values()], applied: Number(r?.applied) || 0, total: matched.length + unmatched.length + rejected.length }
}

/** Example names for a SKU, as the server matches them. */
export const zipNameExamples = (sku = 'VG-1001') => [`${sku}.jpg`, `${sku}-2.png`, `${sku}_3.webp`]
