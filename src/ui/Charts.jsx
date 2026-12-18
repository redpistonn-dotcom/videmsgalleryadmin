// Lightweight accessible SVG charts. Each chart has a text summary (role="img" + aria-label) and a "View as table" alternative.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { addDays, formatINR, formatINRCompact, formatNumber, formatShortDate } from '../lib/format.js'
import { Button } from './index.jsx'

/** Fill missing days with zeros so the axis is continuous (day granularity only). */
export function fillDays(items, from, to) {
  const m = new Map(items.map((i) => [String(i.period).slice(0, 10), i]))
  const out = []
  for (let d = from, n = 0; d <= to && n < 400; d = addDays(d, 1), n++) out.push(m.get(d) || { period: d, orders: 0, revenue: 0 })
  return out
}

/** Round a max value up to a "nice" tick ceiling. */
export function niceMax(v) {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

export function SalesChart({ items, height = 240, granularity = 'day', title = 'Revenue over time' }) {
  const [active, setActive] = useState(null)
  const [asTable, setAsTable] = useState(false)
  const tid = useId()
  const wrap = useRef(null)
  const [W, setW] = useState(720)
  useEffect(() => {
    const el = wrap.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([e]) => { const w = Math.floor(e.contentRect.width); if (w > 0) setW(Math.max(260, Math.min(w, 1400))) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const H = height
  const m = { l: W < 420 ? 46 : 56, r: 8, t: 12, b: 28 }
  const iw = W - m.l - m.r
  const ih = H - m.t - m.b
  const max = niceMax(Math.max(0, ...items.map((i) => i.revenue)))
  const step = iw / Math.max(items.length, 1)
  const bw = Math.max(2, Math.min(36, step * 0.68))
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max)
  const labelEvery = Math.max(1, Math.ceil(items.length / Math.max(2, Math.floor(iw / 70))))
  const total = items.reduce((s, i) => s + i.revenue, 0)
  const orders = items.reduce((s, i) => s + i.orders, 0)
  const label = (i) => (granularity === 'month' ? String(i.period).slice(0, 7) : formatShortDate(i.period))
  const summary = `${title}: ${formatINR(total)} from ${formatNumber(orders)} orders across ${items.length} ${granularity === 'day' ? 'days' : `${granularity}s`}.`
  const act = active !== null ? items[active] : null

  if (asTable) {
    return (
      <div>
        <div className="table-wrap" style={{ maxHeight: 320, overflow: 'auto' }}>
          <table className="data">
            <caption className="sr-only">{summary}</caption>
            <thead><tr><th scope="col">Period</th><th scope="col" className="num">Orders</th><th scope="col" className="num">Revenue</th></tr></thead>
            <tbody>{items.map((i) => <tr key={i.period}><td data-label="Period">{label(i)}</td><td data-label="Orders" className="num">{formatNumber(i.orders)}</td><td data-label="Revenue" className="num">{formatINR(i.revenue)}</td></tr>)}</tbody>
          </table>
        </div>
        <div style={{ marginTop: 8 }}><Button size="sm" onClick={() => setAsTable(false)}>View as chart</Button></div>
      </div>
    )
  }
  return (
    <div ref={wrap}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={tid} preserveAspectRatio="xMidYMid meet">
        <title id={tid}>{summary}</title>
        {ticks.map((t) => {
          const y = m.t + ih - (t / max) * ih
          return <g key={t}><line className="gridline" x1={m.l} x2={W - m.r} y1={y} y2={y} /><text x={m.l - 8} y={y + 4} textAnchor="end">{formatINRCompact(t)}</text></g>
        })}
        {items.map((i, idx) => {
          const h = (i.revenue / max) * ih
          const x = m.l + idx * step + (step - bw) / 2
          return (
            <g key={i.period}>
              <rect className={`bar${active === idx ? ' active' : ''}`} x={x} y={m.t + ih - Math.max(h, i.revenue > 0 ? 2 : 0)} width={bw} height={Math.max(h, i.revenue > 0 ? 2 : 0)} rx="3" tabIndex={0} aria-label={`${label(i)}: ${formatINR(i.revenue)}, ${i.orders} orders`}
                onMouseEnter={() => setActive(idx)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(idx)} onBlur={() => setActive(null)} />
              {idx % labelEvery === 0 ? <text x={x + bw / 2} y={H - 8} textAnchor="middle">{label(i)}</text> : null}
            </g>
          )
        })}
      </svg>
      <div className="chart-tip" aria-live="polite">{act ? <><b>{label(act)}</b> · {formatINR(act.revenue)} · {formatNumber(act.orders)} order{act.orders === 1 ? '' : 's'}</> : <span className="muted">Hover or focus a bar for details. Total {formatINR(total)} · {formatNumber(orders)} orders.</span>}</div>
      <div style={{ marginTop: 8 }}><Button size="sm" onClick={() => setAsTable(true)}>View as table</Button></div>
    </div>
  )
}

/** Horizontal bars: rows = [{ label, value, sub? }] */
export function HBars({ rows, format = formatNumber, empty }) {
  const max = useMemo(() => Math.max(1, ...rows.map((r) => r.value)), [rows])
  if (!rows.length) return empty || null
  return (
    <ol aria-label="Ranked list">
      {rows.map((r, i) => (
        <li className="hbar" key={`${r.label}-${i}`}>
          <span className="truncate" title={r.label}><b>{r.label}</b>{r.sub ? <span className="muted"> · {r.sub}</span> : null}</span>
          <span className="track" role="presentation"><i style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="mono"><b>{format(r.value)}</b></span>
        </li>
      ))}
    </ol>
  )
}
