import { describe, expect, test } from 'vitest'
// Only the pure helper is imported from the JSX module via a dynamic import so the node test env needs no DOM.
describe('resultingStock', () => {
  test('delta adds, set replaces, junk is null', async () => {
    const { resultingStock } = await import('./Stock.jsx')
    expect(resultingStock({ mode: 'delta', value: '5', onHand: 10 })).toBe(15)
    expect(resultingStock({ mode: 'delta', value: '-3', onHand: 10 })).toBe(7)
    expect(resultingStock({ mode: 'set', value: '4', onHand: 10 })).toBe(4)
    expect(resultingStock({ mode: 'set', value: 'abc', onHand: 10 })).toBeNull()
  })
})
