import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { ApiError, api, clearSession, fieldErrorsFrom, getSession, imageSrc, normalizeError, setSession, setUnauthorizedHandler, uniqueFieldErrors } from './api.js'

const res = (status, body, headers = {}) => ({ ok: status < 400, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, json: async () => body })

describe('error normalisation', () => {
  test('keeps the API code/message and exposes field errors', () => {
    const e = normalizeError(400, { error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details: [{ path: 'body.price', message: 'Too small' }, { path: 'slots.0.options', message: 'Options must include the default' }] } })
    expect(e).toBeInstanceOf(ApiError)
    expect(e.code).toBe('VALIDATION_ERROR')
    expect(e.fieldErrors).toEqual({ price: 'Too small', 'slots.0.options': 'Options must include the default' })
  })
  test('429 gives a clear wait message', () => {
    const e = normalizeError(429, { error: { code: 'RATE_LIMITED', message: 'x' } }, { get: () => '900' })
    expect(e.code).toBe('RATE_LIMITED')
    expect(e.message).toMatch(/15 minute/)
  })
  test('403 and 5xx get friendly text, no server internals', () => {
    expect(normalizeError(403, { error: { message: 'Forbidden' } }).message).toMatch(/role does not allow/)
    expect(normalizeError(500, { error: { message: 'select * from secret' } }).message).not.toMatch(/select/)
  })
  test('fieldErrorsFrom ignores junk', () => {
    expect(fieldErrorsFrom(undefined)).toEqual({})
    expect(fieldErrorsFrom('x')).toEqual({})
    expect(fieldErrorsFrom([{ path: '', message: 'a' }, null, { path: 'a', message: 'b' }, { path: 'a', message: 'c' }])).toEqual({ a: 'b' })
  })
})

describe('client', () => {
  let fetchMock
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); clearSession() })
  afterEach(() => { vi.unstubAllGlobals(); setUnauthorizedHandler(() => {}) })

  test('attaches the bearer token in a header, never in the URL', async () => {
    setSession({ token: 'tok123', admin: { id: '1', role: 'owner' } })
    fetchMock.mockResolvedValue(res(200, { ok: true }))
    await api.get('/admin/orders', { q: 'VG', page: 2, empty: '' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/admin/orders?q=VG&page=2')
    expect(url).not.toMatch(/tok123/)
    expect(init.headers.Authorization).toBe('Bearer tok123')
  })

  test('401 clears the session and calls the handler once', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    setSession({ token: 't', admin: { id: '1' } })
    fetchMock.mockResolvedValue(res(401, { error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' } }))
    await expect(api.get('/admin/dashboard')).rejects.toMatchObject({ status: 401 })
    expect(getSession()).toBeNull()
    expect(handler).toHaveBeenCalledWith('expired')
  })

  test('401 refreshes once, rotates the stored session, and retries the request', async () => {
    setSession({ token: 'old', admin: { id: '1', role: 'owner' } })
    fetchMock.mockImplementation((url, init) => {
      if (url === '/api/admin/orders' && init.headers.Authorization === 'Bearer old') return Promise.resolve(res(401, { error: { code: 'UNAUTHORIZED' } }))
      if (url === '/api/admin/auth/refresh') return Promise.resolve(res(200, { token: 'fresh', admin: { id: '1', role: 'owner' } }))
      if (url === '/api/admin/orders' && init.headers.Authorization === 'Bearer fresh') return Promise.resolve(res(200, { orders: [] }))
      throw new Error(`Unexpected request: ${url}`)
    })

    await expect(api.get('/admin/orders')).resolves.toEqual({ orders: [] })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(fetchMock.mock.calls[1][1].credentials).toBe('include')
    expect(fetchMock.mock.calls[1][1].headers['X-VG-Client']).toBe('admin')
    expect(getSession().token).toBe('fresh')
  })

  test('concurrent 401s share one refresh request', async () => {
    setSession({ token: 'old', admin: { id: '1', role: 'owner' } })
    fetchMock.mockImplementation((url, init) => {
      if (url === '/api/admin/auth/refresh') return Promise.resolve(res(200, { token: 'fresh', admin: { id: '1', role: 'owner' } }))
      if (url === '/api/admin/a' && init.headers.Authorization === 'Bearer old') return Promise.resolve(res(401, { error: { code: 'UNAUTHORIZED' } }))
      if (url === '/api/admin/b' && init.headers.Authorization === 'Bearer old') return Promise.resolve(res(401, { error: { code: 'UNAUTHORIZED' } }))
      if (url === '/api/admin/a' || url === '/api/admin/b') return Promise.resolve(res(200, {}))
      throw new Error(`Unexpected request: ${url}`)
    })

    await Promise.all([api.get('/admin/a'), api.get('/admin/b')])
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/admin/auth/refresh')).toHaveLength(1)
  })

  test('wrong login / wrong current password do NOT log the user out', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    setSession({ token: 't', admin: { id: '1' } })
    fetchMock.mockResolvedValue(res(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Current password is incorrect' } }))
    await expect(api.post('/admin/auth/change-password', {})).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })
    expect(getSession()).not.toBeNull()
    expect(handler).not.toHaveBeenCalled()
  })

  test('network failure becomes a friendly NETWORK error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(api.get('/x')).rejects.toMatchObject({ code: 'NETWORK', status: 0 })
  })

  test('JSON body and 429', async () => {
    fetchMock.mockResolvedValue(res(429, { error: { code: 'RATE_LIMITED' } }, { 'retry-after': '30' }))
    await expect(api.post('/admin/auth/login', { email: 'a', password: 'b' })).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' })
    expect(fetchMock.mock.calls[0][1].body).toBe('{"email":"a","password":"b"}')
  })
})

describe('unique conflicts', () => {
  test('maps the constraint to the field', () => {
    const mk = (constraint) => new ApiError({ status: 409, code: 'CONFLICT', details: { constraint } })
    expect(uniqueFieldErrors(mk('products_sku_key'))).toEqual({ sku: expect.stringMatching(/SKU is already in use/) })
    expect(uniqueFieldErrors(mk('products_slug_key'))).toHaveProperty('slug')
    expect(uniqueFieldErrors(mk('coupons_code_uq'))).toHaveProperty('code')
    expect(uniqueFieldErrors(mk('other'))).toEqual({})
    expect(uniqueFieldErrors(new ApiError({ status: 400, code: 'X' }))).toEqual({})
  })
})

describe('imageSrc', () => {
  test('only http(s) and root-relative paths are rendered', () => {
    expect(imageSrc('https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg')
    expect(imageSrc('/uploads/x.png')).toBe('/uploads/x.png')
    expect(imageSrc('javascript:alert(1)')).toBe('')
    expect(imageSrc('//evil.example/x.png')).toBe('')
    expect(imageSrc('data:image/svg+xml,<svg/>')).toBe('')
    expect(imageSrc(null)).toBe('')
  })
})
