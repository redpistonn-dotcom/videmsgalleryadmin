import { describe, expect, test } from 'vitest'
import {
  GSTIN_RE, canonicalState, chipCouponStatus, homeToBody, homeToForm, invoiceNumberPreview, invoiceToBody, invoiceToForm, isHttpsUrl, isSiteHref,
  normalizePhone, serverFieldErrors, stateCodeOf, storeToBody, storeToForm, validateHome, validateInvoice, validateStore,
} from './settingsForms.js'

describe('phones and links', () => {
  test('normalizePhone accepts common Indian formats', () => {
    expect(normalizePhone('98765 43210')).toBe('9876543210')
    expect(normalizePhone('+91-98765-43210')).toBe('9876543210')
    expect(normalizePhone('919876543210')).toBe('9876543210')
    expect(normalizePhone('040 2345 6789')).toBe('4023456789')
    expect(normalizePhone('12345')).toBeNull()
    expect(normalizePhone('98765abc10')).toBeNull()
    expect(normalizePhone('')).toBeNull()
  })
  test('https only', () => {
    expect(isHttpsUrl('https://maps.google.com/?q=x')).toBe(true)
    expect(isHttpsUrl('http://maps.google.com')).toBe(false)
    expect(isHttpsUrl('javascript:alert(1)')).toBe(false)
    expect(isHttpsUrl('https://localhost')).toBe(false)
    expect(isHttpsUrl('https://a b.com')).toBe(false)
  })
  test('site hrefs: shop paths or https', () => {
    expect(isSiteHref('/shop?cat=sofas')).toBe(true)
    expect(isSiteHref('//evil.example')).toBe(false)
    expect(isSiteHref('https://example.com/x')).toBe(true)
    expect(isSiteHref('shop')).toBe(false)
  })
})

describe('store profile', () => {
  const good = () => ({ ...storeToForm({ name: "Videm's Gallery", currency: 'INR' }), phone: '98765 43210', email: 'Hello@Example.com', mapUrl: 'https://maps.app.goo.gl/abc', hours: 'Mon-Sat 10-8\n\n Sun 11-6 ' })
  test('valid form has no errors', () => expect(validateStore(good())).toEqual({}))
  test('flags bad phone, email, pincode, http links', () => {
    const f = good()
    f.whatsapp = '123'; f.email = 'x@'; f.address.pincode = '012345'; f.social.instagram = 'http://instagram.com/x'; f.name = ' '
    const e = validateStore(f)
    expect(Object.keys(e).sort()).toEqual(['address.pincode', 'email', 'name', 'social.instagram', 'whatsapp'])
  })
  test('body: normalised, empties dropped, only schema keys (plus currency) sent', () => {
    const b = storeToBody(good(), { name: 'old', currency: 'INR', address: { city: 'x' }, legacy: 1 })
    expect(b).toEqual({ currency: 'INR', name: "Videm's Gallery", phone: '9876543210', email: 'hello@example.com', mapUrl: 'https://maps.app.goo.gl/abc', hours: 'Mon-Sat 10-8\nSun 11-6' })
  })
  test('round trip keeps nested address and socials', () => {
    const v = { name: 'A shop', address: { line1: '1 Road', city: 'Hyderabad', state: 'Telangana', pincode: '500001' }, social: { youtube: 'https://youtube.com/@x' } }
    expect(storeToBody(storeToForm(v), v)).toEqual(v)
  })
})

describe('home content', () => {
  const base = () => homeToForm({ announcement: { text: 'Free delivery above ₹25,000', href: '/shop', active: true }, offerChips: [{ code: 'VIDEM10', title: '10% off', note: 'Above ₹20,000' }], trust: ['Solid wood'] })
  test('valid', () => expect(validateHome(base())).toEqual({}))
  test('active bar needs text; limits; duplicate and lowercase-only codes', () => {
    const f = base()
    f.announcement.text = ''
    f.offerChips.push({ id: 'x', code: 'videm10', title: '', note: '' }, { id: 'y', code: 'BAD-CODE', title: 'x'.repeat(41), note: '' })
    f.trust.push({ id: 't', text: '' })
    const e = validateHome(f)
    expect(e['announcement.text']).toMatch(/switch the bar off/)
    expect(e['offerChips.1.code']).toMatch(/already listed/)
    expect(e['offerChips.1.title']).toBeTruthy()
    expect(e['offerChips.2.code']).toMatch(/Capital letters/)
    expect(e['offerChips.2.title']).toMatch(/40/)
    expect(e['trust.1']).toBeTruthy()
  })
  test('body uppercases codes, drops empty notes, off when blank', () => {
    const f = base()
    f.offerChips[0].code = ' videm10 '
    f.offerChips[0].note = ' '
    const b = homeToBody(f, { other: 1 })
    expect(b).toEqual({ announcement: { text: 'Free delivery above ₹25,000', href: '/shop', active: true }, offerChips: [{ code: 'VIDEM10', title: '10% off' }], trust: ['Solid wood'] })
    f.announcement.text = ''
    expect(homeToBody(f).announcement.active).toBe(false)
  })
  test('legacy chips with `text` are read as title; max 6 rows', () => {
    const f = homeToForm({ offerChips: Array.from({ length: 8 }, (_, i) => ({ code: `C${i}`, text: 'T' })) })
    expect(f.offerChips).toHaveLength(6)
    expect(f.offerChips[0].title).toBe('T')
  })
  test('chip codes are checked against live coupons', () => {
    const now = new Date('2026-12-05T10:00:00Z')
    const coupons = [{ code: 'VIDEM10', isActive: true }, { code: 'OLD', isActive: true, endsAt: '2026-01-01T00:00:00Z' }, { code: 'OFF', isActive: false }]
    expect(chipCouponStatus('videm10', coupons, now)).toMatchObject({ tone: 'ok', ok: true })
    expect(chipCouponStatus('OLD', coupons, now)).toMatchObject({ tone: 'warn', label: 'Coupon has expired' })
    expect(chipCouponStatus('OFF', coupons, now).label).toMatch(/switched off/)
    expect(chipCouponStatus('NOPE', coupons, now)).toMatchObject({ tone: 'err' })
    expect(chipCouponStatus('X', null, now).label).toMatch(/Checking/)
  })
})

