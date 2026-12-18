// Customer screens: labels and rules (pure, unit tested). The API stays the authority for every action.
import { titleCase } from './format.js'

export const CUSTOMER_STATUS = {
  guest: { tone: 'neutral', label: 'Guest' },
  active: { tone: 'ok', label: 'Active account' },
  deactivated: { tone: 'warn', label: 'Deactivated' },
  anonymised: { tone: 'neutral', label: 'Erased' },
}
export const statusInfo = (s) => CUSTOMER_STATUS[s] || { tone: 'neutral', label: titleCase(s) }

export const CUSTOMER_TYPES = [
  { value: 'all', label: 'Everyone' },
  { value: 'registered', label: 'Has an account' },
  { value: 'guest', label: 'Guest checkout only' },
]
export const CUSTOMER_STATUSES = [
  { value: 'active', label: 'Active account' },
  { value: 'deactivated', label: 'Deactivated' },
  { value: 'guest', label: 'Guest' },
  { value: 'anonymised', label: 'Erased' },
]
export const CUSTOMER_SORTS = [
  { value: 'recent', label: 'Newest first' },
  { value: 'orders', label: 'Most orders' },
  { value: 'value', label: 'Highest spend' },
  { value: 'name', label: 'Name A-Z' },
]

/** "9876543210" -> "98765 43210"; erased placeholders and junk -> "". */
export function displayPhone(p) {
  const s = String(p ?? '')
  return /^\d{10}$/.test(s) ? `${s.slice(0, 5)} ${s.slice(5)}` : ''
}

/** Orders still in progress. The API refuses to erase a customer who has any. */
export const OPEN_ORDER_STATUSES = ['pending_payment', 'confirmed', 'processing', 'packed', 'out_for_delivery']
export const openOrders = (list) => (Array.isArray(list) ? list.filter((o) => OPEN_ORDER_STATUSES.includes(o.status)) : [])

/** Which account actions to offer for this customer and admin role (owner > admin > staff). */
export function customerActions(c, role) {
  const write = role === 'owner' || role === 'admin'
  const status = c?.status
  return {
    deactivate: write && status === 'active',
    reactivate: write && status === 'deactivated',
    erase: role === 'owner' && !!status && status !== 'anonymised',
  }
}

/** Login methods with their verified state, from the detail's identities (falls back to the list row's summary). */
export function loginMethods(c) {
  if (!c) return []
  if (Array.isArray(c.identities) && c.identities.length) {
    return c.identities.map((i) => ({
      kind: i.kind,
      label: i.kind === 'email' ? 'Email and password' : i.kind === 'phone' ? 'Mobile number with one-time code' : i.kind === 'google' ? 'Google account' : titleCase(i.kind),
      identifier: i.identifier,
      verified: !!i.verified,
      locked: !!i.locked,
    }))
  }
  const out = []
  if (c.login?.password) out.push({ kind: 'email', label: 'Email and password', identifier: c.email, verified: !!c.login.emailVerified, locked: false })
  if (c.login?.google) out.push({ kind: 'google', label: 'Google account', identifier: c.email, verified: true, locked: false })
  if (c.login?.phoneVerified) out.push({ kind: 'phone', label: 'Mobile number with one-time code', identifier: c.phone, verified: true, locked: false })
  return out
}

export const EVENT_LABEL = {
  register: 'Created an account',
  login_success: 'Signed in',
  login_failed: 'Failed sign-in attempt',
  login_locked: 'Sign-in locked after failed attempts',
  logout: 'Signed out',
  logout_all: 'Signed out on every device',
  refresh_reuse_detected: 'Suspicious session reuse was blocked',
  otp_requested: 'Asked for a one-time code',
  otp_verified: 'Entered a correct one-time code',
  otp_failed: 'Entered a wrong one-time code',
  phone_verified: 'Verified the mobile number',
  password_changed: 'Changed the password',
  password_reset_requested: 'Asked to reset the password',
  password_reset_completed: 'Reset the password',
  orders_claimed: 'Linked earlier guest orders to the account',
  deactivated: 'Account deactivated by the shop',
  reactivated: 'Account reactivated by the shop',
  anonymised: 'Personal data erased by the shop',
}
export const eventLabel = (e) => EVENT_LABEL[e] || titleCase(e)
export const isWarningEvent = (e) => ['login_failed', 'login_locked', 'refresh_reuse_detected', 'otp_failed'].includes(e)

/** The erase dialog only unlocks when the admin types this word exactly. */
export const ERASE_WORD = 'ERASE'
export const eraseReady = (typed) => String(typed ?? '').trim() === ERASE_WORD

/** A friendly message for the erase / deactivate errors the API can return. */
export function customerErrorMessage(err) {
  if (!err) return ''
  if (err.status === 409 && /OPEN_ORDERS|open order/i.test(`${err.code} ${err.message}`)) return 'This customer still has orders in progress. Deliver, cancel or refund them first, then erase the customer.'
  if (err.code === 'CUSTOMER_ERASED') return 'This customer has already been erased.'
  if (err.code === 'NOT_REGISTERED') return 'This customer only checked out as a guest, so there is no account to deactivate.'
  if (err.status === 404 && /erase/i.test(err.path || '')) return 'Erasing customers is not available on this server yet.'
  return err.message
}
