import { SOCIALS, STATES, normalizePhone, storeToBody, storeToForm, validateStore } from '../../lib/settingsForms.js'
import { displayPhone } from '../../lib/customers.js'
import { Card, Field, Icon, Input, Select, Textarea, useToast } from '../../ui/index.jsx'
import { SaveBar, counter, useKeyForm } from './shared.jsx'

export default function StoreTab({ value, onSaved, onDirty, canWrite }) {
  const toast = useToast()
  const k = useKeyForm({ settingKey: 'store', value, toForm: storeToForm, toBody: storeToBody, validate: validateStore, onSaved, onDirty, successText: 'Store profile saved. The shop shows it within a minute.' })
  const { f, setF, errors: e } = k
  const set = (field) => (ev) => setF((s) => ({ ...s, [field]: ev.target.value }))
  const setA = (field) => (ev) => setF((s) => ({ ...s, address: { ...s.address, [field]: ev.target.value } }))
  const setS = (field) => (ev) => setF((s) => ({ ...s, social: { ...s.social, [field]: ev.target.value } }))
  const ro = !canWrite

  return (
    <>
      <div className="grid side">
        <fieldset disabled={ro} className="bare stack">
          {k.formError ? <div className="form-error" role="alert">{k.formError}</div> : null}
          <Card title="Shop">
            <div className="form-grid">
              <Field label="Shop name" error={e.name} required hint={counter(f.name, 100)}><Input value={f.name} onChange={set('name')} maxLength={100} autoComplete="organization" /></Field>
              <Field label="Tagline" error={e.tagline} hint="Optional, e.g. Furniture & Interior"><Input value={f.tagline} onChange={set('tagline')} maxLength={160} /></Field>
            </div>
          </Card>
          <Card title="Contact">
            <div className="form-grid">
              <Field label="Phone" error={e.phone} hint="10 digits; landlines with the area code"><Input value={f.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel-national" placeholder="98765 43210" maxLength={16} /></Field>
              <Field label="WhatsApp number" error={e.whatsapp} hint={f.phone && !f.whatsapp && normalizePhone(f.phone) ? <button type="button" className="linkbtn" onClick={() => setF((s) => ({ ...s, whatsapp: s.phone }))}>Use the phone number</button> : 'Customers tap it to chat with you'}>
                <Input value={f.whatsapp} onChange={set('whatsapp')} inputMode="tel" placeholder="98765 43210" maxLength={16} />
              </Field>
              <Field label="Email" error={e.email} className="full"><Input type="email" value={f.email} onChange={set('email')} autoComplete="email" placeholder="hello@yourshop.in" maxLength={254} /></Field>
            </div>
          </Card>
          <Card title="Showroom address">
            <div className="form-grid">
              <Field label="Address line 1" error={e['address.line1']} className="full"><Input value={f.address.line1} onChange={setA('line1')} maxLength={120} autoComplete="address-line1" /></Field>
              <Field label="Address line 2" error={e['address.line2']} className="full"><Input value={f.address.line2} onChange={setA('line2')} maxLength={120} autoComplete="address-line2" /></Field>
              <Field label="City" error={e['address.city']}><Input value={f.address.city} onChange={setA('city')} maxLength={120} autoComplete="address-level2" /></Field>
              <Field label="State" error={e['address.state']}><Select value={f.address.state} onChange={setA('state')} placeholder="Choose a state" options={STATES.map((s) => ({ value: s.name, label: s.name }))} /></Field>
              <Field label="Pincode" error={e['address.pincode']}><Input value={f.address.pincode} onChange={(ev) => setF((s) => ({ ...s, address: { ...s.address, pincode: ev.target.value.replace(/\D/g, '').slice(0, 6) } }))} inputMode="numeric" autoComplete="postal-code" /></Field>
              <Field label="Google Maps link" error={e.mapUrl} hint="In Google Maps: Share > Copy link"><Input value={f.mapUrl} onChange={set('mapUrl')} inputMode="url" placeholder="https://maps.app.goo.gl/…" /></Field>
              <Field label="Opening hours" error={e.hours} hint="One line per day range, e.g. Mon-Sat 10:00-20:00" className="full">
                <Textarea value={f.hours} onChange={set('hours')} maxLength={300} style={{ minHeight: 84 }} placeholder={'Mon-Sat 10:00-20:00\nSun 11:00-18:00'} />
              </Field>
            </div>
          </Card>
          <Card title="Social links">
            <div className="form-grid">
              {SOCIALS.map((s) => <Field key={s.key} label={s.label} error={e[`social.${s.key}`]}><Input value={f.social[s.key]} onChange={setS(s.key)} inputMode="url" placeholder={s.example} /></Field>)}
            </div>
          </Card>
        </fieldset>
        <StorePreview f={f} />
      </div>
      <SaveBar canWrite={canWrite} busy={k.busy} dirty={k.dirty} onSave={() => k.save(toast)} onDiscard={k.discard} />
    </>
  )
}

function StorePreview({ f }) {
  const a = f.address
  const addr = [a.line1, a.line2, [a.city, a.state].filter(Boolean).join(', ') + (a.pincode ? ` ${a.pincode}` : '')].map((l) => l.trim()).filter(Boolean)
  const phone = displayPhone(normalizePhone(f.phone))
  const wa = displayPhone(normalizePhone(f.whatsapp))
  const socials = SOCIALS.filter((s) => f.social[s.key].trim())
  const hours = f.hours.split('\n').map((l) => l.trim()).filter(Boolean)
  const empty = !addr.length && !phone && !wa && !f.email.trim() && !hours.length && !socials.length
  return (
    <aside className="card preview-card sticky-side" aria-label="Preview of the shop footer">
      <div className="card-head"><h2>In the shop</h2></div>
      <div className="card-body stack" style={{ gap: 12 }}>
        <div className="store-preview">
          <b className="sp-name">{f.name.trim() || 'Shop name'}</b>
          {f.tagline.trim() ? <span className="sp-tag">{f.tagline.trim()}</span> : null}
          {addr.length ? <p><Icon name="mapPin" size={15} />{addr.map((l, i) => <span key={i}>{l}</span>)}</p> : null}
          {f.mapUrl.trim() ? <p className="sp-link">Get directions</p> : null}
          {phone ? <p><Icon name="phone" size={15} /><span>{phone}</span></p> : null}
          {wa ? <p><Icon name="message" size={15} /><span>WhatsApp {wa}</span></p> : null}
          {f.email.trim() ? <p><Icon name="mail" size={15} /><span className="wrap-anywhere">{f.email.trim()}</span></p> : null}
          {hours.length ? <p><Icon name="clock" size={15} />{hours.map((l, i) => <span key={i}>{l}</span>)}</p> : null}
          {socials.length ? <p className="sp-social">{socials.map((s) => <span key={s.key}>{s.label}</span>)}</p> : null}
          {empty ? <p className="muted">Add contact details and they appear here.</p> : null}
        </div>
        <p className="muted" style={{ fontSize: 12.5 }}>The storefront prints these in the footer, contact page and order emails. Empty fields are left out, never filled with sample data.</p>
      </div>
    </aside>
  )
}
