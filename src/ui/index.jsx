// A small, consistent component library (no UI kit). Everything here is keyboard accessible and labelled.
import { Children, cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useBlocker } from 'react-router-dom'
import { STATUS_LABEL, PAYMENT_LABEL } from '../lib/orderRules.js'
import { Icon } from './icons.jsx'

export { Icon }
const cx = (...a) => a.filter(Boolean).join(' ')

/* ───────── Buttons ───────── */
export function Button({ variant = 'secondary', size, loading = false, icon, children, className, type = 'button', disabled, ...rest }) {
  return (
    <button type={type} className={cx('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', loading && 'loading', className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <span className="spinner" aria-hidden="true" /> : icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  )
}
export function LinkButton({ to, variant = 'secondary', size, icon, children, className, ...rest }) {
  return (
    <Link to={to} className={cx('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', className)} {...rest}>
      {icon ? <Icon name={icon} /> : null}
      {children}
    </Link>
  )
}
export function IconButton({ label, icon, danger, className, type = 'button', ...rest }) {
  return (
    <button type={type} className={cx('iconbtn', danger && 'danger', className)} aria-label={label} title={label} {...rest}>
      <Icon name={icon} />
    </button>
  )
}

/* ───────── Form fields ───────── */
/** Wraps one control: label, hint and inline error wired up with ids/aria. */
export function Field({ label, hint, error, required, children, className }) {
  const id = useId()
  const hintId = hint ? `${id}-h` : null
  const errId = error ? `${id}-e` : null
  const child = Children.only(children)
  const control = isValidElement(child)
    ? cloneElement(child, { id, 'aria-invalid': error ? 'true' : undefined, 'aria-describedby': [hintId, errId].filter(Boolean).join(' ') || undefined, required: undefined })
    : child
  return (
    <div className={cx('field', className)}>
      <label htmlFor={id}>{label}{required ? <span className="req" aria-hidden="true"> *</span> : null}{required ? <span className="sr-only"> (required)</span> : null}</label>
      {control}
      {hint ? <div className="hint" id={hintId}>{hint}</div> : null}
      {error ? <div className="err" id={errId} role="alert"><Icon name="alert" size={16} />{error}</div> : null}
    </div>
  )
}
export const Input = ({ className, ...p }) => <input className={cx('input', className)} {...p} />
export const Textarea = ({ className, ...p }) => <textarea className={cx('textarea', className)} {...p} />
export function Select({ options, children, className, placeholder, ...p }) {
  return (
    <select className={cx('select', className)} {...p}>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {options ? options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>) : children}
    </select>
  )
}
/** Rupee input (text + decimal keypad). Value is kept as the typed string; parse with parseMoney(). */
export function MoneyInput({ className, ...p }) {
  return (
    <div className="input-group">
      <span className="prefix" aria-hidden="true">₹</span>
      <input className={cx('input', className)} inputMode="decimal" autoComplete="off" {...p} />
    </div>
  )
}
export function PercentInput({ className, ...p }) {
  return (
    <div className="input-group suffix">
      <input className={cx('input', className)} inputMode="numeric" autoComplete="off" {...p} />
      <span className="prefix" aria-hidden="true">%</span>
    </div>
  )
}
export function Check({ label, description, className, ...p }) {
  return (
    <label className={cx('check', className)}>
      <input type="checkbox" {...p} />
      <span className="t">{label}{description ? <span className="d">{description}</span> : null}</span>
    </label>
  )
}
export function Switch({ label, checked, onChange, disabled, ...p }) {
  return (
    <label className="switch">
      <span className="switch-wrap">
        <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} {...p} />
        <span className="track" aria-hidden="true" />
      </span>
      {label ? <span className="t">{label}</span> : null}
    </label>
  )
}

