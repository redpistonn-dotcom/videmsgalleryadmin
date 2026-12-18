import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { clearSession, getSession, setSession, setUnauthorizedHandler, uploadWithProgress } from './api.js'
import { pincodesFromFile, parsePincodes } from './csv.js'
import { ERASE_WORD, customerActions, customerErrorMessage, eraseReady, eventLabel, loginMethods, openOrders, statusInfo } from './customers.js'
import { addressLines, formatRate, invoiceAvailability, invoiceErrorText } from './invoice.js'
import { BLANK_PRODUCT, tabsWithErrors, toBody, toForm } from './productForm.js'
import { countSince, reviewCounts, stars, validateReject, validateReply } from './reviews.js'
import { checkImageFile, checkZipFile, formatBytes, pickVariant, planImageUploads, runPool, uploadErrorText, zipReport } from './upload.js'
import { validateProduct } from './validators.js'

describe('customers', () => {
  test('actions depend on role and account state', () => {
    expect(customerActions({ status: 'active' }, 'admin')).toEqual({ deactivate: true, reactivate: false, erase: false })
    expect(customerActions({ status: 'deactivated' }, 'owner')).toEqual({ deactivate: false, reactivate: true, erase: true })
    expect(customerActions({ status: 'guest' }, 'owner')).toEqual({ deactivate: false, reactivate: false, erase: true })
    expect(customerActions({ status: 'anonymised' }, 'owner').erase).toBe(false)
    expect(customerActions({ status: 'active' }, 'staff')).toEqual({ deactivate: false, reactivate: false, erase: false })
  })
  test('erase needs the exact word', () => {
    expect(eraseReady(` ${ERASE_WORD} `)).toBe(true)
    expect(eraseReady('erase')).toBe(false)
    expect(eraseReady(undefined)).toBe(false)
  })
  test('login methods from identities or the list summary', () => {
    expect(loginMethods({ identities: [{ kind: 'email', identifier: 'a@b.co', verified: false, locked: true }] })).toEqual([{ kind: 'email', label: 'Email and password', identifier: 'a@b.co', verified: false, locked: true }])
    expect(loginMethods({ email: 'a@b.co', phone: '9876543210', login: { password: true, emailVerified: true, phoneVerified: true } }).map((m) => m.kind)).toEqual(['email', 'phone'])
    expect(loginMethods({ email: 'a@b.co', login: { google: true } })).toEqual([{ kind: 'google', label: 'Google account', identifier: 'a@b.co', verified: true, locked: false }])
    expect(loginMethods({ login: {} })).toEqual([])
  })
  test('open orders, labels, errors', () => {
    expect(openOrders([{ status: 'delivered' }, { status: 'packed' }, { status: 'pending_payment' }])).toHaveLength(2)
    expect(statusInfo('anonymised').label).toBe('Erased')
    expect(eventLabel('login_failed')).toMatch(/Failed/)
    expect(eventLabel('something_new')).toBe('Something new')
    expect(customerErrorMessage({ status: 409, code: 'OPEN_ORDERS', message: 'x' })).toMatch(/in progress/)
    expect(customerErrorMessage({ status: 409, code: 'CUSTOMER_ERASED' })).toMatch(/already been erased/)
  })
})

describe('pincode files', () => {
  test('uses the pincode column when there is a header', () => {
    const t = '﻿Area,PIN Code,City\r\nBanjara Hills,500034,Hyderabad\r\n"Ameerpet","500016",Hyderabad\r\nTypo,50001,Hyd\r\n'
    expect(pincodesFromFile(t)).toBe('500034\n500016\n50001')
    expect(parsePincodes(pincodesFromFile(t)).invalid.map((i) => i.value)).toEqual(['50001'])
  })
  test('without a header keeps cells with digits only', () => {
    expect(pincodesFromFile('500001;Hyderabad\n500002\t500003')).toBe('500001\n500002\n500003')
    expect(pincodesFromFile('')).toBe('')
  })
})

describe('product HSN / GST', () => {
  test('form mapping and body', () => {
    const f = toForm({ name: 'A', hsnCode: '9401', gstRate: 12 })
    expect(f).toMatchObject({ hsnCode: '9401', gstRate: '12' })
    const b = toBody({ ...BLANK_PRODUCT, name: 'A', sku: 'S1', categoryId: 'c', price: '1', mrp: '1' }, { isNew: false })
    expect(b).toMatchObject({ hsnCode: null, gstRate: null })
    expect(toBody({ ...BLANK_PRODUCT, hsnCode: ' 9403 ', gstRate: '0' }, { isNew: false })).toMatchObject({ hsnCode: '9403', gstRate: 0 })
  })
  test('validation', () => {
    const p = { ...BLANK_PRODUCT, name: 'Aria', sku: 'VG-1', categoryId: 'c', price: '10', mrp: '10' }
    expect(validateProduct(p, { isNew: false })).toEqual({})
    const e = validateProduct({ ...p, hsnCode: '94', gstRate: '7' }, { isNew: false })
    expect(Object.keys(e).sort()).toEqual(['gstRate', 'hsnCode'])
    expect([...tabsWithErrors(e)]).toEqual(['pricing'])
  })
})

