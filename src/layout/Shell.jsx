import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth.jsx'
import { Icon, IconButton } from '../ui/index.jsx'

const NAV = [
  { title: 'Overview', items: [{ to: '/', label: 'Dashboard', icon: 'dashboard', end: true }, { to: '/analytics', label: 'Analytics', icon: 'chart' }] },
  { title: 'Sales', items: [{ to: '/orders', label: 'Orders', icon: 'orders' }, { to: '/coupons', label: 'Coupons', icon: 'coupon' }, { to: '/delivery', label: 'Delivery', icon: 'truck' }] },
  { title: 'Customers', items: [{ to: '/customers', label: 'Customers', icon: 'users' }, { to: '/abandoned-carts', label: 'Abandoned carts', icon: 'cart' }, { to: '/reviews', label: 'Reviews', icon: 'star' }, { to: '/newsletter', label: 'Newsletter', icon: 'mail' }] },
  { title: 'Catalogue', items: [{ to: '/products', label: 'Products', icon: 'products' }, { to: '/categories', label: 'Categories', icon: 'tag' }, { to: '/combos', label: 'Combos', icon: 'combo' }, { to: '/inventory', label: 'Inventory', icon: 'inventory' }] },
  { title: 'Tools', items: [{ to: '/import', label: 'Bulk import', icon: 'upload', need: 'import' }, { to: '/settings', label: 'Settings', icon: 'settings' }, { to: '/account', label: 'Account', icon: 'user' }] },
]

const TITLES = [['/orders', 'Orders'], ['/abandoned-carts', 'Abandoned carts'], ['/customers', 'Customers'], ['/reviews', 'Reviews'], ['/newsletter', 'Newsletter'], ['/products', 'Products'], ['/categories', 'Categories'], ['/combos', 'Combos'], ['/inventory', 'Inventory'], ['/coupons', 'Coupons'], ['/delivery', 'Delivery'], ['/settings', 'Settings'], ['/analytics', 'Analytics'], ['/import', 'Bulk import'], ['/account', 'Account']]

export function RequireAuth() {
  const { isAuthed, ready } = useAuth()
  const loc = useLocation()
  if (!ready) return <div className="login-page"><p role="status">Checking your admin session...</p></div>
  if (!isAuthed) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  return <Shell />
}

/** Signed-in pages without the admin chrome (the printable invoice). */
export function RequireAuthBare() {
  const { isAuthed, ready } = useAuth()
  const loc = useLocation()
  if (!ready) return <div className="login-page"><p role="status">Checking your admin session...</p></div>
  if (!isAuthed) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  return <Outlet />
}

function Shell() {
  const { admin, can, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => { setOpen(false) }, [loc.pathname])
  useEffect(() => {
    if (!open) return undefined
    const k = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [open])
  const title = loc.pathname === '/' ? 'Dashboard' : TITLES.find(([p]) => loc.pathname.startsWith(p))?.[1] || ''
  const initials = (admin?.name || admin?.email || '?').split(/\s+/).map((s) => s[0]).join('').slice(0, 2).toUpperCase()

  return (
    <div className={`app${open ? ' nav-open' : ''}`}>
      <a className="skip-link" href="#main">Skip to main content</a>
      <aside id="primary-nav" className="sidebar" aria-label="Primary">
        <Link to="/" className="brand" aria-label="Videm's Gallery admin, dashboard">
          <img src={`${import.meta.env.BASE_URL}logo-mark.png`} alt="" width="40" height="40" />
          <div><b>Videm's Gallery</b><span>Admin</span></div>
        </Link>
        <nav aria-label="Main">
          {NAV.map((g) => {
            const items = g.items.filter((i) => !i.need || can[i.need])
            return (
              <div className="nav-group" key={g.title}>
                <div className="nav-title">{g.title}</div>
                {items.map((i) => (
                  <NavLink key={i.to} to={i.to} end={i.end} className="nav-link" title={i.label}>
                    <Icon name={i.icon} /><span>{i.label}</span>
                  </NavLink>
                ))}
              </div>
            )
          })}
        </nav>
        <div className="sidebar-foot">
          <div className="me">
            <span className="avatar" aria-hidden="true">{initials}</span>
            <div style={{ minWidth: 0 }}>
              <b className="truncate">{admin?.name || 'Admin'}</b>
              <small>{admin?.role}</small>
            </div>
          </div>
          <button type="button" className="nav-link" style={{ width: '100%', background: 'none', border: 0, marginTop: 6 }} onClick={logout} title="Sign out">
            <Icon name="logout" /><span>Sign out</span>
          </button>
        </div>
      </aside>
      {open ? <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" /> : null}
      <div className="main">
        <header className="topbar">
          <IconButton label={open ? 'Close menu' : 'Open menu'} icon={open ? 'close' : 'menu'} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="primary-nav" />
          <span className="ttl">{title}</span>
          <span className="avatar" aria-hidden="true" title={admin?.email}>{initials}</span>
        </header>
        <main id="main" className="content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
