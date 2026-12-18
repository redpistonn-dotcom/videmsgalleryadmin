import { useEffect, useMemo, useRef, useState } from 'react'
import { api, saveBlob } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { PINCODE_RE, parsePincodes, pincodesFromFile, toCsv } from '../lib/csv.js'
import { formatINR, formatNumber, parseIntStrict, parseMoney } from '../lib/format.js'
import { usePageTitle, useQuery } from '../lib/hooks.js'
import { hasErrors, validateZone } from '../lib/validators.js'
import { Button, Card, Check, Chip, ConfirmDialog, EmptyState, ErrorState, Field, Icon, IconButton, Input, LoadingBlock, Modal, MoneyInput, PageHeader, Select, Switch, Textarea, useToast } from '../ui/index.jsx'
import { DeliverySettingsCard } from './Settings.jsx'

const PAGE = 240

export default function Delivery() {
  usePageTitle('Delivery')
  const { can } = useAuth()
  const toast = useToast()
  const zones = useQuery((signal) => api.get('/admin/delivery/zones', undefined, { signal }), [])
  const settings = useQuery((signal) => api.get('/admin/settings', undefined, { signal }), [])
  const [sel, setSel] = useState(null)
  const [edit, setEdit] = useState(null)
  const [off, setOff] = useState(null)
  const [busy, setBusy] = useState(false)
  const items = zones.data?.items || []
  useEffect(() => { if (items.length && !items.some((z) => z.id === sel)) setSel(items[0].id) }, [items, sel])
  const zone = items.find((z) => z.id === sel)

  const deactivate = async () => {
    setBusy(true)
    try { await api.del(`/admin/delivery/zones/${off.id}`); toast.success(`${off.name} deactivated.`); setOff(null); zones.reload() } catch (e) { toast.error(e.message); setOff(null) } finally { setBusy(false) }
  }

  return (
    <>
      <PageHeader title="Delivery" subtitle="Zones decide the delivery charge and free-delivery rule. Map pincodes to zones so customers are priced correctly."
        actions={can.write ? <Button variant="primary" icon="plus" onClick={() => setEdit({})}>Add zone</Button> : null} />
      {zones.error && !zones.data ? <Card><ErrorState error={zones.error} onRetry={zones.reload} /></Card> : !zones.data ? <Card><LoadingBlock lines={6} /></Card> : (
        <div className="stack">
          <div className="grid zones">
            <section aria-label="Delivery zones" className="stack" style={{ gap: 10 }}>
              {!items.length ? <Card><EmptyState icon="truck" title="No zones yet" action={can.write ? <Button variant="primary" onClick={() => setEdit({})}>Add a zone</Button> : null}>Create a “within” zone for the area you deliver to yourself and an “outside” zone for everything else.</EmptyState></Card> : null}
              {items.map((z) => (
                <button key={z.id} type="button" className="zone-card" aria-pressed={sel === z.id} onClick={() => { setSel(z.id); if (window.innerWidth <= 900) setTimeout(() => document.getElementById('zone-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }}>
                  <span className="row between"><b>{z.name}</b><span className="row" style={{ gap: 6 }}><Chip tone={z.zoneType === 'within' ? 'ok' : 'gold'} dot={false}>{z.zoneType}</Chip>{!z.isActive ? <Chip tone="neutral">Inactive</Chip> : null}</span></span>
                  <span className="muted" style={{ fontSize: 13 }}>{z.zoneType === 'outside' ? 'Charge confirmed by phone' : `${formatINR(z.charge)} delivery${z.freeAbove != null ? `, free above ${formatINR(z.freeAbove)}` : ''}`}</span>
                  <span className="muted" style={{ fontSize: 13 }}>{formatNumber(z.pincodeCount)} pincodes{z.estDaysMin != null ? ` · ${z.estDaysMin}${z.estDaysMax != null && z.estDaysMax !== z.estDaysMin ? `-${z.estDaysMax}` : ''} days` : ''}{!z.isServiceable ? ' · not serviceable' : ''}</span>
                </button>
              ))}
            </section>
            {zone ? (
              <div className="stack" id="zone-detail" style={{ scrollMarginTop: 70 }}>
                <Card title={zone.name} actions={can.write ? <div className="row"><Button size="sm" icon="edit" onClick={() => setEdit(zone)}>Edit zone</Button>{zone.isActive ? <Button size="sm" variant="outline-danger" onClick={() => setOff(zone)}>Deactivate</Button> : null}</div> : null}>
                  <dl className="kv">
                    <dt>Type</dt><dd>{zone.zoneType === 'within' ? 'Within delivery radius' : 'Outside delivery radius'}</dd>
                    {zone.radiusKm ? <><dt>Radius</dt><dd>{zone.radiusKm} km</dd></> : null}
                    <dt>Delivery charge</dt><dd>{zone.zoneType === 'outside' ? <span className="warn-text">To be confirmed (not added to the order total)</span> : formatINR(zone.charge)}</dd>
                    <dt>Free above</dt><dd>{zone.freeAbove != null ? formatINR(zone.freeAbove) : 'No free delivery'}</dd>
                    <dt>Estimated time</dt><dd>{zone.estDaysMin != null ? `${zone.estDaysMin}${zone.estDaysMax != null ? ` to ${zone.estDaysMax}` : ''} days` : 'Not set'}</dd>
                    <dt>Serviceable</dt><dd>{zone.isServiceable ? 'Yes' : <span className="err-text">No, customers cannot order here</span>}</dd>
                    {zone.notes ? <><dt>Notes</dt><dd>{zone.notes}</dd></> : null}
                  </dl>
                </Card>
                <PincodePanel zone={zone} zones={items} canWrite={can.write} onChanged={zones.reload} />
              </div>
            ) : null}
          </div>
          <DeliverySettingsCard settings={settings.data?.settings} onSaved={(s) => settings.setData({ settings: s })} />
        </div>
      )}
      {edit ? <ZoneModal key={edit.id || 'new'} zone={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); toast.success('Zone saved.'); zones.reload() }} /> : null}
      <ConfirmDialog open={!!off} title="Deactivate this zone?" confirmLabel="Deactivate zone" danger busy={busy} onConfirm={deactivate} onCancel={() => setOff(null)}><p><b>{off?.name}</b> will stop being used for pricing. Pincodes mapped to it stay saved but are ignored while it is inactive.</p></ConfirmDialog>
    </>
  )
}

/* ───────── Pincodes of one zone ───────── */
/** Every pincode of a zone (500 per request, 4 requests at a time). Zones hold at most a few thousand in practice. */
async function loadAllPincodes(zoneId, count, signal) {
  const pages = Math.min(Math.ceil((count || 0) / 500), 60)
  const out = new Array(pages)
  for (let start = 1; start <= pages; start += 4) {
    const batch = []
    for (let p = start; p < start + 4 && p <= pages; p++) batch.push(api.get(`/admin/delivery/zones/${zoneId}/pincodes`, { page: p, limit: 500 }, { signal }).then((r) => { out[p - 1] = r.items }))
    await Promise.all(batch)
  }
  return out.flat()
}

function PincodePanel({ zone, zones, canWrite, onChanged }) {
  const toast = useToast()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [lookup, setLookup] = useState('')
  const [lookupRes, setLookupRes] = useState(null)
  const [rm, setRm] = useState(null)
  const [rmBusy, setRmBusy] = useState(false)
  const [bulk, setBulk] = useState(false)
  useEffect(() => { setPage(1); setSearch(''); setLookupRes(null) }, [zone.id])
  const { data: all, error, loading, reload, setData } = useQuery((signal) => loadAllPincodes(zone.id, zone.pincodeCount, signal), [zone.id, zone.pincodeCount])
  const term = search.trim()
  const filtered = useMemo(() => (all || []).filter((p) => !term || p.includes(term)), [all, term])
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE))
  const pg = Math.min(page, totalPages)
  const shown = filtered.slice((pg - 1) * PAGE, pg * PAGE)

  const check = async (e) => {
    e.preventDefault()
    if (!PINCODE_RE.test(lookup.trim())) { setLookupRes({ error: 'Enter a 6-digit pincode' }); return }
    try { const r = await api.get('/delivery/check', { pincode: lookup.trim() }); setLookupRes({ r, pin: lookup.trim() }) } catch (er) { setLookupRes({ error: er.message }) }
  }
  const remove = async () => {
    setRmBusy(true)
    try {
      await api.del(`/admin/delivery/pincodes/${rm}`)
      setData((l) => (l || []).filter((p) => p !== rm))
      toast.success(`Pincode ${rm} removed from ${zone.name}.`)
      setRm(null); onChanged()
    } catch (e) { toast.error(e.status === 404 ? `Pincode ${rm} was already removed.` : e.message); setRm(null); reload() } finally { setRmBusy(false) }
  }
  const download = () => saveBlob(new Blob([toCsv((all || []).map((p) => ({ pincode: p, zone: zone.name })), [{ key: 'pincode' }, { key: 'zone' }])], { type: 'text/csv;charset=utf-8' }), `pincodes-${zone.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`)

  return (
    <Card title={`Pincodes in this zone (${formatNumber(zone.pincodeCount)})`} actions={<div className="row">{all?.length ? <Button size="sm" icon="download" onClick={download}>Download CSV</Button> : null}{canWrite ? <Button size="sm" variant="primary" icon="plus" onClick={() => setBulk(true)}>Add pincodes</Button> : null}</div>}>
      <div className="pin-tools">
        <Field label="Search this zone" className="grow"><Input type="search" inputMode="numeric" value={search} maxLength={6} onChange={(e) => { setSearch(e.target.value.replace(/\D/g, '')); setPage(1) }} placeholder="e.g. 5000" disabled={!all?.length} /></Field>
        <form onSubmit={check} className="pin-lookup" aria-label="Look up a pincode in any zone">
          <Field label="Which zone is a pincode in?"><Input inputMode="numeric" value={lookup} maxLength={6} onChange={(e) => setLookup(e.target.value.replace(/\D/g, ''))} placeholder="6-digit pincode" /></Field>
          <Button type="submit">Check</Button>
        </form>
      </div>
      {lookupRes ? <div className={`callout ${lookupRes.error ? 'err' : 'info'}`} role="status" style={{ marginBottom: 12 }}>{lookupRes.error || (lookupRes.r.zoneSource === 'pincode' ? <><b>{lookupRes.pin}</b> is in <b>{lookupRes.r.zoneName}</b> ({lookupRes.r.zone === 'within' ? 'within the delivery radius' : 'outside the delivery radius'}).</> : <><b>{lookupRes.pin}</b> is not in any zone. Right now the shop treats it as <b>{lookupRes.r.zone === 'within' ? 'within' : 'outside'}</b> the delivery radius ({lookupRes.r.zoneSource === 'unmapped' ? 'strict pincode checking is on' : 'from the customer’s own choice'}).</>)}</div> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : loading && !all ? <LoadingBlock lines={3} label="Loading pincodes" /> : !all?.length ? (
        <EmptyState icon="mapPin" title="No pincodes in this zone yet" action={canWrite ? <Button variant="primary" icon="plus" onClick={() => setBulk(true)}>Add pincodes</Button> : null}>Paste a list or upload a CSV of the pincodes this zone covers.</EmptyState>
      ) : (
        <>
          <p className="muted" style={{ fontSize: 13, marginBottom: 10 }} aria-live="polite">{term ? `${formatNumber(filtered.length)} of ${formatNumber(all.length)} pincodes contain “${term}”` : `${formatNumber(all.length)} pincodes`}{totalPages > 1 ? ` · page ${pg} of ${totalPages}` : ''}</p>
          {!shown.length ? <p className="muted">No pincode in this zone contains “{term}”.</p> : <ul className="tag-list" aria-label="Pincodes">{shown.map((p) => <li key={p} className="pin">{p}{canWrite ? <button type="button" aria-label={`Remove pincode ${p}`} onClick={() => setRm(p)}><Icon name="close" /></button> : <span style={{ width: 8 }} />}</li>)}</ul>}
          {totalPages > 1 ? <div className="row between" style={{ marginTop: 14 }}><Button size="sm" icon="chevronLeft" disabled={pg <= 1} onClick={() => setPage(pg - 1)}>Previous</Button><span className="muted">Page {pg} of {totalPages}</span><Button size="sm" disabled={pg >= totalPages} onClick={() => setPage(pg + 1)}>Next<Icon name="chevronRight" /></Button></div> : null}
        </>
      )}
      <BulkPincodes open={bulk} zone={zone} zones={zones} onClose={() => setBulk(false)} onDone={() => { setBulk(false); reload(); onChanged() }} />
      <ConfirmDialog open={!!rm} title="Remove this pincode?" confirmLabel="Remove pincode" danger busy={rmBusy} onConfirm={remove} onCancel={() => setRm(null)}><p>Pincode <b className="mono">{rm}</b> will no longer belong to any zone. Customers with it are then priced by the rule for unlisted pincodes (see Pincode rules below).</p></ConfirmDialog>
    </Card>
  )
}

