// The single API client. Every request goes through `request()`.
// Token handling: held in memory and mirrored to sessionStorage (cleared when the tab closes). It is only ever sent
// in the Authorization header: never in a URL, never logged.
const BASE = String(import.meta.env?.VITE_API_URL || '/api').replace(/\/+$/, '')
const SESSION_KEY = 'vg_admin_session'

let session = null // { token, admin }
let onUnauthorized = () => {}
const listeners = new Set()

function readStored() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const s = JSON.parse(raw)
    return s && typeof s.token === 'string' && s.admin ? s : null
  } catch {
    return null
  }
}
session = readStored()

export function getSession() { return session }
export function setSession(next) {
  session = next
  try {
    if (next) sessionStorage.setItem(SESSION_KEY, JSON.stringify(next))
    else sessionStorage.removeItem(SESSION_KEY)
  } catch { /* storage may be blocked: memory copy still works for this tab */ }
  listeners.forEach((l) => l(session))
}
export function clearSession() { setSession(null) }
export function subscribeSession(fn) { listeners.add(fn); return () => listeners.delete(fn) }
export function setUnauthorizedHandler(fn) { onUnauthorized = fn }

export class ApiError extends Error {
  constructor({ status = 0, code = 'ERROR', message = 'Something went wrong', details, retryAfter } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
    this.retryAfter = retryAfter
  }
  /** { "slots.0.options": "message" } from the API's `details: [{ path, message }]` list. */
  get fieldErrors() { return fieldErrorsFrom(this.details) }
}

export function fieldErrorsFrom(details) {
  const out = {}
  if (Array.isArray(details)) {
    for (const d of details) {
      if (d && typeof d === 'object' && typeof d.message === 'string') {
        const key = String(d.path ?? '').replace(/^(body|query|params)\./, '')
        if (key && !(key in out)) out[key] = d.message
      }
    }
  }
  return out
}

/** A 409 CONFLICT from a unique index -> { field: message } so it can be shown on the right input. */
export function uniqueFieldErrors(err) {
  if (!err || err.code !== 'CONFLICT') return {}
  const c = String(err.details?.constraint || '').toLowerCase()
  for (const [needle, label] of [['sku', 'SKU'], ['slug', 'slug'], ['code', 'code'], ['name', 'name']]) {
    if (c.includes(needle)) return { [needle]: `This ${label} is already in use. Choose a different one.` }
  }
  return {}
}

const AUTH_PATHS_WITH_OWN_401 = new Set(['/admin/auth/login', '/admin/auth/google', '/admin/auth/change-password', '/admin/auth/refresh', '/admin/auth/logout'])
const INVALID_CREDENTIAL_PATHS = new Set(['/admin/auth/login', '/admin/auth/google', '/admin/auth/change-password'])
const REFRESH_LOCK = 'vg-admin-auth-refresh'
let refreshInFlight = null

/** Turn any failure into an ApiError with a message that is safe to show. */
export function normalizeError(status, body, headers) {
  const e = body && typeof body === 'object' ? body.error : null
  const retryAfter = Number(headers?.get?.('retry-after')) || undefined
  let code = e?.code || `HTTP_${status}`
  let message = typeof e?.message === 'string' ? e.message : ''
  if (status === 429) {
    code = 'RATE_LIMITED'
    const wait = retryAfter ? (retryAfter >= 60 ? `${Math.ceil(retryAfter / 60)} minute(s)` : `${retryAfter} seconds`) : 'a little while'
    message = `Too many attempts. Please wait ${wait} and try again.`
  } else if (status === 403) {
    message = 'Your role does not allow this action.'
  } else if (status >= 500) {
    message = 'The server had a problem. Please try again in a moment.'
  } else if (!message) {
    message = 'The request could not be completed.'
  }
  return new ApiError({ status, code, message, details: e?.details, retryAfter })
}

function buildUrl(path, query) {
  const url = `${BASE}${path.startsWith('/') ? path : `/${path}`}`
  if (!query) return url
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '' || v === false) continue
    sp.append(k, String(v))
  }
  const qs = sp.toString()
  return qs ? `${url}?${qs}` : url
}

export async function request(method, path, options = {}) {
  const { query, body, form, signal, blob, auth = true, cookie = false, tokenOverride, skipRefresh = false } = options
  const headers = { Accept: blob ? '*/*' : 'application/json' }
  const token = auth ? tokenOverride || session?.token : null
  if (token) headers.Authorization = `Bearer ${token}`
  if (cookie) headers['X-VG-Client'] = 'admin'
  let payload
  if (form) payload = form // browser sets the multipart boundary
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body) }

  let res
  try {
    res = await fetch(buildUrl(path, query), { method, headers, body: payload, signal, credentials: cookie ? 'include' : 'same-origin' })
  } catch (e) {
    if (e?.name === 'AbortError') throw e
    throw new ApiError({ status: 0, code: 'NETWORK', message: 'Cannot reach the server. Check your connection and try again.' })
  }

  if (res.ok) {
    if (blob) return res.blob()
    if (res.status === 204) return null
    try { return await res.json() } catch { return null }
  }

  let data = null
  try { data = await res.json() } catch { /* non-JSON error body */ }
  const err = normalizeError(res.status, data, res.headers)
  if (err.status === 401 && token && !skipRefresh && !AUTH_PATHS_WITH_OWN_401.has(path)) {
    const refreshedToken = await refreshAccessToken()
    if (refreshedToken) return request(method, path, { ...options, tokenOverride: refreshedToken, skipRefresh: true })
  }
  handleUnauthorized(path, err)
  throw err
}