describe('image and zip checks', () => {
  const file = (name, size, type) => ({ name, size, type })
  test('types, HEIC hint, size', () => {
    expect(checkImageFile(file('a.jpg', 1000, 'image/jpeg'))).toBeNull()
    expect(checkImageFile(file('a.webp', 1000, ''))).toBeNull()
    expect(checkImageFile(file('a.gif', 1000, 'image/gif'))).toBeNull()
    expect(checkImageFile(file('a.avif', 1000, 'image/avif'))).toMatch(/Only JPEG/)
    expect(checkImageFile(file('IMG_1.HEIC', 1000, 'image/heic'))).toMatch(/HEIC/)
    expect(checkImageFile(file('a.png', 0, 'image/png'))).toMatch(/empty/)
    expect(checkImageFile(file('a.png', 16 * 1048576, 'image/png'))).toMatch(/limit is 15 MB/)
    expect(checkZipFile(file('photos.zip', 10, 'application/zip'))).toBeNull()
    expect(checkZipFile(file('photos.rar', 10, ''))).toMatch(/\.zip/)
  })
  test('plan respects the 20-image limit and skips repeats', () => {
    const files = [file('a.jpg', 1, 'image/jpeg'), file('b.jpg', 2, 'image/jpeg'), file('c.txt', 3, 'text/plain'), file('d.jpg', 4, 'image/jpeg')]
    const r = planImageUploads(files, { existing: 17, queued: [file('a.jpg', 1, 'image/jpeg')] })
    expect(r.accept.map((f) => f.name)).toEqual(['b.jpg', 'd.jpg'])
    expect(r.reject.map((x) => x.name)).toEqual(['a.jpg', 'c.txt'])
    expect(planImageUploads(files, { existing: 20 }).reject.find((x) => x.name === 'b.jpg').reason).toMatch(/at most 20/)
  })
  test('bytes and errors', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(5 * 1048576)).toBe('5.0 MB')
    expect(uploadErrorText({ status: 413 })).toMatch(/larger/)
    expect(uploadErrorText({ status: 413, code: 'IMAGE_TOO_LARGE', message: 'too many pixels' })).toBe('too many pixels')
    expect(pickVariant({ url: '/u/a-1600.webp', variants: { 1600: '/u/a-1600.webp', 480: '/u/a-480.webp', 960: '/u/a-960.webp' } })).toBe('/u/a-480.webp')
    expect(pickVariant({ url: '/u/b.webp', variants: { 300: '/u/b-300.webp' } }, 480)).toBe('/u/b-300.webp')
    expect(pickVariant({ url: 'https://x/y.jpg', variants: null })).toBe('https://x/y.jpg')
  })
  test('pool runs everything with bounded concurrency and keeps failures', async () => {
    let running = 0, peak = 0
    const r = await runPool([1, 2, 3, 4, 5], async (n) => { running++; peak = Math.max(peak, running); await new Promise((res) => setTimeout(res, 5)); running--; if (n === 3) throw new Error('x'); return n * 2 }, 2)
    expect(peak).toBe(2)
    expect(r.map((x) => x.ok)).toEqual([true, true, false, true, true])
    expect(r[4].value).toBe(10)
  })
  test('zip report groups matches by product in position order', () => {
    const rep = zipReport({ matched: [{ file: 'b/VG-1-2.jpg', sku: 'VG-1', productId: 'p1', productName: 'Aria', position: 2 }, { file: 'VG-1.jpg', sku: 'VG-1', productId: 'p1', productName: 'Aria', position: 1 }, { file: 'VG-2.png', sku: 'VG-2', productId: 'p2', productName: 'Luna', position: 1 }], unmatched: ['x.jpg'], rejected: [{ file: 'y.gif', reason: 'type' }], applied: 0 })
    expect(rep.products).toHaveLength(2)
    expect(rep.products[0].files.map((f) => f.position)).toEqual([1, 2])
    expect(rep.unmatched).toEqual([{ file: 'x.jpg' }])
    expect(rep.total).toBe(5)
    expect(zipReport(null)).toMatchObject({ matched: [], total: 0, applied: 0 })
  })
})