describe('invoice & GST', () => {
  test('defaults and state codes', () => {
    const f = invoiceToForm(null)
    expect(f).toMatchObject({ defaultGstRate: '18', defaultHsn: '9403', invoicePrefix: 'VG' })
    expect(stateCodeOf('Telangana')).toBe('36')
    expect(stateCodeOf('Jammu & Kashmir')).toBe('01')
    expect(canonicalState('Jammu & Kashmir')).toBe('Jammu and Kashmir')
    expect(canonicalState('telangana')).toBe('Telangana')
    expect(canonicalState('Atlantis')).toBe('Atlantis')
  })
  test('GSTIN format and state prefix', () => {
    expect(GSTIN_RE.test('36ABCDE1234F1Z5')).toBe(true)
    const f = { ...invoiceToForm({}), stateName: 'Telangana', stateCode: '36', gstin: '29ABCDE1234F1Z5' }
    expect(validateInvoice(f).gstin).toMatch(/starts with 36/)
    expect(validateInvoice({ ...f, gstin: '36abcde1234f1z5' })).toEqual({})
    expect(validateInvoice({ ...f, gstin: 'ABC' }).gstin).toMatch(/15 characters/)
    expect(validateInvoice({ ...f, gstin: '' })).toEqual({})
  })
  test('rate, HSN, prefix and state are required shapes', () => {
    const e = validateInvoice({ ...invoiceToForm({}), defaultGstRate: '7', defaultHsn: '94', invoicePrefix: 'V/G' })
    expect(Object.keys(e).sort()).toEqual(['defaultGstRate', 'defaultHsn', 'invoicePrefix', 'stateName'])
  })
  test('body: numbers, uppercase, trimmed lines', () => {
    const b = invoiceToBody({ ...invoiceToForm({}), legalName: ' Videm Furniture LLP ', gstin: '36abcde1234f1z5', address: ' 1 Road \n\n Hyderabad ', stateName: 'Telangana', stateCode: '', defaultGstRate: '12', invoicePrefix: 'vg' })
    expect(b).toMatchObject({ legalName: 'Videm Furniture LLP', gstin: '36ABCDE1234F1Z5', address: '1 Road\nHyderabad', stateCode: '36', defaultGstRate: 12, invoicePrefix: 'VG' })
  })
  test('invoice number preview follows the April-March financial year', () => {
    expect(invoiceNumberPreview('vg', new Date('2026-12-05T00:00:00Z'))).toBe('VG/2026-27/00001')
    expect(invoiceNumberPreview('VG', new Date('2027-02-01T00:00:00Z'))).toBe('VG/2026-27/00001')
    expect(invoiceNumberPreview('', new Date('2027-04-01T00:00:00Z'))).toBe('VG/2027-28/00001')
  })
})

describe('server errors', () => {
  test('API paths map onto form paths', () => {
    const err = { details: [{ path: 'settings.store.address.pincode', message: 'bad pin' }, { path: 'store.phone', message: 'bad phone' }, { path: 'settings.store', message: 'whole' }, { path: 'settings.home.offerChips.1.code', message: 'x' }] }
    expect(serverFieldErrors(err, 'store')).toEqual({ 'address.pincode': 'bad pin', phone: 'bad phone', form: 'whole', 'home.offerChips.1.code': 'x' })
    expect(serverFieldErrors(err, 'home')['offerChips.1.code']).toBe('x')
    expect(serverFieldErrors(null, 'store')).toEqual({})
  })
})
