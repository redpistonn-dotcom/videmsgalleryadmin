import { api } from '../../lib/api.js'
import { useQuery } from '../../lib/hooks.js'
import { Button, Card, Chip, EmptyState, ErrorState, Icon, LoadingBlock } from '../../ui/index.jsx'

/** Read-only: which external services the server has credentials for. The API returns yes/no flags only, never values. */
export default function IntegrationsTab() {
  const q = useQuery((signal) => api.get('/admin/integrations/status', undefined, { signal }), [])
  if (q.error && !q.data) {
    if (q.error.status === 404 || q.error.status === 501) return <Card><EmptyState icon="link" title="Status not available yet">This server does not report its integrations yet. Update the backend to the latest version to see them here.</EmptyState></Card>
    return <Card><ErrorState error={q.error} onRetry={q.reload} /></Card>
  }
  if (!q.data) return <Card><LoadingBlock lines={6} label="Checking integrations" /></Card>
  const s = q.data
  const pay = s.payments || {}
  const wa = s.whatsapp || {}
  const mail = s.email || {}
  const storage = s.storage || {}

  const items = [
    {
      key: 'pay', icon: 'card', title: 'Online payments', provider: 'Juspay',
      ok: !!pay.configured, status: pay.configured ? (pay.mode === 'live' ? 'Live: real payments' : 'Sandbox: test payments only') : 'Not set up',
      tone: pay.configured ? (pay.mode === 'live' ? 'ok' : 'warn') : 'neutral',
      what: 'Customers pay by UPI, card or netbanking on the order page.',
      without: 'Orders wait as “Pending payment” and you confirm them by hand after the customer pays you.',
      setup: ['JUSPAY_BASE_URL', 'JUSPAY_MERCHANT_ID', 'JUSPAY_API_KEY', 'JUSPAY_PAYMENT_PAGE_CLIENT_ID', 'JUSPAY_WEBHOOK_USERNAME', 'JUSPAY_WEBHOOK_PASSWORD'],
      extra: pay.configured && pay.mode !== 'live' ? 'Switch JUSPAY_BASE_URL to https://api.juspay.in when Juspay approves the live account.' : null,
    },
    {
      key: 'wa', icon: 'message', title: 'WhatsApp messages', provider: 'Twilio',
      ok: !!wa.configured, status: wa.configured ? 'Connected' : 'Not set up', tone: wa.configured ? 'ok' : 'neutral',
      checks: wa.configured ? [['Login code template', !!wa.otpTemplate], ['Order update template', !!wa.orderTemplate]] : null,
      what: 'Login codes and order updates (confirmed, out for delivery, delivered, cancelled) go to the customer’s WhatsApp.',
      without: 'Messages stay queued on each order and are not sent.',
      setup: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_WHATSAPP_FROM', 'TWILIO_OTP_CONTENT_SID', 'TWILIO_ORDER_CONTENT_SID'],
      extra: wa.configured && (!wa.otpTemplate || !wa.orderTemplate) ? 'WhatsApp only delivers business-started messages through templates Meta has approved. Submit the template texts from the backend README in the Twilio console, then add their Content SIDs.' : null,
    },
    {
      key: 'mail', icon: 'mail', title: 'Email', provider: 'SMTP (Gmail, Zoho, Brevo, SES…)',
      ok: !!mail.configured, status: mail.configured ? 'Connected' : 'Not set up', tone: mail.configured ? 'ok' : 'neutral',
      detail: mail.configured && mail.from ? <>Sends from <b className="wrap-anywhere">{mail.from}</b></> : null,
      what: 'Password-reset emails, order confirmations to customers and a new-order alert to the shop.',
      without: 'Customers cannot reset a forgotten password by email, and no order emails are sent.',
      setup: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'ORDER_ALERT_EMAIL'],
    },
    {
      key: 'img', icon: 'image', title: 'Image storage', provider: { cloudinary: 'Cloudinary', supabase: 'Supabase Storage' }[storage.driver] || 'This server’s disk',
      ok: storage.driver !== 'local', status: storage.driver === 'local' ? 'Local disk' : 'Cloud storage', tone: storage.driver === 'local' ? 'warn' : 'ok',
      what: 'Where uploaded product photos are kept.',
      without: storage.driver === 'local' ? 'Fine for testing. On most hosts the disk is wiped on every deploy, so use cloud storage before going live.' : null,
      setup: storage.driver === 'local' ? ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'] : null,
    },
    {
      key: 'url', icon: 'globe', title: 'Shop web address', provider: 'PUBLIC_BASE_URL',
      ok: !!s.publicBaseUrl, status: s.publicBaseUrl ? 'Set' : 'Not set', tone: s.publicBaseUrl ? 'ok' : 'warn',
      detail: s.publicBaseUrl ? <span className="mono wrap-anywhere">{s.publicBaseUrl}</span> : null,
      what: 'Used in emails, WhatsApp messages, payment return links and the sitemap.',
      without: s.publicBaseUrl ? null : 'Links in messages may point to the wrong address.',
      setup: s.publicBaseUrl ? null : ['PUBLIC_BASE_URL'],
    },
  ]

  return (
    <div className="stack">
      <div className="callout info row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <Icon name="shield" size={18} style={{ flex: 'none', marginTop: 2 }} />
        <span>Keys and passwords live only in the server’s environment file (<span className="kbd">.env</span>) and are never shown here. Whoever hosts the shop adds them; each service starts working after the server restarts, without code changes.</span>
      </div>
      <div className="grid cols-2" style={{ alignItems: 'stretch' }}>
        {items.map((it) => (
          <Card key={it.key} className="integration">
            <div className="int-head">
              <span className={`int-ico${it.ok ? ' ok' : ''}`} aria-hidden="true"><Icon name={it.icon} size={20} /></span>
              <div style={{ minWidth: 0 }}>
                <h2>{it.title}</h2>
                <div className="muted" style={{ fontSize: 12.5 }}>{it.provider}</div>
              </div>
              <Chip tone={it.tone}>{it.status}</Chip>
            </div>
            <p style={{ marginTop: 12 }}>{it.what}</p>
            {it.detail ? <p style={{ marginTop: 6 }}>{it.detail}</p> : null}
            {it.checks ? <ul className="int-checks">{it.checks.map(([l, v]) => <li key={l} className={v ? 'ok-text' : 'warn-text'}><Icon name={v ? 'check' : 'alert'} size={15} />{l}: {v ? 'added' : 'missing'}</li>)}</ul> : null}
            {!it.ok && it.without ? <p className="muted" style={{ marginTop: 6, fontSize: 13 }}><b>Until then:</b> {it.without}</p> : null}
            {it.extra ? <p className="muted" style={{ marginTop: 6, fontSize: 13 }}>{it.extra}</p> : null}
            {it.setup ? (
              <details className="int-setup">
                <summary>{it.ok ? 'Settings used' : 'How to set it up'}</summary>
                <p className="muted" style={{ fontSize: 13, margin: '8px 0 6px' }}>Add these to the server’s <span className="kbd">.env</span> file and restart the server:</p>
                <ul className="tag-list">{it.setup.map((v) => <li key={v} className="kbd">{v}</li>)}</ul>
              </details>
            ) : null}
          </Card>
        ))}
      </div>
      <div><Button size="sm" icon="refresh" onClick={q.reload} loading={q.loading}>Check again</Button></div>
    </div>
  )
}
