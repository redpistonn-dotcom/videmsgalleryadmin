import { Fragment, useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { parseIntStrict } from '../lib/format.js'
import { usePageTitle, useQuery } from '../lib/hooks.js'
import { Button, Card, ErrorState, Field, Input, LoadingBlock, PageHeader, Switch, Tabs, UnsavedGuard, useToast } from '../ui/index.jsx'
import HomeTab from './settings/HomeTab.jsx'
import IntegrationsTab from './settings/IntegrationsTab.jsx'
import InvoiceTab from './settings/InvoiceTab.jsx'
import { saveSettingKey } from './settings/shared.jsx'
import StoreTab from './settings/StoreTab.jsx'

export { saveSettingKey }

const SECTIONS = [
  { id: 'store', label: 'Store profile' },
  { id: 'home', label: 'Home page' },
  { id: 'invoice', label: 'Invoice & GST' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'other', label: 'Other' },
]
const KNOWN = new Set(['store', 'home', 'invoice', 'delivery'])

/** Strict-pincode switch. Used here and on the Delivery page. With `onDirty` the parent owns the unsaved-changes guard. */
export function DeliverySettingsCard({ settings, onSaved, title = 'Pincode rules', onDirty }) {
  const { can } = useAuth()
  const toast = useToast()
  const cur = settings?.delivery || {}
  const [strict, setStrict] = useState(cur.strictPincode === true)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setStrict(cur.strictPincode === true) }, [cur.strictPincode])
  const dirty = strict !== (cur.strictPincode === true)
  useEffect(() => { onDirty?.('deliveryStrict', dirty) }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true)
    try { const s = await saveSettingKey('delivery', cur, { strictPincode: strict }); onSaved(s); toast.success(strict ? 'Strict pincode checking is on.' : 'Strict pincode checking is off.') } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }
  return (
    <Card title={title}>
      {onDirty ? null : <UnsavedGuard dirty={dirty && !busy} />}
      <div className="stack">
        <Switch label="Only trust the pincode list (strict pincode checking)" checked={strict} onChange={setStrict} disabled={!can.write} />
        <div className="callout">
          <p><b>Off (default):</b> when a customer’s pincode is not in any zone, the shop believes the “near / far” choice the customer made in the cart.</p>
          <p style={{ marginTop: 6 }}><b>On:</b> that choice is ignored. A pincode that is not in your list is treated as <b>outside the delivery radius</b>, so the delivery charge shows as “to be confirmed”. Pincodes that are in the list always use their zone, in both modes.</p>
          <p className="muted" style={{ marginTop: 6 }}>Switch this on only after loading every pincode you deliver to, otherwise nearby customers with an unlisted pincode will be treated as far away.</p>
        </div>
        {can.write ? <div className="form-actions"><Button variant="primary" loading={busy} disabled={!dirty} onClick={save}>Save</Button>{dirty ? <span className="unsaved-dot">Unsaved</span> : null}</div> : <p className="muted">You have view-only access.</p>}
      </div>
    </Card>
  )
}

function RadiusCard({ settings, onSaved, canWrite, onDirty }) {
  const toast = useToast()
  const cur = settings?.delivery?.radiusKm != null ? String(settings.delivery.radiusKm) : ''
  const [radius, setRadius] = useState(cur)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setRadius(cur) }, [cur])
  const dirty = radius !== cur
  useEffect(() => { onDirty('deliveryRadius', dirty) }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (e) => {
    e.preventDefault()
    const n = parseIntStrict(radius)
    if (n === null || n < 1 || n > 5000) { setErr('Whole kilometres, 1-5000'); return }
    setErr(''); setBusy(true)
    try { onSaved(await saveSettingKey('delivery', settings?.delivery, { radiusKm: n })); toast.success('Delivery radius saved.') } catch (er) { setErr(er.message) } finally { setBusy(false) }
  }
  return (
    <Card title="Delivery radius">
      <form onSubmit={save} noValidate className="stack">
        <Field label="Radius (km)" error={err} hint="Shown to customers as the area you deliver to yourself. Charges and free-delivery rules come from the delivery zones.">
          <Input inputMode="numeric" value={radius} onChange={(e) => setRadius(e.target.value)} disabled={!canWrite} style={{ maxWidth: 200 }} />
        </Field>
        {canWrite ? <div className="form-actions"><Button type="submit" variant="primary" loading={busy} disabled={!dirty}>Save</Button></div> : null}
      </form>
    </Card>
  )
}

