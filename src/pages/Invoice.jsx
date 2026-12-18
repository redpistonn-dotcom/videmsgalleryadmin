// Printable A4 GST tax invoice. Every amount comes from the API (GET /admin/orders/:id/invoice); this page only lays it out.
import { Link, useParams } from 'react-router-dom'
import { api } from '../lib/api.js'
import { formatDate, formatINR, titleCase } from '../lib/format.js'
import { usePageTitle, useQuery } from '../lib/hooks.js'
import { addressLines, formatRate, invoiceErrorText, isIntraState } from '../lib/invoice.js'
import { Button, EmptyState, Icon, LoadingBlock } from '../ui/index.jsx'

const money = (v) => formatINR(v, { fractions: 'always' })

export default function Invoice() {
  const { id } = useParams()
  const q = useQuery((signal) => api.get(`/admin/orders/${encodeURIComponent(id)}/invoice`, undefined, { signal }), [id])
  const inv = q.data?.invoice
  usePageTitle(inv ? `Invoice ${inv.number}` : 'Tax invoice')
  const back = `/orders/${encodeURIComponent(id)}`

  const toolbar = (
    <div className="inv-toolbar no-print">
      <Link to={back} className="btn btn-secondary"><Icon name="arrowLeft" />Back to order</Link>
      {inv ? <span className="muted inv-tip">To save a PDF, choose Print and then “Save as PDF”.</span> : null}
      {inv ? <Button variant="primary" icon="print" onClick={() => window.print()}>Print or save as PDF</Button> : null}
    </div>
  )

  if (!inv) {
    return (
      <div className="inv-page">
        {toolbar}
        <div className="inv-sheet inv-state">
          {q.error ? (
            <EmptyState icon={q.error.status === 409 ? 'clock' : 'alert'} title={q.error.status === 409 ? 'No invoice yet' : 'Could not load the invoice'}
              action={q.error.status === 409 ? <Link to={back} className="btn btn-secondary">Back to order</Link> : <Button icon="refresh" onClick={q.reload}>Try again</Button>}>
              {invoiceErrorText(q.error)}
            </EmptyState>
          ) : <LoadingBlock lines={10} label="Loading invoice" />}
        </div>
      </div>
    )
  }

  const intra = isIntraState(inv)
  const s = inv.seller || {}
  const b = inv.buyer || {}
  const rows = [...(inv.lines || []).map((l, i) => ({ ...l, n: i + 1 })), ...(inv.shipping ? [{ ...inv.shipping, n: (inv.lines || []).length + 1, description: 'Delivery charges', hsn: null, qty: 1, unitPrice: inv.shipping.total, discount: 0, isShipping: true }] : [])]
  const sellerGaps = [!s.legalName && 'legal name', !s.gstin && 'GSTIN', !s.address && 'address'].filter(Boolean)
  const t = inv.totals || {}

  return (
    <div className="inv-page">
      {toolbar}
      {sellerGaps.length ? (
        <div className="callout warn no-print inv-warn" role="note">
          This invoice was issued without the shop’s {sellerGaps.join(', ')}. Add them in <Link to="/settings?tab=invoice">Settings, Invoice &amp; GST</Link>; invoices issued after that will include them (issued invoices never change).
        </div>
      ) : null}
      <article className="inv-sheet" aria-label={`Tax invoice ${inv.number}`}>
        <header className="inv-head">
          <div className="inv-seller">
            <h1 className="inv-legal">{s.legalName || 'Videm’s Gallery'}</h1>
            {addressLines(s.address).map((l, i) => <div key={i}>{l}</div>)}
            {s.stateName ? <div>State: {s.stateName}{s.stateCode ? ` (code ${s.stateCode})` : ''}</div> : null}
            <div><b>GSTIN:</b> <span className="mono">{s.gstin || 'Not registered'}</span></div>
          </div>
          <div className="inv-title">
            <div className="inv-kind">Tax invoice</div>
            <dl className="inv-facts">
              <dt>Invoice no.</dt><dd className="mono">{inv.number}</dd>
              <dt>Invoice date</dt><dd>{formatDate(inv.date)}</dd>
              <dt>Order no.</dt><dd className="mono">{inv.orderNo}</dd>
              <dt>Order date</dt><dd>{formatDate(inv.orderDate)}</dd>
              <dt>Place of supply</dt><dd>{inv.placeOfSupply || '—'}</dd>
            </dl>
          </div>
        </header>

        <section className="inv-parties">
          <div>
            <h2>Bill to / Ship to</h2>
            <div className="inv-buyer-name">{b.name}</div>
            {addressLines(b.address).map((l, i) => <div key={i}>{l}</div>)}
            {b.stateName ? <div>State: {b.stateName}{b.stateCode ? ` (code ${b.stateCode})` : ''}</div> : null}
            {b.phone ? <div>Phone: <span className="mono">{b.phone}</span></div> : null}
            {b.email ? <div className="wrap-anywhere">Email: {b.email}</div> : null}
          </div>
          <div>
            <h2>Tax type</h2>
            <div>{intra ? 'Intra-state supply: CGST + SGST' : 'Inter-state supply: IGST'}</div>
            <div>Payment: {titleCase(inv.paymentStatus || '—')}</div>
            <div className="muted">Prices include GST.</div>
          </div>
        </section>

        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col" className="desc">Item</th>
                <th scope="col">HSN/SAC</th>
                <th scope="col" className="num">Qty</th>
                <th scope="col" className="num">Rate</th>
                <th scope="col" className="num">Discount</th>
                <th scope="col" className="num">Taxable value</th>
                {intra ? <><th scope="col" className="num">CGST</th><th scope="col" className="num">SGST</th></> : <th scope="col" className="num">IGST</th>}
                <th scope="col" className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.n}>
                  <td>{l.n}</td>
                  <td className="desc">{l.description}</td>
                  <td className="mono">{l.hsn || '—'}</td>
                  <td className="num">{l.qty}</td>
                  <td className="num">{money(l.unitPrice)}</td>
                  <td className="num">{Number(l.discount) ? `-${money(l.discount)}` : '—'}</td>
                  <td className="num">{money(l.taxableValue)}</td>
                  {intra ? (
                    <>
                      <td className="num">{money(l.cgst)}<small>{formatRate(l.gstRate / 2)}</small></td>
                      <td className="num">{money(l.sgst)}<small>{formatRate(l.gstRate / 2)}</small></td>
                    </>
                  ) : <td className="num">{money(l.igst)}<small>{formatRate(l.gstRate)}</small></td>}
                  <td className="num"><b>{money(l.total)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section className="inv-bottom">
          <div className="inv-words">
            <h2>Amount in words</h2>
            <p>{t.amountInWords}</p>
            {inv.footerNote ? <p className="inv-note">{inv.footerNote}</p> : null}
          </div>
          <dl className="inv-totals">
            <dt>Taxable value</dt><dd>{money(t.taxableValue)}</dd>
            {intra ? <><dt>CGST</dt><dd>{money(t.cgst)}</dd><dt>SGST</dt><dd>{money(t.sgst)}</dd></> : <><dt>IGST</dt><dd>{money(t.igst)}</dd></>}
            <dt className="grand">Grand total</dt><dd className="grand">{money(t.grandTotal)}</dd>
          </dl>
        </section>

        <footer className="inv-foot">
          <div className="muted">{inv.notes}<br />This is a computer-generated invoice.</div>
          <div className="inv-sign">For {s.legalName || 'Videm’s Gallery'}<span>Authorised signatory</span></div>
        </footer>
      </article>
    </div>
  )
}
