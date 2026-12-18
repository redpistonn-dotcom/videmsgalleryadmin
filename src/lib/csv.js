// CSV helpers (error reports) and bulk pincode parsing.

/** Escape one CSV cell. Cells starting with = + - @ are prefixed with ' so spreadsheets never run them as formulas. */
export function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows, columns) {
  const head = columns.map((c) => csvCell(c.label ?? c.key)).join(',')
  const body = rows.map((r) => columns.map((c) => csvCell(typeof c.get === 'function' ? c.get(r) : r[c.key])).join(','))
  return `﻿${[head, ...body].join('\r\n')}\r\n`
}

export const ERROR_REPORT_COLUMNS = [
  { key: 'row', label: 'row' },
  { key: 'field', label: 'field' },
  { key: 'message', label: 'message' },
]

/** Filter import row errors by free text (row number, field or message) and by field name. */
export function filterErrors(errors, { text = '', field = '' } = {}) {
  const t = text.trim().toLowerCase()
  return errors.filter((e) => (!field || e.field === field) && (!t || String(e.row).includes(t) || String(e.field).toLowerCase().includes(t) || String(e.message).toLowerCase().includes(t)))
}

export function countBy(errors, key) {
  const m = new Map()
  for (const e of errors) m.set(e[key], (m.get(e[key]) || 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}

export const PINCODE_RE = /^[1-9][0-9]{5}$/

/**
 * Parse pasted pincodes (separated by commas, spaces, semicolons or new lines).
 * Returns { valid: string[] (unique, in order), invalid: [{ value, reason }], duplicates: string[] }.
 */
export function parsePincodes(text) {
  const tokens = String(text || '').split(/[\s,;|]+/).map((t) => t.trim()).filter(Boolean)
  const seen = new Set()
  const dupSet = new Set()
  const valid = []
  const invalid = []
  for (const t of tokens) {
    if (!PINCODE_RE.test(t)) {
      const reason = !/^\d+$/.test(t) ? 'Only digits allowed' : t.length !== 6 ? 'Must be exactly 6 digits' : 'Cannot start with 0'
      invalid.push({ value: t.slice(0, 20), reason })
      continue
    }
    if (seen.has(t)) { dupSet.add(t); continue }
    seen.add(t)
    valid.push(t)
  }
  return { valid, invalid, duplicates: [...dupSet], total: tokens.length }
}

const PIN_HEADER = /^(pin\s*code|pincode|pin|postal\s*code|post\s*code|zip(\s*code)?)$/i
/**
 * Pincodes from an uploaded .csv / .txt, as text for parsePincodes(). With a header row that has a "pincode" (or "pin",
 * "postal code", "zip") column only that column is read; otherwise every cell that contains a digit (names such as
 * "Hyderabad" are skipped, a 5-digit typo is kept so it is reported as invalid).
 */
export function pincodesFromFile(text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  if (!lines.length) return ''
  const cells = (l) => l.split(/[,;\t|]/).map((c) => c.trim().replace(/^"(.*)"$/, '$1').trim())
  const head = cells(lines[0])
  const idx = head.findIndex((h) => PIN_HEADER.test(h))
  if (idx >= 0) return lines.slice(1).map((l) => cells(l)[idx] ?? '').filter(Boolean).join('\n')
  return lines.flatMap((l) => cells(l).filter((c) => /\d/.test(c))).join('\n')
}

/** Slice a list into pages (client-side pagination for big error lists). */
export function paginate(list, page, size) {
  const totalPages = Math.max(1, Math.ceil(list.length / size))
  const p = Math.min(Math.max(1, page), totalPages)
  return { items: list.slice((p - 1) * size, p * size), page: p, totalPages, total: list.length }
}