function handleUnauthorized(path, err) {
  if (err.status === 401 && !(INVALID_CREDENTIAL_PATHS.has(path) && err.code === 'INVALID_CREDENTIALS')) {
    const had = !!session
    clearSession()
    if (had) onUnauthorized('expired')
  }
}

function refreshAccessToken() {
  if (!refreshInFlight) {
    const run = async () => {
      try {
        const r = await request('POST', '/admin/auth/refresh', { body: {}, auth: false, cookie: true, skipRefresh: true })
        if (!r?.token || !r?.admin) throw new ApiError({ status: 500, code: 'INVALID_RESPONSE', message: 'The server returned an invalid session. Please sign in again.' })
        setSession({ token: r.token, admin: r.admin })
        return r.token
      } catch (err) {
        if (err.status === 401) {
          const had = !!session
          clearSession()
          if (had) onUnauthorized('expired')
          return null
        }
        throw err
      }
    }
    const locks = typeof navigator !== 'undefined' ? navigator.locks : null
    refreshInFlight = (locks ? locks.request(REFRESH_LOCK, run) : run()).finally(() => { refreshInFlight = null })
  }
  return refreshInFlight
}

export async function restoreSession() {
  if (session?.token) {
    const r = await api.get('/admin/auth/me')
    if (session) setSession({ ...session, admin: r.admin })
    return true
  }
  return !!(await refreshAccessToken())
}

/**
 * Multipart POST with upload progress (fetch cannot report upload progress, XMLHttpRequest can).
 * onProgress(fraction 0..1, loadedBytes, totalBytes). Same auth, error and 401 rules as request().
 */
export function uploadWithProgress(path, form, { query, onProgress, signal, XHR = globalThis.XMLHttpRequest } = {}) {
  const attempt = (tokenOverride, retried = false) => new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException('Aborted', 'AbortError')); return }
    const xhr = new XHR()
    const abort = () => xhr.abort()
    const done = () => signal?.removeEventListener?.('abort', abort)
    xhr.open('POST', buildUrl(path, query))
    xhr.setRequestHeader('Accept', 'application/json')
    if (tokenOverride || session?.token) xhr.setRequestHeader('Authorization', `Bearer ${tokenOverride || session.token}`)
    if (onProgress && xhr.upload) xhr.upload.onprogress = (e) => { if (e.lengthComputable && e.total) onProgress(Math.min(1, e.loaded / e.total), e.loaded, e.total) }
    signal?.addEventListener?.('abort', abort, { once: true })
    xhr.onload = () => {
      done()
      let data = null
      try { data = xhr.responseText ? JSON.parse(xhr.responseText) : null } catch { /* non-JSON body */ }
      if (xhr.status >= 200 && xhr.status < 300) { resolve(data); return }
      const err = normalizeError(xhr.status, data, { get: (k) => xhr.getResponseHeader(k) })
      if (err.status === 401 && !retried) {
        refreshAccessToken().then((token) => {
          if (token) attempt(token, true).then(resolve, reject)
          else { handleUnauthorized(path, err); reject(err) }
        }).catch(reject)
        return
      }
      handleUnauthorized(path, err)
      reject(err)
    }
    xhr.onerror = () => { done(); reject(new ApiError({ status: 0, code: 'NETWORK', message: 'The upload stopped: cannot reach the server. Check your connection and try again.' })) }
    xhr.onabort = () => { done(); reject(new DOMException('Aborted', 'AbortError')) }
    xhr.send(form)
  })
  return attempt()
}

export const api = {
  get: (path, query, opts) => request('GET', path, { query, ...opts }),
  post: (path, body, opts) => request('POST', path, { body, ...opts }),
  put: (path, body, opts) => request('PUT', path, { body, ...opts }),
  patch: (path, body, opts) => request('PATCH', path, { body, ...opts }),
  del: (path, opts) => request('DELETE', path, opts),
  upload: (path, form, opts) => request('POST', path, { form, ...opts }),
  blob: (path, query) => request('GET', path, { query, blob: true }),
}

/** Absolute origin of the API (for locally stored /uploads images when the admin is hosted elsewhere). */
export function apiOrigin() {
  try { return /^https?:/.test(BASE) ? new URL(BASE).origin : '' } catch { return '' }
}
/** Image URLs from the API are absolute (Supabase) or relative `/uploads/..`; only http(s)/relative are ever rendered. */
export function imageSrc(url) {
  if (!url || typeof url !== 'string') return ''
  if (/^https?:\/\//i.test(url)) return url
  if (url.startsWith('/') && !url.startsWith('//')) return `${apiOrigin()}${url}`
  return ''
}

export function saveBlob(blob, filename) {
  const a = document.createElement('a')
  const href = URL.createObjectURL(blob)
  a.href = href
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}