describe('invoice', () => {
  test('availability follows confirmation', () => {
    expect(invoiceAvailability({ status: 'pending_payment' })).toMatchObject({ available: false })
    expect(invoiceAvailability({ status: 'cancelled' }).reason).toMatch(/cancelled before/)
    expect(invoiceAvailability({ status: 'cancelled', confirmedAt: '2026-12-01' }).available).toBe(true)
    expect(invoiceAvailability({ status: 'delivered' }).available).toBe(true)
  })
  test('formatting', () => {
    expect(formatRate(18)).toBe('18%')
    expect(formatRate(2.5)).toBe('2.5%')
    expect(addressLines(' 1 Road \n\nHyderabad')).toEqual(['1 Road', 'Hyderabad'])
    expect(invoiceErrorText({ status: 409 })).toMatch(/confirmed/)
  })
})

describe('reviews and newsletter', () => {
  test('stars and validation', () => {
    expect(stars(4)).toEqual({ text: '★★★★☆', label: '4 out of 5 stars' })
    expect(stars(9).text).toBe('★★★★★')
    expect(validateReject('')).toMatch(/why/)
    expect(validateReject('x'.repeat(201))).toMatch(/200/)
    expect(validateReply('x'.repeat(1001))).toMatch(/1000/)
    expect(validateReply('')).toBe('')
  })
  test('counts and recency', () => {
    expect(reviewCounts({ pending: 2, approved: 3 })).toEqual({ pending: 2, approved: 3, rejected: 0, all: 5 })
    const now = Date.parse('2026-12-05T00:00:00Z')
    expect(countSince([{ at: '2026-12-01T00:00:00Z' }, { at: '2026-11-01T00:00:00Z' }, { at: null }], 'at', 7, now)).toBe(1)
  })
})

describe('upload with progress', () => {
  class FakeXHR {
    static last
    constructor() { this.headers = {}; this.upload = {}; FakeXHR.last = this }
    open(method, url) { this.method = method; this.url = url }
    setRequestHeader(k, v) { this.headers[k] = v }
    getResponseHeader() { return null }
    abort() { this.onabort?.() }
    send(body) { this.body = body }
    respond(status, json) { this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 }); this.status = status; this.responseText = JSON.stringify(json); this.onload() }
  }
  beforeEach(() => clearSession())
  afterEach(() => { vi.unstubAllGlobals(); setUnauthorizedHandler(() => {}) })

  test('sends the bearer header, reports progress, resolves JSON', async () => {
    setSession({ token: 'tok', admin: { id: '1' } })
    const seen = []
    const p = uploadWithProgress('/admin/products/1/images', 'FORM', { query: { dryRun: true }, onProgress: (f) => seen.push(f), XHR: FakeXHR })
    const x = FakeXHR.last
    expect(x.url).toBe('/api/admin/products/1/images?dryRun=true')
    expect(x.headers.Authorization).toBe('Bearer tok')
    x.respond(201, { ok: 1 })
    await expect(p).resolves.toEqual({ ok: 1 })
    expect(seen).toEqual([0.5])
  })
  test('errors are normalised and a 401 signs out', async () => {
    const h = vi.fn()
    setUnauthorizedHandler(h)
    setSession({ token: 't', admin: { id: '1' } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false, status: 401, headers: { get: () => null },
      json: async () => ({ error: { code: 'INVALID_REFRESH_TOKEN', message: 'expired' } }),
    }))
    const p = uploadWithProgress('/x', 'F', { XHR: FakeXHR })
    FakeXHR.last.respond(401, { error: { code: 'UNAUTHORIZED', message: 'expired' } })
    await expect(p).rejects.toMatchObject({ status: 401 })
    expect(getSession()).toBeNull()
    expect(h).toHaveBeenCalledWith('expired')
  })
  test('refreshes and retries a rejected upload once', async () => {
    setSession({ token: 'old', admin: { id: '1' } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200, headers: { get: () => null },
      json: async () => ({ token: 'fresh', admin: { id: '1' } }),
    }))
    const p = uploadWithProgress('/x', 'F', { XHR: FakeXHR })
    const first = FakeXHR.last
    first.respond(401, { error: { code: 'UNAUTHORIZED', message: 'expired' } })
    await vi.waitFor(() => expect(FakeXHR.last).not.toBe(first))
    expect(FakeXHR.last.headers.Authorization).toBe('Bearer fresh')
    FakeXHR.last.respond(200, { ok: true })
    await expect(p).resolves.toEqual({ ok: true })
  })
  test('abort rejects with AbortError', async () => {
    const ctl = new AbortController()
    const p = uploadWithProgress('/x', 'F', { XHR: FakeXHR, signal: ctl.signal })
    ctl.abort()
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
  })
})
