// Combo pricing preview. The server is the authority (POST /combos/{slug}/quote); this mirrors its formula
// (final = base + sum((chosen - default) x slot qty)) so drafts and unsaved combos can still be previewed.
const r2 = (n) => Math.round(n * 100) / 100

/**
 * form: { basePrice, mrp, slots: [{ key, label, defaultProductId, qty, options }] } (numbers or numeric strings)
 * picks: { [slotKey]: productId }  (omitted = default)
 * priceOf: (productId) => number | undefined
 */
export function computeComboQuote(form, picks, priceOf) {
  const base = Number(form.basePrice) || 0
  const mrp = Number(form.mrp) || 0
  const lines = form.slots.map((s) => {
    const qty = Math.max(1, Number(s.qty) || 1)
    const chosenId = picks[s.key] && s.options.includes(picks[s.key]) ? picks[s.key] : s.defaultProductId
    const defPrice = priceOf(s.defaultProductId)
    const chosenPrice = priceOf(chosenId)
    const known = defPrice !== undefined && chosenPrice !== undefined
    const delta = known ? r2((chosenPrice - defPrice) * qty) : 0
    return { key: s.key, label: s.label, qty, defaultId: s.defaultProductId, chosenId, defaultPrice: defPrice, chosenPrice, delta, changed: chosenId !== s.defaultProductId, known }
  })
  const delta = r2(lines.reduce((t, l) => t + l.delta, 0))
  return { lines, originalPrice: r2(base), delta, finalPrice: r2(base + delta), mrp: r2(mrp + delta), saving: r2(mrp - base), complete: lines.every((l) => l.known) }
}

/** Server quote (public API shape) -> same shape as computeComboQuote, keyed by slot id. */
export function fromServerQuote(q) {
  return {
    lines: q.lines.map((l) => ({ key: l.slotId, label: l.label, qty: l.qty, defaultId: l.default.id, chosenId: l.chosen.id, defaultPrice: l.default.price, chosenPrice: l.chosen.price, delta: l.delta, changed: l.changed, known: true })),
    originalPrice: q.originalPrice, delta: q.delta, finalPrice: q.finalPrice, mrp: q.mrp, saving: q.saving, complete: true,
  }
}

/** Problems that make a combo unsaveable, as { 'slots.0.options': msg }. Complements validators.validateCombo with product state checks. */
export function comboProductIssues(form, productOf) {
  const out = {}
  form.slots.forEach((s, i) => {
    for (const id of new Set([s.defaultProductId, ...s.options].filter(Boolean))) {
      const p = productOf(id)
      if (p?.status === 'archived') out[`slots.${i}`] = `“${p.name}” is archived and cannot be used`
      else if (form.status === 'active' && p && p.status !== 'active') out[`slots.${i}`] = `“${p.name}” is not active; an active combo can only use active products`
    }
  })
  return out
}
