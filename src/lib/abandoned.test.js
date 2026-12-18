import { describe, expect, it } from 'vitest'
import { callScript, linesText, promoBlock, sendSummary, telLink, whatsappLink } from './abandoned.js'

const NOW = Date.parse('2026-12-18T10:00:00Z')
const cust = (over = {}) => ({ customer: { name: 'Asha Rao', phone: '9876543210', email: 'a@b.co', marketingOptIn: true, ...over }, lastPromo: null })

describe('promoBlock mirrors the server rules', () => {
  it('lets an opted-in customer with an email through', () => expect(promoBlock(cust(), 3, NOW)).toBeNull())
  it('blocks anonymous carts, missing email and missing consent, in that order', () => {
    expect(promoBlock({ customer: null }, 3, NOW)).toBe('no_account')
    expect(promoBlock(cust({ email: null }), 3, NOW)).toBe('no_email')
    expect(promoBlock(cust({ marketingOptIn: false }), 3, NOW)).toBe('no_consent')
  })
  it('blocks a customer mailed inside the cool-down, but not one mailed before it or whose send failed', () => {
    const at = (h) => new Date(NOW - h * 3_600_000).toISOString()
    expect(promoBlock({ ...cust(), lastPromo: { status: 'sent', at: at(24) } }, 3, NOW)).toBe('recently_contacted')
    expect(promoBlock({ ...cust(), lastPromo: { status: 'sent', at: at(80) } }, 3, NOW)).toBeNull()
    expect(promoBlock({ ...cust(), lastPromo: { status: 'failed', at: at(1) } }, 3, NOW)).toBeNull()
  })
})

describe('contact helpers', () => {
  it('builds tel and WhatsApp links from a 10-digit number, and none from a bad one', () => {
    expect(telLink('9876543210')).toBe('tel:+919876543210')
    expect(telLink('98765')).toBeNull()
    const item = { ...cust(), lines: [{ name: 'Halo Lamp', qty: 2 }] }
    expect(whatsappLink(item)).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/)
    expect(decodeURIComponent(whatsappLink(item))).toContain('Hi Asha')
    expect(whatsappLink({ customer: null, lines: [] })).toBeNull()
  })
  it('summarises cart lines and the call script', () => {
    const lines = [{ name: 'Lamp', qty: 2 }, { name: 'Sofa', qty: 1 }, { name: 'Table', qty: 1 }, { name: 'Chair', qty: 4 }]
    expect(linesText(lines)).toBe('Lamp × 2, Sofa, Table and 1 more')
    expect(callScript({ customer: { name: 'Asha Rao' }, lines })).toContain('Lamp × 2, Sofa and 2 more')
  })
  it('words a send result', () => {
    expect(sendSummary({ sent: 2, failed: 0, skipped: 1 })).toBe('2 sent, 1 skipped')
    expect(sendSummary({ sent: 0, failed: 0, skipped: 0 })).toBe('Nothing was sent')
  })
})
