import { describe, expect, test } from 'vitest'
import { comboProductIssues, computeComboQuote, fromServerQuote } from './comboPrice.js'

const prices = { sofa: 38900, milano: 52900, table: 8000, glass: 9500 }
const priceOf = (id) => prices[id]
const form = { basePrice: '51500', mrp: '60000', status: 'active', slots: [
  { key: 's1', label: 'Sofa', defaultProductId: 'sofa', qty: '1', options: ['sofa', 'milano'] },
  { key: 's2', label: 'Table', defaultProductId: 'table', qty: '2', options: ['table', 'glass'] },
] }

describe('combo quote preview', () => {
  test('defaults give the base price', () => {
    const q = computeComboQuote(form, {}, priceOf)
    expect(q.finalPrice).toBe(51500)
    expect(q.delta).toBe(0)
    expect(q.lines.every((l) => !l.changed)).toBe(true)
  })
  test('swap delta is (chosen - default) x slot qty', () => {
    const q = computeComboQuote(form, { s1: 'milano', s2: 'glass' }, priceOf)
    expect(q.lines[0].delta).toBe(14000)
    expect(q.lines[1].delta).toBe(3000)
    expect(q.delta).toBe(17000)
    expect(q.finalPrice).toBe(68500)
    expect(q.mrp).toBe(77000)
  })
  test('picks outside the options are ignored; unknown prices flag incomplete', () => {
    expect(computeComboQuote(form, { s1: 'glass' }, priceOf).lines[0].chosenId).toBe('sofa')
    expect(computeComboQuote(form, {}, () => undefined).complete).toBe(false)
  })
  test('server quote maps to the same shape', () => {
    const q = fromServerQuote({ originalPrice: 51500, delta: 14000, finalPrice: 65500, mrp: 74000, saving: 8500, lines: [{ slotId: 's1', label: 'Sofa', qty: 1, default: { id: 'sofa', price: 38900 }, chosen: { id: 'milano', price: 52900 }, delta: 14000, changed: true }] })
    expect(q.lines[0]).toMatchObject({ key: 's1', changed: true, delta: 14000 })
    expect(q.finalPrice).toBe(65500)
  })
  test('active combos reject draft/archived products', () => {
    const productOf = (id) => ({ sofa: { name: 'Aria', status: 'draft' }, milano: { name: 'Milano', status: 'archived' } }[id])
    const issues = comboProductIssues(form, productOf)
    expect(issues['slots.0']).toMatch(/archived|not active/)
    expect(comboProductIssues({ ...form, status: 'draft' }, productOf)['slots.0']).toMatch(/archived/)
  })
})
