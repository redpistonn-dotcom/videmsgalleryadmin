import { Link } from 'react-router-dom'
import { GST_RATES, STATES, invoiceNumberPreview, invoiceToBody, invoiceToForm, stateCodeOf, validateInvoice } from '../../lib/settingsForms.js'
import { Card, Field, Input, Select, Textarea, useToast } from '../../ui/index.jsx'
import { SaveBar, counter, useKeyForm } from './shared.jsx'

export default function InvoiceTab({ value, onSaved, onDirty, canWrite }) {
  const toast = useToast()
  const k = useKeyForm({ settingKey: 'invoice', value, toForm: invoiceToForm, toBody: invoiceToBody, validate: validateInvoice, onSaved, onDirty, successText: 'Invoice details saved. New invoices use them; earlier invoices keep what they printed.' })
  const { f, setF, errors: e } = k
  const set = (field) => (ev) => setF((s) => ({ ...s, [field]: ev.target.value }))
  const half = Number(f.defaultGstRate) / 2
  const ro = !canWrite

  return (
    <>
      <fieldset disabled={ro} className="bare stack">
        {k.formError ? <div className="form-error" role="alert">{k.formError}</div> : null}
        <div className="callout info">Prices in the shop already include GST. Invoices split each price into the taxable value and the tax: <b>CGST + SGST</b> when the customer is in the same state as the shop, <b>IGST</b> otherwise. Have your accountant confirm the rates and HSN codes.</div>
        <div className="grid cols-2" style={{ alignItems: 'start' }}>
          <Card title="Seller details">
            <div className="stack">
              <Field label="Legal business name" error={e.legalName} hint="As registered for GST, e.g. Videm Furniture LLP"><Input value={f.legalName} onChange={set('legalName')} maxLength={200} autoComplete="organization" /></Field>
              <Field label="GSTIN" error={e.gstin} hint="15 characters. Leave blank if the shop is not GST registered.">
                <Input value={f.gstin} onChange={(ev) => setF((s) => ({ ...s, gstin: ev.target.value.toUpperCase().replace(/\s/g, '') }))} maxLength={15} className="mono" autoComplete="off" spellCheck={false} placeholder="36ABCDE1234F1Z5" />
              </Field>
              <Field label="Registered address" error={e.address} hint={`Printed under the business name. ${counter(f.address, 500)}`}><Textarea value={f.address} onChange={set('address')} maxLength={500} style={{ minHeight: 96 }} /></Field>
              <div className="form-grid">
                <Field label="State" error={e.stateName} required><Select value={f.stateName} onChange={(ev) => setF((s) => ({ ...s, stateName: ev.target.value, stateCode: stateCodeOf(ev.target.value) }))} placeholder="Choose a state" options={STATES.map((s) => ({ value: s.name, label: s.name }))} /></Field>
                <Field label="GST state code" hint="Filled in from the state"><Input value={f.stateCode} readOnly disabled className="mono" /></Field>
              </div>
            </div>
          </Card>
          <Card title="Tax defaults">
            <div className="stack">
              <div className="form-grid">
                <Field label="Default GST rate" error={e.defaultGstRate} hint="Used when a product has no rate of its own">
                  <Select value={f.defaultGstRate} onChange={set('defaultGstRate')} options={GST_RATES.map((r) => ({ value: String(r), label: `${r}%` }))} />
                </Field>
                <Field label="Default HSN code" error={e.defaultHsn} hint="9403 = furniture"><Input value={f.defaultHsn} onChange={(ev) => setF((s) => ({ ...s, defaultHsn: ev.target.value.replace(/\D/g, '').slice(0, 8) }))} inputMode="numeric" className="mono" /></Field>
              </div>
              {!e.defaultGstRate && Number(f.defaultGstRate) > 0 ? <p className="muted" style={{ fontSize: 13 }}>Same state: CGST {half}% + SGST {half}%. Other states: IGST {f.defaultGstRate}%.</p> : null}
              <Field label="Invoice number prefix" error={e.invoicePrefix} hint={<>Next numbers look like <span className="kbd">{invoiceNumberPreview(f.invoicePrefix)}</span>, counting up without gaps and restarting each April.</>}>
                <Input value={f.invoicePrefix} onChange={(ev) => setF((s) => ({ ...s, invoicePrefix: ev.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2) }))} className="mono" maxLength={2} style={{ maxWidth: 120 }} />
              </Field>
              <Field label="Footer note" error={e.footerNote} hint={`Optional, e.g. bank details or terms. ${counter(f.footerNote, 500)}`}><Textarea value={f.footerNote} onChange={set('footerNote')} maxLength={500} style={{ minHeight: 84 }} /></Field>
              <p className="muted" style={{ fontSize: 13 }}>A product can use a different HSN code or rate: open it under <Link to="/products">Products</Link> and set them on the Pricing tab.</p>
            </div>
          </Card>
        </div>
      </fieldset>
      <SaveBar canWrite={canWrite} busy={k.busy} dirty={k.dirty} onSave={() => k.save(toast)} onDiscard={k.discard} />
    </>
  )
}
