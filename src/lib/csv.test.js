import { describe, expect, test } from 'vitest'
import { csvCell, filterErrors, paginate, parsePincodes, toCsv } from './csv.js'

describe('csv', () => {
  test('escapes quotes, commas, newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('x\ny')).toBe('"x\ny"')
    expect(csvCell(null)).toBe('')
  })
  test('neutralises spreadsheet formulas', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvCell('@cmd')).toBe("'@cmd")
    expect(csvCell('-1+2')).toBe("'-1+2")
  })
  test('toCsv has BOM, header and CRLF rows', () => {
    const out = toCsv([{ row: 2, field: 'sku', message: 'Bad, SKU' }], [{ key: 'row' }, { key: 'field' }, { key: 'message' }])
    expect(out).toBe('﻿row,field,message\r\n2,sku,"Bad, SKU"\r\n')
  })
})

describe('pincodes', () => {
  test('splits on any separator, reports invalid and duplicates', () => {
    const r = parsePincodes('500001, 500002\n500001;12345 abc 012345 5000033')
    expect(r.valid).toEqual(['500001', '500002'])
    expect(r.duplicates).toEqual(['500001'])
    expect(r.invalid.map((i) => i.value)).toEqual(['12345', 'abc', '012345', '5000033'])
    expect(r.invalid.find((i) => i.value === '012345').reason).toMatch(/start with 0/)
    expect(r.invalid.find((i) => i.value === 'abc').reason).toMatch(/digits/)
    expect(r.total).toBe(7)
  })
  test('empty input', () => {
    expect(parsePincodes('  ')).toMatchObject({ valid: [], invalid: [], duplicates: [] })
  })
  test('handles 20,000 pincodes quickly', () => {
    const text = Array.from({ length: 20000 }, (_, i) => String(100000 + i)).join('\n')
    const t = Date.now()
    expect(parsePincodes(text).valid).toHaveLength(20000)
    expect(Date.now() - t).toBeLessThan(500)
  })
})

describe('error lists', () => {
  const errs = [{ row: 2, field: 'sku', message: 'Duplicate SKU' }, { row: 3, field: 'price', message: 'Price must be a number' }, { row: 40, field: 'price', message: 'Bad' }]
  test('filter by field and text', () => {
    expect(filterErrors(errs, { field: 'price' })).toHaveLength(2)
    expect(filterErrors(errs, { text: 'duplicate' })).toHaveLength(1)
    expect(filterErrors(errs, { text: '40' })).toHaveLength(1)
    expect(filterErrors(errs, {})).toHaveLength(3)
  })
  test('paginate clamps pages', () => {
    const list = Array.from({ length: 101 }, (_, i) => i)
    expect(paginate(list, 1, 50).items).toHaveLength(50)
    expect(paginate(list, 3, 50).items).toEqual([100])
    expect(paginate(list, 99, 50).page).toBe(3)
    expect(paginate([], 1, 50).totalPages).toBe(1)
  })
})