/* ───────── Chips ───────── */
export function StatusChip({ status }) {
  return <span className={`chip s-${status}`}>{STATUS_LABEL[status] || status}</span>
}
export function PayChip({ status }) {
  return <span className={`chip pay-${status}`}>{PAYMENT_LABEL[status] || status}</span>
}
export function Chip({ tone = 'neutral', dot = true, children }) {
  return <span className={cx('chip', `tone-${tone}`, !dot && 'nodot')}>{children}</span>
}

/* ───────── Overlays ───────── */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const overlayStack = [] // only the top-most overlay reacts to Escape / Tab

function useOverlay(open, onClose, dismissible = true) {
  const ref = useRef(null)
  const cb = useRef({ onClose, dismissible })
  cb.current = { onClose, dismissible }
  useEffect(() => {
    if (!open) return undefined
    const token = {}
    overlayStack.push(token)
    const prev = document.activeElement
    const root = ref.current
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const first = root?.querySelector('[data-autofocus]') || root?.querySelector(FOCUSABLE)
    ;(first || root)?.focus()
    const onKey = (e) => {
      if (overlayStack[overlayStack.length - 1] !== token) return
      if (e.key === 'Escape' && cb.current.dismissible) { e.stopPropagation(); cb.current.onClose?.() }
      if (e.key !== 'Tab' || !root) return
      const items = [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement)
      if (!items.length) { e.preventDefault(); return }
      const a = items[0]
      const z = items[items.length - 1]
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      overlayStack.splice(overlayStack.indexOf(token), 1)
      document.body.style.overflow = prevOverflow
      if (prev instanceof HTMLElement && document.contains(prev)) prev.focus()
    }
  }, [open])
  return ref
}

export function Modal({ open, onClose, title, children, footer, wide, dismissible = true, description }) {
  const ref = useOverlay(open, onClose, dismissible)
  const tid = useId()
  const did = useId()
  if (!open) return null
  return createPortal(
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && dismissible) onClose?.() }}>
      <div ref={ref} className={cx('modal', wide && 'wide')} role="dialog" aria-modal="true" aria-labelledby={tid} aria-describedby={description ? did : undefined} tabIndex={-1}>
        <div className="modal-head">
          <h2 id={tid}>{title}</h2>
          {dismissible ? <IconButton label="Close" icon="close" onClick={onClose} /> : null}
        </div>
        <div className="modal-body">
          {description ? <p id={did} className="muted" style={{ marginBottom: 12 }}>{description}</p> : null}
          {children}
        </div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  )
}

export function Drawer({ open, onClose, title, children, footer }) {
  const ref = useOverlay(open, onClose)
  const tid = useId()
  if (!open) return null
  return createPortal(
    <div className="overlay drawer-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
      <div ref={ref} className="drawer" role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}>
        <div className="modal-head">
          <h2 id={tid}>{title}</h2>
          <IconButton label="Close" icon="close" onClick={onClose} />
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({ open, title, children, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger, busy, onConfirm, onCancel }) {
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onCancel}
      dismissible={!busy}
      title={title}
      footer={
        <>
          <Button onClick={onCancel} disabled={busy} data-autofocus>{cancelLabel}</Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      <div className="stack" style={{ gap: 10 }}>{children}</div>
    </Modal>
  )
}

/** Asks before leaving a form with unsaved edits (route change via react-router; tab close via beforeunload). */
export function UnsavedGuard({ dirty }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (!dirty) return undefined
    const h = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])
  return (
    <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" confirmLabel="Discard changes" danger onConfirm={() => blocker.proceed?.()} onCancel={() => blocker.reset?.()}>
      <p>You have unsaved changes on this page. If you leave now they will be lost.</p>
    </ConfirmDialog>
  )
}

