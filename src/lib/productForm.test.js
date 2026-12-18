import { describe, expect, test } from 'vitest'
import { coerceSpec, duplicateSpecKeys, parseSignedMoney, reorderOps, rowsToSpecs, specsToRows, tabsWithErrors, toBody, toForm, BLANK_PRODUCT } from './productForm.js'

describe('specs', () => {
  test('round trip keeps number and boolean types', () => {
    const rows = specsToRows({ Width: 180, Foldable: true, Finish: 'Teak' })
    rows[0].value = '200'
    rows[1].value = 'false'
    expect(rowsToSpecs(rows)).toEqual({ Width: 200, Foldable: false, Finish: 'Teak' })
  })
  test('a number edited to text becomes text; blank keys dropped', () => {
    expect(coerceSpec('about 5', 'number')).toBe('about 5')
    expect(rowsToSpecs([{ key: ' ', value: 'x', type: 'string' }, { key: 'A', value: ' v ', type: 'string' }])).toEqual({ A: 'v' })
  })
  test('duplicate keys are case-insensitive', () => {
    expect([...duplicateSpecKeys([{ key: 'Width', value: '1' }, { key: 'width', value: '2' }, { key: 'Depth', value: '3' }])]).toEqual(['width'])
  })
})

describe('body mapping', () => {
  const f = { ...BLANK_PRODUCT, name: ' Aria ', sku: ' VG-1 ', categoryId: 'c', price: '1,000', mrp: '1,200.50', description: '  ', stock: '4', lowStockThreshold: '2', status: 'active' }
  test('create body has stock, trims, nulls blanks, omits empty slug', () => {
    const b = toBody(f, { isNew: true })
    expect(b).toMatchObject({ sku: 'VG-1', name: 'Aria', price: 1000, mrp: 1200.5, description: null, stock: 4, lowStockThreshold: 2, status: 'active' })
    expect(b).not.toHaveProperty('slug')
  })
  test('edit body never sends stock', () => {
    expect(toBody({ ...f, slug: 'aria' }, { isNew: false })).toMatchObject({ slug: 'aria' })
    expect(toBody(f, { isNew: false })).not.toHaveProperty('stock')
  })
  test('toForm maps nulls to empty strings and prices to text', () => {
    const form = toForm({ name: 'A', sku: 'S', price: 38900, mrp: 52900, description: null, specs: { a: 1 }, stock: { lowStockThreshold: 5 } })
    expect(form).toMatchObject({ description: '', price: '38900', lowStockThreshold: '5' })
    expect(form.specs).toHaveLength(1)
  })
})

describe('misc', () => {
  test('errors map to tabs', () => {
    expect([...tabsWithErrors({ price: 'x', metaTitle: 'y', name: 'z', 'specs.0': 'q' })].sort()).toEqual(['basics', 'pricing', 'seo', 'specs'])
  })
  test('signed money', () => {
    expect(parseSignedMoney('-2,500')).toBe(-2500)
    expect(parseSignedMoney('1200.5')).toBe(1200.5)
    expect(parseSignedMoney('12.345')).toBeNull()
    expect(parseSignedMoney('')).toBeNull()
    expect(parseSignedMoney('-')).toBeNull()
  })
  test('reorder writes contiguous sort orders', () => {
    const imgs = [{ id: 'a', sortOrder: 0 }, { id: 'b', sortOrder: 1 }, { id: 'c', sortOrder: 5 }]
    const ops = reorderOps(imgs, 2, 0)
    expect(ops.find((o) => o.id === 'c')).toEqual({ id: 'c', sortOrder: 0 })
    expect(ops.find((o) => o.id === 'a')).toEqual({ id: 'a', sortOrder: 1 })
    expect(ops.find((o) => o.id === 'b')).toEqual({ id: 'b', sortOrder: 2 })
  })
})
