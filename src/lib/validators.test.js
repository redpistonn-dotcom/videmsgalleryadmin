import { describe, expect, test } from 'vitest'
import { couponState, couponSummary } from './coupons.js'
import { slugify, validateCombo, validateCoupon, validatePasswordChange, validateProduct, validateZone } from './validators.js'

const product = { name: 'Aria Sofa', sku: 'VG-1', slug: '', categoryId: 'c1', price: '38900', mrp: '52900', tone: '', tag: '', material: '', description: '', metaTitle: '', metaDescription: '', stock: '5', lowStockThreshold: '3' }

describe('product validation', () => {
  test('valid', () => expect(validateProduct(product, { isNew: true })).toEqual({}))
  test('mrp below price, bad sku, bad price', () => {
    expect(validateProduct({ ...product, mrp: '100' }, { isNew: true }).mrp).toMatch(/at least/)
    expect(validateProduct({ ...product, sku: 'a b' }, { isNew: true }).sku).toBeTruthy()
    expect(validateProduct({ ...product, price: '12.345' }, { isNew: true }).price).toBeTruthy()
    expect(validateProduct({ ...product, stock: '-1' }, { isNew: true }).stock).toBeTruthy()
    expect(validateProduct({ ...product, stock: '-1' }, { isNew: false }).stock).toBeUndefined()
  })
  test('slugify', () => {
    expect(slugify('Aria 3-Seater Sofa & Co.')).toBe('aria-3-seater-sofa-and-co')
    expect(slugify('  ')).toBe('')
  })
})

describe('coupon validation + summary', () => {
  const base = { code: 'DIWALI10', discountType: 'percent', value: '10', minSubtotal: '', maxDiscount: '', usageLimitTotal: '', usageLimitPerCustomer: '', startsAt: '', endsAt: '', description: '' }
  test('percent must be whole 1-100', () => {
    expect(validateCoupon(base, { isNew: true })).toEqual({})
    expect(validateCoupon({ ...base, value: '150' }, { isNew: true }).value).toBeTruthy()
    expect(validateCoupon({ ...base, value: '10.5' }, { isNew: true }).value).toBeTruthy()
    expect(validateCoupon({ ...base, discountType: 'fixed', value: '1500.50' }, { isNew: true })).toEqual({})
  })
  test('window order and limits', () => {
    expect(validateCoupon({ ...base, startsAt: '2026-12-02T10:00', endsAt: '2026-12-01T10:00' }, { isNew: true }).endsAt).toBeTruthy()
    expect(validateCoupon({ ...base, usageLimitTotal: '0' }, { isNew: true }).usageLimitTotal).toBeTruthy()
    expect(validateCoupon({ ...base, code: 'a' }, { isNew: true }).code).toBeTruthy()
  })
  test('summary reads naturally', () => {
    const s = couponSummary({ discountType: 'percent', value: 10, maxDiscount: 5000, minSubtotal: 20000, rules: { categories: ['sofas'], excludeSale: true }, firstOrderOnly: true, usageLimitPerCustomer: 1, usageLimitTotal: 100 })
    expect(s).toBe('10% off up to ₹5,000 on orders of ₹20,000 or more only for categories: sofas; not on already-discounted items; first order only; 1 use(s) per customer; 100 uses in total.')
    expect(couponSummary({ discountType: 'fixed', value: 1500, rules: {} })).toBe('₹1,500 off.')
  })
  test('state', () => {
    const now = new Date('2026-06-01T00:00:00Z')
    expect(couponState({ isActive: false }, now)).toBe('inactive')
    expect(couponState({ isActive: true, endsAt: '2026-05-01T00:00:00Z' }, now)).toBe('expired')
    expect(couponState({ isActive: true, startsAt: '2026-07-01T00:00:00Z' }, now)).toBe('scheduled')
    expect(couponState({ isActive: true, usageLimitTotal: 5, usedCount: 5 }, now)).toBe('used_up')
    expect(couponState({ isActive: true, usedCount: 0 }, now)).toBe('live')
  })
})

describe('zone, combo, password', () => {
  test('zone ranges', () => {
    const z = { name: 'Hyderabad', charge: '1500', freeAbove: '25000', radiusKm: '50', estDaysMin: '3', estDaysMax: '2' }
    expect(validateZone(z).estDaysMax).toBeTruthy()
    expect(validateZone({ ...z, estDaysMax: '5' })).toEqual({})
    expect(validateZone({ ...z, radiusKm: '0', estDaysMax: '5' }).radiusKm).toBeTruthy()
  })
  test('combo: default must be among the options', () => {
    const c = { name: 'Suite', slug: '', basePrice: '50000', mrp: '60000', imageUrl: '', slots: [{ label: 'Sofa', defaultProductId: 'a', qty: '1', options: ['b'] }] }
    expect(validateCombo(c)['slots.0.options']).toMatch(/default/)
    c.slots[0].options = ['a', 'b']
    expect(validateCombo(c)).toEqual({})
    expect(validateCombo({ ...c, slots: [] }).slots).toBeTruthy()
  })
  test('password change', () => {
    expect(validatePasswordChange({ currentPassword: 'x', newPassword: 'short', confirm: 'short' }).newPassword).toBeTruthy()
    expect(validatePasswordChange({ currentPassword: 'x', newPassword: 'a-long-new-passphrase', confirm: 'different' }).confirm).toBeTruthy()
    expect(validatePasswordChange({ currentPassword: 'x', newPassword: 'a-long-new-passphrase', confirm: 'a-long-new-passphrase' })).toEqual({})
  })
})