/* ───────── Toasts ───────── */
const ToastCtx = createContext(null)
export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const seq = useRef(0)
  const remove = useCallback((id) => setItems((l) => l.filter((t) => t.id !== id)), [])
  const push = useCallback((type, message, opts = {}) => {
    const id = ++seq.current
    setItems((l) => [...l.slice(-3), { id, type, message, action: opts.action }])
    setTimeout(() => remove(id), type === 'error' ? 9000 : 5000)
  }, [remove])
  const api = useMemo(() => ({ success: (m, o) => push('success', m, o), error: (m, o) => push('error', m, o), info: (m, o) => push('info', m, o) }), [push])
  return (
    <ToastCtx.Provider value={api}>
      {children}
      {createPortal(
        <div className="toasts" aria-live="polite" aria-atomic="false">
          {items.map((t) => (
            <div key={t.id} className={cx('toast', t.type)} role={t.type === 'error' ? 'alert' : 'status'}>
              <span className="msg">{t.message}</span>
              {t.action ? <button type="button" onClick={() => { t.action.onClick(); remove(t.id) }}>{t.action.label}</button> : null}
              <button type="button" aria-label="Dismiss notification" onClick={() => remove(t.id)}>×</button>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

/* ───────── Layout bits ───────── */
export function PageHeader({ title, subtitle, actions, back }) {
  return (
    <div className="page-head">
      <div>
        {back ? <Link className="back-link" to={back.to}><Icon name="arrowLeft" size={16} />{back.label}</Link> : null}
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </div>
  )
}
export const Card = ({ title, actions, children, className, pad = true, ...p }) => (
  <section className={cx('card', className)} {...p}>
    {title ? <div className="card-head"><h2>{title}</h2>{actions}</div> : null}
    {pad ? <div className={title ? 'card-body' : 'card-pad'}>{children}</div> : children}
  </section>
)
export function Stat({ label, value, hint, to, tone, accent }) {
  return (
    <div className={cx('card', 'stat', tone === 'warn' && 'warn', accent && 'accent')}>
      <span className="label">{label}</span>
      <span className="value">{to ? <Link className="value-link" to={to}>{value}</Link> : value}</span>
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  )
}
export function EmptyState({ icon = 'package', title, children, action }) {
  return (
    <div className="empty">
      <div className="ico"><Icon name={icon} /></div>
      <h3>{title}</h3>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  )
}
export function ErrorState({ error, onRetry, title = 'Could not load this' }) {
  const forbidden = error?.status === 403
  return (
    <div className="empty" role="alert">
      <div className="ico" style={{ color: 'var(--err)' }}><Icon name={forbidden ? 'lock' : 'alert'} /></div>
      <h3>{forbidden ? 'Not available for your role' : title}</h3>
      <p>{error?.message || 'Something went wrong.'}</p>
      {onRetry && !forbidden ? <Button icon="refresh" onClick={onRetry}>Try again</Button> : null}
    </div>
  )
}
export function Skeleton({ lines = 3, style }) {
  return (
    <div className="stack" style={{ gap: 10, ...style }} aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => <div key={i} className="skeleton" style={{ width: `${100 - (i % 3) * 18}%`, height: 14 }} />)}
    </div>
  )
}
export function LoadingBlock({ label = 'Loading…', lines = 4 }) {
  return <div role="status" aria-label={label} style={{ padding: 4 }}><span className="sr-only">{label}</span><Skeleton lines={lines} /></div>
}

/* ───────── Tabs ───────── */
export function Tabs({ tabs, value, onChange, label = 'Sections' }) {
  const refs = useRef({})
  // on a phone the tab strip scrolls sideways: keep the active tab in view (also when opened via ?tab=)
  useEffect(() => { refs.current[value]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) }, [value])
  const onKey = (e, i) => {
    let n = null
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length
    if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length
    if (e.key === 'Home') n = 0
    if (e.key === 'End') n = tabs.length - 1
    if (n !== null) { e.preventDefault(); onChange(tabs[n].id); refs.current[tabs[n].id]?.focus() }
  }
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button key={t.id} ref={(el) => { refs.current[t.id] = el }} type="button" role="tab" id={`tab-${t.id}`} aria-selected={value === t.id} aria-controls={`panel-${t.id}`} tabIndex={value === t.id ? 0 : -1} className="tab" onClick={() => onChange(t.id)} onKeyDown={(e) => onKey(e, i)}>
          {t.label}{t.invalid ? <><span className="dot" aria-hidden="true" /><span className="sr-only"> (has errors)</span></> : null}
        </button>
      ))}
    </div>
  )
}
export const TabPanel = ({ id, value, children }) => (value === id ? <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} tabIndex={-1}>{children}</div> : null)

