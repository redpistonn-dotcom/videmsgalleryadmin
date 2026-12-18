import { Link } from 'react-router-dom'
import { api } from '../../lib/api.js'
import { useQuery } from '../../lib/hooks.js'
import { HOME_LIMITS, blankChip, blankTrust, chipCouponStatus, homeToBody, homeToForm, isSiteHref, validateHome } from '../../lib/settingsForms.js'
import { Button, Card, Chip, Field, Icon, IconButton, Input, Switch, useToast } from '../../ui/index.jsx'
import { SaveBar, counter, useKeyForm } from './shared.jsx'

export default function HomeTab({ value, onSaved, onDirty, canWrite }) {
  const toast = useToast()
  const coupons = useQuery((signal) => api.get('/admin/coupons', undefined, { signal }), [])
  const k = useKeyForm({ settingKey: 'home', value, toForm: homeToForm, toBody: homeToBody, validate: validateHome, onSaved, onDirty, successText: 'Home page content saved.' })
  const { f, setF, errors: e } = k
  const a = f.announcement
  const setAnn = (patch) => setF((s) => ({ ...s, announcement: { ...s.announcement, ...patch } }))
  const setChip = (id, patch) => setF((s) => ({ ...s, offerChips: s.offerChips.map((c) => (c.id === id ? { ...c, ...patch } : c)) }))
  const moveChip = (i, d) => setF((s) => { const l = s.offerChips.slice(); const [m] = l.splice(i, 1); l.splice(i + d, 0, m); return { ...s, offerChips: l } })
  const setTrust = (id, text) => setF((s) => ({ ...s, trust: s.trust.map((t) => (t.id === id ? { ...t, text } : t)) }))
  const ro = !canWrite
  const couponList = coupons.data?.items || (coupons.error ? [] : null)
  const flagged = f.offerChips.filter((c) => c.code.trim() && !chipCouponStatus(c.code, couponList).ok).length

  return (
    <>
      <fieldset disabled={ro} className="bare stack">
        {k.formError ? <div className="form-error" role="alert">{k.formError}</div> : null}

        <Card title="Announcement bar" actions={<Switch label={a.active ? 'Showing in the shop' : 'Hidden'} checked={a.active} onChange={(v) => setAnn({ active: v })} disabled={ro} />}>
          <div className="stack">
            <div className={`announce-preview${a.active && a.text.trim() ? '' : ' off'}`} aria-label="Preview of the announcement bar">
              <span>{a.text.trim() || 'Your message appears here'}</span>
              {a.href.trim() && isSiteHref(a.href) ? <Icon name="chevronRight" size={14} /> : null}
            </div>
            <p className="muted" style={{ fontSize: 12.5, marginTop: -6 }}>{a.active && a.text.trim() ? 'Preview: this thin bar sits above the shop header on every page.' : 'The bar is hidden in the shop. Switch it on to show the message.'}</p>
            <div className="form-grid">
              <Field label="Message" error={e['announcement.text']} hint={counter(a.text, HOME_LIMITS.announcement)} className="full">
                <Input value={a.text} onChange={(ev) => setAnn({ text: ev.target.value })} maxLength={HOME_LIMITS.announcement} placeholder="Free delivery above ₹25,000 in Hyderabad" />
              </Field>
              <Field label="Link (optional)" error={e['announcement.href']} hint="A shop page such as /shop?cat=sofas, or a full https:// link" className="full">
                <Input value={a.href} onChange={(ev) => setAnn({ href: ev.target.value })} maxLength={300} placeholder="/shop" inputMode="url" />
              </Field>
            </div>
          </div>
        </Card>

        <Card title={`Offer chips (${f.offerChips.length}/${HOME_LIMITS.chips})`} actions={<Button size="sm" icon="plus" disabled={ro || f.offerChips.length >= HOME_LIMITS.chips} onClick={() => setF((s) => ({ ...s, offerChips: [...s.offerChips, blankChip()] }))}>Add offer</Button>}>
          <p className="muted" style={{ marginBottom: 14 }}>Coupon codes shown on the home page for customers to copy. Each code is checked against your <Link to="/coupons">coupons</Link>: a code that is not an active coupon would disappoint customers at checkout.</p>
          {coupons.error ? <div className="callout warn" style={{ marginBottom: 12 }}>Coupons could not be loaded, so codes cannot be checked right now. <button type="button" className="linkbtn" onClick={coupons.reload}>Try again</button></div> : null}
          {flagged ? <div className="callout warn" role="status" style={{ marginBottom: 12 }}><b>{flagged} offer{flagged === 1 ? '' : 's'}</b> {flagged === 1 ? 'uses a code that is' : 'use codes that are'} not an active coupon. Fix the code, switch the coupon on, or remove the offer.</div> : null}
          {!f.offerChips.length ? <p className="muted">No offers. The home page simply leaves this section out.</p> : (
            <ol className="chip-rows">
              {f.offerChips.map((c, i) => {
                const st = chipCouponStatus(c.code, couponList)
                return (
                  <li key={c.id} className="chip-row">
                    <div className="chip-row-head">
                      <b>Offer {i + 1}</b>
                      <span className="row" style={{ gap: 2 }}>
                        <IconButton label={`Move offer ${i + 1} up`} icon="arrowUp" disabled={ro || i === 0} onClick={() => moveChip(i, -1)} />
                        <IconButton label={`Move offer ${i + 1} down`} icon="arrowDown" disabled={ro || i === f.offerChips.length - 1} onClick={() => moveChip(i, 1)} />
                        <IconButton label={`Remove offer ${i + 1}`} icon="trash" danger disabled={ro} onClick={() => setF((s) => ({ ...s, offerChips: s.offerChips.filter((x) => x.id !== c.id) }))} />
                      </span>
                    </div>
                    <div className="chip-grid">
                      <Field label="Coupon code" error={e[`offerChips.${i}.code`]} hint={<span className="row" style={{ gap: 6 }}><Chip tone={st.tone}>{st.label}</Chip></span>}>
                        <Input value={c.code} onChange={(ev) => setChip(c.id, { code: ev.target.value.toUpperCase().replace(/\s/g, '') })} maxLength={HOME_LIMITS.code} className="mono" autoComplete="off" spellCheck={false} placeholder="VIDEM10" />
                      </Field>
                      <Field label="Headline" error={e[`offerChips.${i}.title`]} hint={counter(c.title, HOME_LIMITS.title)}><Input value={c.title} onChange={(ev) => setChip(c.id, { title: ev.target.value })} maxLength={HOME_LIMITS.title} placeholder="10% off" /></Field>
                      <Field label="Small print" error={e[`offerChips.${i}.note`]} hint={counter(c.note, HOME_LIMITS.note)}><Input value={c.note} onChange={(ev) => setChip(c.id, { note: ev.target.value })} maxLength={HOME_LIMITS.note} placeholder="On orders above ₹20,000" /></Field>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
          {f.offerChips.some((c) => c.code.trim() || c.title.trim()) ? (
            <div className="chip-preview" aria-label="Preview of the offers">
              <div className="eyebrow" style={{ marginBottom: 8 }}>Preview</div>
              <div className="chip-preview-list">
                {f.offerChips.filter((c) => c.code.trim() || c.title.trim()).map((c) => (
                  <div key={c.id} className="coupon-card">
                    <div style={{ minWidth: 0 }}><b>{c.title.trim() || 'Headline'}</b>{c.note.trim() ? <span>{c.note.trim()}</span> : null}</div>
                    <span className="code"><code>{c.code.trim() || 'CODE'}</code><i>Copy</i></span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </Card>

        <Card title={`Trust lines (${f.trust.length}/${HOME_LIMITS.trust})`} actions={<Button size="sm" icon="plus" disabled={ro || f.trust.length >= HOME_LIMITS.trust} onClick={() => setF((s) => ({ ...s, trust: [...s.trust, blankTrust()] }))}>Add line</Button>}>
          <p className="muted" style={{ marginBottom: 14 }}>Short promises shown under the home page banner. Only write what is true for every order.</p>
          {!f.trust.length ? <p className="muted">No trust lines. The home page leaves this row out.</p> : (
            <ol className="stack" style={{ gap: 10 }}>
              {f.trust.map((t, i) => (
                <li key={t.id} className="trust-row">
                  <Field label={`Line ${i + 1}`} error={e[`trust.${i}`]} hint={counter(t.text, HOME_LIMITS.trustText)} className="grow"><Input value={t.text} onChange={(ev) => setTrust(t.id, ev.target.value)} maxLength={HOME_LIMITS.trustText} placeholder="Delivered and assembled by our own team" /></Field>
                  <IconButton label={`Remove line ${i + 1}`} icon="trash" danger disabled={ro} onClick={() => setF((s) => ({ ...s, trust: s.trust.filter((x) => x.id !== t.id) }))} />
                </li>
              ))}
            </ol>
          )}
          {f.trust.some((t) => t.text.trim()) ? <ul className="trust-preview" aria-label="Preview of the trust lines">{f.trust.filter((t) => t.text.trim()).map((t) => <li key={t.id}><Icon name="check" size={14} />{t.text.trim()}</li>)}</ul> : null}
        </Card>
      </fieldset>
      <SaveBar canWrite={canWrite} busy={k.busy} dirty={k.dirty} onSave={() => k.save(toast)} onDiscard={k.discard} />
    </>
  )
}