export default function Settings() {
  usePageTitle('Settings')
  const { can } = useAuth()
  const { data, error, loading, reload, setData } = useQuery((signal) => api.get('/admin/settings', undefined, { signal }), [])
  const s = data?.settings
  const [sp, setSp] = useSearchParams()
  const tab = SECTIONS.some((x) => x.id === sp.get('tab')) ? sp.get('tab') : 'store'
  const setTab = (t) => setSp((p) => { const n = new URLSearchParams(p); n.set('tab', t); return n }, { replace: true })
  const [dirty, setDirty] = useState({})
  const onDirty = useCallback((key, d) => setDirty((m) => (m[key] === d ? m : { ...m, [key]: d })), [])
  const onSaved = useCallback((next) => setData({ settings: next }), [setData])

  if (error && !s) return <Card><ErrorState error={error} onRetry={reload} /></Card>
  if (loading && !s) return <Card><LoadingBlock lines={6} /></Card>
  const other = Object.entries(s || {}).filter(([k]) => !KNOWN.has(k))
  const anyDirty = Object.values(dirty).some(Boolean)
  const isDirty = (id) => (id === 'delivery' ? !!(dirty.deliveryStrict || dirty.deliveryRadius) : !!dirty[id])
  const tabs = SECTIONS.map((x) => ({ ...x, label: isDirty(x.id) ? <>{x.label}<span className="dot warn" aria-hidden="true" /><span className="sr-only"> (unsaved changes)</span></> : x.label }))
  const panel = (id, node) => <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={tab !== id} tabIndex={-1}>{node}</div>

  return (
    <>
      <UnsavedGuard dirty={anyDirty} />
      <PageHeader title="Settings" subtitle="What the shop shows customers, how invoices are printed and which services are connected." />
      <Tabs tabs={tabs} value={tab} onChange={setTab} label="Settings sections" />
      {panel('store', <StoreTab value={s?.store} onSaved={onSaved} onDirty={onDirty} canWrite={can.write} />)}
      {panel('home', <HomeTab value={s?.home} onSaved={onSaved} onDirty={onDirty} canWrite={can.write} />)}
      {panel('invoice', <InvoiceTab value={s?.invoice} onSaved={onSaved} onDirty={onDirty} canWrite={can.write} />)}
      {panel('delivery', (
        <div className="stack">
          <div className="grid cols-2" style={{ alignItems: 'start' }}>
            <RadiusCard settings={s} onSaved={onSaved} canWrite={can.write} onDirty={onDirty} />
            <Card title="Zones and pincodes"><p>Delivery charges, free-delivery amounts and the pincodes in each zone are managed on the <Link to="/delivery">Delivery</Link> page.</p></Card>
          </div>
          <DeliverySettingsCard settings={s} onSaved={onSaved} onDirty={onDirty} />
        </div>
      ))}
      {panel('integrations', tab === 'integrations' ? <IntegrationsTab /> : null)}
      {panel('other', (
        <Card title="Other stored settings">
          {other.length ? <dl className="kv">{other.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd><code className="kbd wrap-anywhere">{JSON.stringify(v)}</code></dd></Fragment>)}</dl> : <p className="muted">No other settings are stored.</p>}
          <p className="muted" style={{ marginTop: 10, fontSize: 13 }}>Shown for reference only; the admin does not edit them.</p>
        </Card>
      ))}
    </>
  )
}