/* ───────── Table ───────── */
/**
 * columns: [{ key, header, cell?(row), num?, label? (mobile card label), sortKey? }]
 * On narrow screens rows become stacked cards (CSS reads each cell's data-label).
 */
export function DataTable({ columns, rows, rowKey = (r) => r.id, loading, error, onRetry, empty, onRowClick, sort, onSort, caption, skeletonRows = 6 }) {
  if (error) return <ErrorState error={error} onRetry={onRetry} />
  if (loading && !rows?.length) {
    return (
      <div role="status" aria-label="Loading">
        <span className="sr-only">Loading…</span>
        {Array.from({ length: skeletonRows }, (_, i) => <div className="sk-row" key={i} aria-hidden="true">{columns.slice(0, 5).map((c) => <div key={c.key} className="skeleton" />)}</div>)}
      </div>
    )
  }
  if (!rows?.length) return empty || <EmptyState title="Nothing here yet" />
  return (
    <div className="table-wrap" aria-busy={loading || undefined} style={loading ? { opacity: 0.6 } : undefined}>
      <table className="data">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cx(c.num && 'num', c.className)} aria-sort={sort && c.sortKey && sort.key === c.sortKey ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                {c.sortKey && onSort ? (
                  <button type="button" className="sort-btn" onClick={() => onSort(c.sortKey)}>{c.header}{sort?.key === c.sortKey ? <Icon name={sort.dir === 'asc' ? 'arrowUp' : 'arrowDown'} size={14} /> : null}</button>
                ) : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} className={onRowClick ? 'clickable' : undefined} onClick={onRowClick ? (e) => { if (!e.target.closest('a,button,input,select,label')) onRowClick(r) } : undefined}>
              {columns.map((c) => (
                <td key={c.key} data-label={c.label ?? (typeof c.header === 'string' ? c.header : '')} className={cx(c.num && 'num', c.className)}>{c.cell ? c.cell(r) : r[c.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Pagination({ page, totalPages, total, limit, onPage, noun = 'items' }) {
  if (!total) return null
  const from = (page - 1) * limit + 1
  const to = Math.min(total, page * limit)
  return (
    <nav className="pager" aria-label="Pagination">
      <span aria-live="polite">{from}–{to} of {total.toLocaleString('en-IN')} {noun}</span>
      <div className="btns">
        <Button size="sm" icon="chevronLeft" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">Prev</Button>
        <span className="cur">Page {page} / {totalPages}</span>
        <Button size="sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)} aria-label="Next page">Next<Icon name="chevronRight" /></Button>
      </div>
    </nav>
  )
}

export function SearchBox({ label = 'Search', value, onChange, placeholder }) {
  const id = useId()
  return (
    <div className="field search">
      <label className="sr-only" htmlFor={id}>{label}</label>
      <div className="searchbox">
        <Icon name="search" />
        <input id={id} className="input" type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder || `${label}…`} autoComplete="off" />
      </div>
    </div>
  )
}

export function Thumb({ src, alt = '' }) {
  const [bad, setBad] = useState(false)
  if (!src || bad) return <span className="thumb ph" aria-hidden="true"><Icon name="image" /></span>
  return <img className="thumb" src={src} alt={alt} loading="lazy" onError={() => setBad(true)} referrerPolicy="no-referrer" />
}
