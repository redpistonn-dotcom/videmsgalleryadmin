import { describe, expect, test } from 'vitest'
import { addDays, formatDate, formatDateTime, formatINR, formatINRCompact, groupIndian, isoToIstLocal, istDate, istLocalToIso, parseMoney } from './format.js'

describe('money', () => {
  test('Indian grouping', () => {
    expect(groupIndian('1')).toBe('1')
    expect(groupIndian('999')).toBe('999')
    expect(groupIndian('1000')).toBe('1,000')
    expect(groupIndian('123456')).toBe('1,23,456')
    expect(groupIndian('12345678')).toBe('1,23,45,678')
    expect(groupIndian('-123456')).toBe('-1,23,456')
  })
  test('formatINR', () => {
    expect(formatINR(123456)).toBe('₹1,23,456')
    expect(formatINR(38900)).toBe('₹38,900')
    expect(formatINR(1299.5)).toBe('₹1,299.50')
    expect(formatINR(0)).toBe('₹0')
    expect(formatINR(-2500)).toBe('-₹2,500')
    expect(formatINR(null)).toBe('—')
    expect(formatINR(10, { fractions: 'always' })).toBe('₹10.00')
  })
  test('compact', () => {
    expect(formatINRCompact(950)).toBe('₹950')
    expect(formatINRCompact(1500)).toBe('₹1.5K')
    expect(formatINRCompact(250000)).toBe('₹2.5L')
    expect(formatINRCompact(30000000)).toBe('₹3Cr')
  })
  test('parseMoney accepts rupees with <= 2 decimals only', () => {
    expect(parseMoney('1,23,456.50')).toBe(123456.5)
    expect(parseMoney('₹ 999')).toBe(999)
    expect(parseMoney('12.345')).toBeNull()
    expect(parseMoney('-5')).toBeNull()
    expect(parseMoney('abc')).toBeNull()
    expect(parseMoney('')).toBeNull()
  })
})

describe('dates (IST)', () => {
  test('instant shown in IST regardless of runner timezone', () => {
    expect(formatDateTime('2026-11-29T18:30:00Z')).toBe('30 Nov 2026, 12:00 am IST')
    expect(formatDateTime('2026-11-29T04:00:00Z')).toBe('29 Nov 2026, 9:30 am IST')
    expect(formatDateTime(null)).toBe('—')
  })
  test('calendar dates do not shift', () => {
    expect(formatDate('2026-12-01')).toBe('1 Dec 2026')
    expect(formatDate('2026-12-01T00:00:00.000Z')).toBe('1 Dec 2026')
  })
  test('istDate and addDays', () => {
    expect(istDate(new Date('2026-11-29T20:00:00Z'))).toBe('2026-11-30')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  test('datetime-local round trip uses +05:30', () => {
    expect(istLocalToIso('2026-11-29T10:30')).toBe('2026-11-29T10:30:00+05:30')
    expect(isoToIstLocal('2026-11-29T05:00:00.000Z')).toBe('2026-11-29T10:30')
    expect(istLocalToIso('')).toBeNull()
    expect(istLocalToIso('garbage')).toBeNull()
  })
})