function BulkPincodes({ open, zone, zones, onClose, onDone }) {
  const toast = useToast()
  const [source, setSource] = useState('paste')
  const [text, setText] = useState('')
  const [fileInfo, setFileInfo] = useState(null)
  const [fileErr, setFileErr] = useState('')
  const [owners, setOwners] = useState(null) // { map: Map<pincode, zoneName> } | { error } | { loading }
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [err, setErr] = useState('')
  const fileRef = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    setSource('paste'); setText(''); setFileInfo(null); setFileErr(''); setResult(null); setErr('')
    // Which zone already holds each pincode, so the preview can say what will move.
    const ctl = new AbortController()
    setOwners({ loading: true })
    ;(async () => {
      const map = new Map()
      for (const z of zones) { if (!z.pincodeCount) continue; for (const p of await loadAllPincodes(z.id, z.pincodeCount, ctl.signal)) map.set(p, z.name) }
      return map
    })().then((map) => { if (!ctl.signal.aborted) setOwners({ map }) }).catch((e) => { if (!ctl.signal.aborted && e?.name !== 'AbortError') setOwners({ error: e.message }) })
    return () => ctl.abort()
  }, [open, zone.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const parsed = useMemo(() => parsePincodes(text), [text])
  const where = useMemo(() => {
    if (!owners?.map) return null
    const same = []; const moved = new Map(); const fresh = []
    for (const p of parsed.valid) {
      const z = owners.map.get(p)
      if (!z) fresh.push(p)
      else if (z === zone.name) same.push(p)
      else moved.set(z, [...(moved.get(z) || []), p])
    }
    return { same, moved, fresh, movedCount: [...moved.values()].reduce((n, l) => n + l.length, 0) }
  }, [owners, parsed, zone.name])

  const pickFile = async (file) => {
    setFileErr('')
    if (!file) return
    if (!/\.(csv|txt)$/i.test(file.name)) { setFileErr('Choose a .csv or .txt file (in Excel: File > Save as > CSV).'); return }
    if (file.size > 2 * 1024 * 1024) { setFileErr('This file is larger than 2 MB. Split it into smaller files.'); return }
    try {
      const t = pincodesFromFile(await file.text())
      if (!t.trim()) { setFileErr('No pincodes were found in this file.'); return }
      setText(t); setFileInfo({ name: file.name, entries: t.split('\n').length })
    } catch { setFileErr('The file could not be read.') }
  }
  const submit = async () => {
    if (!parsed.valid.length) { setErr('Add at least one valid 6-digit pincode.'); return }
    if (parsed.valid.length > 20000) { setErr('At most 20,000 pincodes at a time. Split the list.'); return }
    setBusy(true); setErr('')
    try {
      const r = await api.post('/admin/delivery/pincodes/bulk', { zoneId: zone.id, pincodes: parsed.valid })
      setResult({ ...r, invalid: parsed.invalid, duplicates: parsed.duplicates, where })
      toast.success(`${formatNumber(r.added)} new pincode${r.added === 1 ? '' : 's'} added to ${zone.name}.`)
    } catch (e) { setErr(e.fieldErrors?.pincodes || e.message) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} wide onClose={busy ? undefined : (result ? onDone : onClose)} dismissible={!busy} title={result ? `Pincodes added to ${zone.name}` : `Add pincodes to ${zone.name}`}
      footer={result ? <Button variant="primary" onClick={onDone}>Done</Button> : <><Button onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" loading={busy} disabled={!parsed.valid.length} onClick={submit}>Add {parsed.valid.length ? formatNumber(parsed.valid.length) : ''} pincode{parsed.valid.length === 1 ? '' : 's'}</Button></>}>
      {result ? <BulkResult r={result} zone={zone} /> : (
        <div className="stack">
          {err ? <div className="form-error" role="alert">{err}</div> : null}
          <div className="segmented" role="group" aria-label="How to add pincodes" style={{ alignSelf: 'flex-start' }}>
            <button type="button" aria-pressed={source === 'paste'} onClick={() => setSource('paste')}>Paste a list</button>
            <button type="button" aria-pressed={source === 'file'} onClick={() => setSource('file')}>Upload a file</button>
          </div>
          {source === 'file' ? (
            <div className="stack" style={{ gap: 8 }}>
              <div className="dropzone compact" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files?.[0]) }}>
                <p><b>{fileInfo ? fileInfo.name : 'Drop a .csv or .txt file here'}</b>{fileInfo ? <span className="muted"> · {formatNumber(fileInfo.entries)} entries read</span> : ' or'}</p>
                <div className="row" style={{ justifyContent: 'center', marginTop: 8 }}>
                  <Button icon="file" onClick={() => fileRef.current?.click()}>{fileInfo ? 'Choose another file' : 'Choose file'}</Button>
                  <input ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = '' }} aria-label="Choose a pincode file" />
                </div>
                <p style={{ marginTop: 8, fontSize: 12.5 }}>A column named “pincode” is used if there is one; otherwise every number in the file.</p>
              </div>
              {fileErr ? <div className="form-error" role="alert">{fileErr}</div> : null}
            </div>
          ) : null}
          <Field label={source === 'file' ? 'Pincodes read from the file (you can edit them)' : 'Pincodes'} hint="Separate with commas, spaces or new lines. Up to 20,000 at a time.">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} style={{ minHeight: 130, fontFamily: 'ui-monospace, Consolas, monospace' }} placeholder={'500001\n500002, 500003'} data-autofocus={source === 'paste' || undefined} />
          </Field>
          {text.trim() ? (
            <div className="stack" style={{ gap: 10 }} aria-live="polite">
              <div className="row">
                <Chip tone="ok">{formatNumber(parsed.valid.length)} valid</Chip>
                {parsed.duplicates.length ? <Chip tone="warn">{formatNumber(parsed.duplicates.length)} repeated</Chip> : null}
                {parsed.invalid.length ? <Chip tone="err">{formatNumber(parsed.invalid.length)} invalid (ignored)</Chip> : null}
              </div>
              {parsed.invalid.length ? (
                <details open={parsed.invalid.length <= 8}><summary>Invalid entries</summary>
                  <ul className="err-list" style={{ padding: 8 }}>{parsed.invalid.slice(0, 200).map((i, n) => <li key={n}><span className="kbd">{i.value}</span> <span className="muted">{i.reason}</span></li>)}{parsed.invalid.length > 200 ? <li className="muted">…and {formatNumber(parsed.invalid.length - 200)} more</li> : null}</ul>
                </details>
              ) : null}
              {owners?.loading ? <p className="muted row" style={{ fontSize: 13 }}><span className="spinner" aria-hidden="true" />Checking which pincodes other zones already use…</p> : null}
              {owners?.error ? <p className="muted" style={{ fontSize: 13 }}>Could not check other zones ({owners.error}). You can still add the pincodes.</p> : null}
              {where && parsed.valid.length ? (
                <div className={`callout ${where.movedCount ? 'warn' : 'info'}`}>
                  <b>{formatNumber(where.fresh.length)}</b> new · <b>{formatNumber(where.same.length)}</b> already in this zone · <b>{formatNumber(where.movedCount)}</b> will move here from another zone
                  {where.moved.size ? <ul style={{ marginTop: 6 }}>{[...where.moved.entries()].map(([zn, l]) => <li key={zn}><b>{formatNumber(l.length)}</b> from {zn}: <span className="mono">{l.slice(0, 8).join(', ')}{l.length > 8 ? '…' : ''}</span></li>)}</ul> : null}
                  {where.movedCount ? <p style={{ marginTop: 6 }}>A pincode belongs to one zone only, so these stop using their old zone’s charge.</p> : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  )
}

function BulkResult({ r, zone }) {
  const sameLocal = r.where ? r.where.same.length : null
  const movedFromOthers = r.where ? r.where.movedCount : null
  return (
    <div className="stack">
      <div className="callout ok" role="status"><b>Saved.</b> {formatNumber(r.unique)} pincode{r.unique === 1 ? '' : 's'} now belong to {zone.name}.</div>
      <div className="grid cols-3">
        <div className="card stat"><span className="label">Newly added</span><span className="value ok-text">{formatNumber(r.added)}</span></div>
        <div className="card stat"><span className="label">Moved from other zones</span><span className={`value${(movedFromOthers ?? r.moved) ? ' warn-text' : ''}`}>{formatNumber(movedFromOthers ?? r.moved)}</span>{movedFromOthers === null ? <span className="hint">Includes any already in this zone</span> : null}</div>
        <div className="card stat"><span className="label">Already in this zone</span><span className="value">{sameLocal === null ? '—' : formatNumber(sameLocal)}</span></div>
      </div>
      {r.where?.moved?.size ? <div><b>Moved:</b><ul style={{ marginTop: 4 }}>{[...r.where.moved.entries()].map(([zn, l]) => <li key={zn}>{formatNumber(l.length)} from {zn}: <span className="mono">{l.slice(0, 12).join(', ')}{l.length > 12 ? '…' : ''}</span></li>)}</ul></div> : null}
      {r.invalid.length ? (
        <details open={r.invalid.length <= 8}><summary><b>{formatNumber(r.invalid.length)} invalid entr{r.invalid.length === 1 ? 'y was' : 'ies were'} ignored</b></summary>
          <ul className="err-list" style={{ padding: 8 }}>{r.invalid.slice(0, 200).map((i, n) => <li key={n}><span className="kbd">{i.value}</span> <span className="muted">{i.reason}</span></li>)}</ul>
        </details>
      ) : null}
      {r.duplicates.length ? <p className="muted" style={{ fontSize: 13 }}>{formatNumber(r.duplicates.length)} repeated entr{r.duplicates.length === 1 ? 'y was' : 'ies were'} added once.</p> : null}
    </div>
  )
}

/* ───────── Zone editor ───────── */
const BLANK = { name: '', zoneType: 'within', radiusKm: '', charge: '', freeAbove: '', estDaysMin: '', estDaysMax: '', isServiceable: true, notes: '', sortOrder: '0', isActive: true }
const fromZone = (z) => ({ name: z.name, zoneType: z.zoneType, radiusKm: z.radiusKm != null ? String(z.radiusKm) : '', charge: String(z.charge ?? ''), freeAbove: z.freeAbove != null ? String(z.freeAbove) : '', estDaysMin: z.estDaysMin != null ? String(z.estDaysMin) : '', estDaysMax: z.estDaysMax != null ? String(z.estDaysMax) : '', isServiceable: z.isServiceable, notes: z.notes || '', sortOrder: String(z.sortOrder ?? 0), isActive: z.isActive })

function ZoneModal({ zone, onClose, onSaved }) {
  const isEdit = !!zone.id
  const initial = useMemo(() => (isEdit ? fromZone(zone) : BLANK), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState(initial)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const dirty = JSON.stringify(f) !== JSON.stringify(initial)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const tryClose = () => (dirty && !busy ? setConfirmClose(true) : onClose())
  const outside = f.zoneType === 'outside'

  const submit = async (e) => {
    e.preventDefault()
    const errs = validateZone(f)
    setErrors(errs)
    if (hasErrors(errs)) return
    setBusy(true)
    try {
      const body = { name: f.name.trim(), zoneType: f.zoneType, radiusKm: f.radiusKm === '' ? null : parseIntStrict(f.radiusKm), charge: parseMoney(f.charge || '0') ?? 0, freeAbove: f.freeAbove === '' ? null : parseMoney(f.freeAbove), estDaysMin: f.estDaysMin === '' ? null : parseIntStrict(f.estDaysMin), estDaysMax: f.estDaysMax === '' ? null : parseIntStrict(f.estDaysMax), isServiceable: f.isServiceable, notes: f.notes.trim() || null, sortOrder: parseIntStrict(f.sortOrder || '0') ?? 0, isActive: f.isActive }
      if (isEdit) await api.put(`/admin/delivery/zones/${zone.id}`, body)
      else await api.post('/admin/delivery/zones', body)
      onSaved()
    } catch (er) { setErrors({ ...er.fieldErrors, form: Object.keys(er.fieldErrors).length ? undefined : er.message }) } finally { setBusy(false) }
  }
  return (
    <>
      <Modal open wide onClose={tryClose} dismissible={!busy} title={isEdit ? `Edit ${zone.name}` : 'Add delivery zone'}
        footer={<><Button onClick={tryClose} disabled={busy}>Cancel</Button><Button variant="primary" type="submit" form="zone-form" loading={busy}>Save zone</Button></>}>
        <form id="zone-form" onSubmit={submit} noValidate className="form-grid">
          {errors.form ? <div className="form-error full" role="alert">{errors.form}</div> : null}
          <Field label="Zone name" error={errors.name} required><Input value={f.name} onChange={set('name')} maxLength={100} data-autofocus /></Field>
          <Field label="Type" hint={outside ? 'Outside zones have no fixed charge: the shop shows “to be confirmed”.' : 'Within zones charge a flat fee unless the order is above the free-delivery amount.'} required><Select value={f.zoneType} onChange={set('zoneType')} options={[{ value: 'within', label: 'Within delivery radius' }, { value: 'outside', label: 'Outside delivery radius' }]} /></Field>
          <Field label="Radius (km)" error={errors.radiusKm} hint="Optional, for your reference"><Input inputMode="numeric" value={f.radiusKm} onChange={set('radiusKm')} /></Field>
          <Field label="Delivery charge" error={errors.charge} hint={outside ? 'Not used for outside zones' : 'Flat charge in rupees'}><MoneyInput value={f.charge} onChange={set('charge')} disabled={outside} /></Field>
          <Field label="Free delivery above" error={errors.freeAbove} hint="Order subtotal; blank = never free"><MoneyInput value={f.freeAbove} onChange={set('freeAbove')} disabled={outside} /></Field>
          <Field label="Display order" error={errors.sortOrder}><Input inputMode="numeric" value={f.sortOrder} onChange={set('sortOrder')} /></Field>
          <Field label="Delivery time, from (days)" error={errors.estDaysMin}><Input inputMode="numeric" value={f.estDaysMin} onChange={set('estDaysMin')} /></Field>
          <Field label="Delivery time, to (days)" error={errors.estDaysMax}><Input inputMode="numeric" value={f.estDaysMax} onChange={set('estDaysMax')} /></Field>
          <Field label="Notes" error={errors.notes} className="full"><Textarea value={f.notes} onChange={set('notes')} maxLength={300} style={{ minHeight: 64 }} /></Field>
          <div className="full stack" style={{ gap: 0 }}>
            <Check label="Serviceable" description="Untick if you cannot deliver to this zone at all" checked={f.isServiceable} onChange={(e) => setF({ ...f, isServiceable: e.target.checked })} />
            <Switch label={f.isActive ? 'Active' : 'Inactive (ignored when pricing)'} checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} />
          </div>
        </form>
      </Modal>
      <ConfirmDialog open={confirmClose} title="Discard changes?" confirmLabel="Discard" danger onConfirm={onClose} onCancel={() => setConfirmClose(false)}><p>Your edits to this zone have not been saved.</p></ConfirmDialog>
    </>
  )
}
