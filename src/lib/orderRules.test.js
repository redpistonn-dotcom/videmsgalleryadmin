import { describe, expect, test } from 'vitest'
import { consequenceText, isTerminal, nextActions, ORDER_STATUSES, TRANSITIONS } from './orderRules.js'

describe('order transitions', () => {
  test('every status has a rule and only known targets', () => {
    for (const s of ORDER_STATUSES) {
      expect(TRANSITIONS[s]).toBeDefined()
      for (const t of TRANSITIONS[s]) expect(ORDER_STATUSES).toContain(t)
    }
  })
  test('illegal moves are never offered', () => {
    expect(nextActions('pending_payment')).toEqual(['confirmed', 'cancelled'])
    expect(nextActions('confirmed')).not.toContain('delivered')
    expect(nextActions('processing')).not.toContain('pending_payment')
    expect(nextActions('delivered')).toEqual(['refunded'])
    expect(nextActions('cancelled')).toEqual([])
    expect(nextActions('refunded')).toEqual([])
  })
  test('the server list wins, unknown statuses are dropped, destructive ones go last', () => {
    expect(nextActions('packed', ['cancelled', 'out_for_delivery'])).toEqual(['out_for_delivery', 'cancelled'])
    expect(nextActions('packed', ['bogus', 'out_for_delivery'])).toEqual(['out_for_delivery'])
    expect(nextActions('packed', [])).toEqual([])
  })
  test('terminal states', () => {
    expect(isTerminal('cancelled')).toBe(true)
    expect(isTerminal('delivered')).toBe(false)
  })
  test('cancel text explains stock', () => {
    expect(consequenceText('pending_payment', 'cancelled')).toMatch(/released/)
    expect(consequenceText('packed', 'cancelled')).toMatch(/returned to on-hand/)
    expect(consequenceText('delivered', 'refunded')).toMatch(/not returned automatically/)
  })
})
