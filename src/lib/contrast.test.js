// WCAG contrast checks computed from the real stylesheet tokens (text >= 4.5:1, UI boundaries >= 3:1).
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8')
const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')))
const tok = Object.fromEntries([...root.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]))

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

describe('contrast (AA)', () => {
  test('tokens parsed', () => { expect(tok.red).toBe('#7b1e2e'); expect(Object.keys(tok).length).toBeGreaterThan(20) })

  const text = [
    ['ink', 'paper'], ['ink', 'white'], ['ink', 'cream'], ['ink', 'cream-2'], ['ink', 'red-tint'],
    ['muted', 'paper'], ['muted', 'white'], ['muted', 'cream'], ['muted', 'cream-2'],
    ['white', 'red'], ['white', 'red-d'], ['white', 'err'], ['white', 'err-d'], ['white', 'ink'],
    ['red-d', 'paper'], ['red-d', 'white'], ['red-d', 'red-tint'], ['red', 'red-tint'],
    ['err-d', 'err-bg'], ['err-d', 'white'], ['err', 'white'], ['ok', 'white'], ['ok', 'paper'], ['warn', 'white'], ['warn', 'warn-bg'],
    ['gold-d', 'paper'], ['gold-d', 'white'], ['gold-d', 'cream'],
    ['red-d', 'cream-2'],
  ]
  test.each(text)('%s on %s >= 4.5', (fg, bg) => { expect(ratio(tok[fg], tok[bg])).toBeGreaterThanOrEqual(4.5) })

  test('status chips and callouts (parsed from CSS)', () => {
    const val = (v) => { const t = v.trim(); const m = t.match(/^var\(--([a-z0-9-]+)\)$/); return m ? tok[m[1]] : t }
    const rules = (re) => [...css.matchAll(re)].map((m) => [val(m[3]), val(m[2]), m[1].trim()])
    const chips = rules(/(\.chip\.[^{,]+)(?:,[^{]*)?\{\s*background:\s*([^;]+);\s*color:\s*([^;]+);/g).map(([fg, bg, sel]) => [fg, bg, sel])
    expect(chips.length).toBeGreaterThanOrEqual(8)
    for (const [fg, bg, sel] of chips) expect(ratio(fg, bg), sel + ' ' + fg + ' on ' + bg).toBeGreaterThanOrEqual(4.5)
    const callouts = [...css.matchAll(/(\.callout\.[a-z]+)\s*\{\s*background:\s*([^;]+);[^}]*?;\s*color:\s*([^;]+);/g)].map((m) => [val(m[3]), val(m[2]), m[1]])
    expect(callouts.length).toBe(4)
    for (const [fg, bg, sel] of callouts) expect(ratio(fg, bg), sel).toBeGreaterThanOrEqual(4.5)
  })

  test('non-text UI (borders, switch track, focus ring) >= 3:1', () => {
    expect(ratio(tok['field-line'], tok.white)).toBeGreaterThanOrEqual(3)
    expect(ratio(tok['field-line'], tok.paper)).toBeGreaterThanOrEqual(3)
    expect(ratio(tok.focus, tok.paper)).toBeGreaterThanOrEqual(3)
    expect(ratio('#8c7f70', tok.white)).toBeGreaterThanOrEqual(3)
    expect(ratio(tok.red, tok.paper)).toBeGreaterThanOrEqual(3)
  })
})
