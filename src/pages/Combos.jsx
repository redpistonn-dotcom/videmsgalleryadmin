import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { formatINR } from '../lib/format.js'
import { usePageTitle, useQuery } from '../lib/hooks.js'
import { Button, Card, Chip, ConfirmDialog, DataTable, EmptyState, Field, LinkButton, PageHeader, Select, useToast } from '../ui/index.jsx'

const TONE = { active: 'ok', draft: 'warn', archived: 'neutral' }

export default function Combos() {
  usePageTitle('Combos')
  const { can } = useAuth()
  const toast = useToast()
  const nav = useNavigate()
  const { data, error, loading, reload } = useQuery((signal) => api.get('/admin/combos', undefined, { signal }), [])
  const [status, setStatus] = useState('')
  const [rm, setRm] = useState(null)
  const [busy, setBusy] = useState(false)
  const rows = (data?.items || []).filter((c) => !status || c.status === status)

  const archive = async () => {
    setBusy(true)
    try { await api.del(`/admin/combos/${rm.id}`); toast.success(`${rm.name} archived.`); setRm(null); reload() } catch (e) { toast.error(e.message); setRm(null) } finally { setBusy(false) }
  }
  const cols = [
    { key: 'name', header: 'Combo', cell: (c) => <div><Link to={`/combos/${c.id}`} className="cell-main">{c.name}</Link><div className="cell-sub">{c.room || 'No room set'} · /{c.slug}</div></div> },
    { key: 'slots', header: 'Slots', num: true, cell: (c) => c.slots.length },
    { key: 'price', header: 'Price', num: true, cell: (c) => <div><b>{formatINR(c.basePrice)}</b><div className="cell-sub">MRP <s>{formatINR(c.mrp)}</s></div></div> },
    { key: 'status', header: 'Status', cell: (c) => <Chip tone={TONE[c.status]}>{c.status[0].toUpperCase() + c.status.slice(1)}</Chip> },
    { key: 'actions', header: <span className="sr-only">Actions</span>, label: '', cell: (c) => <div className="row" style={{ justifyContent: 'flex-end' }}><LinkButton size="sm" to={`/combos/${c.id}`} icon="edit">{can.write ? 'Edit' : 'View'}</LinkButton>{can.write && c.status !== 'archived' ? <Button size="sm" variant="outline-danger" onClick={() => setRm(c)}>Archive</Button> : null}</div> },
  ]
  return (
    <>
      <PageHeader title="Combos" subtitle="Room sets built from several products. Customers can swap pieces within the options you allow." actions={can.write ? <LinkButton to="/combos/new" variant="primary" icon="plus">Build a combo</LinkButton> : null} />
      <div className="filters"><Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All" options={[{ value: 'active', label: 'Active' }, { value: 'draft', label: 'Draft' }, { value: 'archived', label: 'Archived' }]} /></Field></div>
      <Card pad={false}>
        <DataTable columns={cols} rows={rows} loading={loading} error={error} onRetry={reload} caption="Combos" onRowClick={(c) => nav(`/combos/${c.id}`)}
          empty={<EmptyState icon="combo" title={status ? 'No combos with this status' : 'No combos yet'} action={can.write && !status ? <LinkButton to="/combos/new" variant="primary" icon="plus">Build your first combo</LinkButton> : null}>A combo bundles pieces such as a sofa, table and lamp at one price.</EmptyState>} />
      </Card>
      <ConfirmDialog open={!!rm} title="Archive this combo?" confirmLabel="Archive combo" danger busy={busy} onConfirm={archive} onCancel={() => setRm(null)}><p><b>{rm?.name}</b> will disappear from the shop. Existing orders keep their configuration. You can reactivate it by editing the status.</p></ConfirmDialog>
    </>
  )
}
