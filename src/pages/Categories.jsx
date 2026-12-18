import { useMemo, useState } from 'react'
import { api, uniqueFieldErrors } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { formatNumber, parseIntStrict } from '../lib/format.js'
import { usePageTitle, useQuery } from '../lib/hooks.js'
import { hasErrors, validateCategory } from '../lib/validators.js'
import { Button, Card, Chip, ConfirmDialog, DataTable, EmptyState, Field, IconButton, Input, Modal, PageHeader, Select, Switch, Textarea, useToast } from '../ui/index.jsx'
import { ImageField } from '../ui/ImageField.jsx'

/** Order categories as a tree (parents first, children indented). Pure; exported for tests. */
export function treeOrder(items) {
  const byParent = new Map()
  for (const c of items) { const k = c.parentId && items.some((x) => x.id === c.parentId) ? c.parentId : ''; byParent.set(k, [...(byParent.get(k) || []), c]) }
  const out = []
  const walk = (pid, depth) => { for (const c of byParent.get(pid) || []) { out.push({ ...c, depth }); walk(c.id, depth + 1) } }
  walk('', 0)
  return out
}

const BLANK = { name: '', slug: '', parentId: '', description: '', kind: '', tone: '', imageUrl: '', sortOrder: '0', isActive: true }

export default function Categories() {
  usePageTitle('Categories')
  const { can } = useAuth()
  const toast = useToast()
  const { data, error, loading, reload } = useQuery((signal) => api.get('/admin/categories', undefined, { signal }), [])
  const rows = useMemo(() => treeOrder(data?.items || []), [data])
  const [edit, setEdit] = useState(null)
  const [rm, setRm] = useState(null)
  const [busy, setBusy] = useState(false)

  const del = async () => {
    setBusy(true)
    try { await api.del(`/admin/categories/${rm.id}`); toast.success(`Category “${rm.name}” deleted.`); setRm(null); reload() } catch (e) {
      toast.error(e.code === 'CATEGORY_IN_USE' ? `“${rm.name}” still has products or sub-categories. Move or remove them first.` : e.message); setRm(null)
    } finally { setBusy(false) }
  }

  const cols = [
    { key: 'name', header: 'Category', cell: (c) => <div style={{ paddingLeft: c.depth * 20 }}><span className="cell-main">{c.depth ? '↳ ' : ''}{c.name}</span><div className="cell-sub mono">/{c.slug}</div></div> },
    { key: 'products', header: 'Products', num: true, cell: (c) => formatNumber(c.productCount) },
    { key: 'status', header: 'Status', cell: (c) => <Chip tone={c.isActive ? 'ok' : 'neutral'}>{c.isActive ? 'Visible' : 'Hidden'}</Chip> },
    { key: 'sort', header: 'Order', num: true, cell: (c) => c.sortOrder },
    { key: 'actions', header: <span className="sr-only">Actions</span>, label: '', cell: (c) => can.write ? <div className="row" style={{ justifyContent: 'flex-end' }}><IconButton label={`Edit ${c.name}`} icon="edit" onClick={() => setEdit(c)} /><IconButton label={`Delete ${c.name}`} icon="trash" danger onClick={() => setRm(c)} /></div> : null },
  ]
  return (
    <>
      <PageHeader title="Categories" subtitle="Group products for the shop menu. A category can sit inside another one." actions={can.write ? <Button variant="primary" icon="plus" onClick={() => setEdit({})}>Add category</Button> : null} />
      <Card pad={false}>
        <DataTable columns={cols} rows={rows} loading={loading} error={error} onRetry={reload} caption="Categories" empty={<EmptyState icon="tag" title="No categories yet" action={can.write ? <Button variant="primary" onClick={() => setEdit({})}>Add a category</Button> : null}>Products need a category before they can be added.</EmptyState>} />
      </Card>
      {edit ? <CategoryModal key={edit.id || 'new'} category={edit} all={data?.items || []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); toast.success('Category saved.'); reload() }} /> : null}
      <ConfirmDialog open={!!rm} title="Delete this category?" confirmLabel="Delete category" danger busy={busy} onConfirm={del} onCancel={() => setRm(null)}>
        <p><b>{rm?.name}</b> will be removed. A category that still has products or sub-categories cannot be deleted.</p>
      </ConfirmDialog>
    </>
  )
}

function CategoryModal({ category, all, onClose, onSaved }) {
  const isEdit = !!category.id
  const [f, setF] = useState(isEdit ? { name: category.name || '', slug: category.slug || '', parentId: category.parentId || '', description: category.description || '', kind: category.kind || '', tone: category.tone || '', imageUrl: category.imageUrl || '', sortOrder: String(category.sortOrder ?? 0), isActive: category.isActive } : BLANK)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(f) !== JSON.stringify(isEdit ? { name: category.name || '', slug: category.slug || '', parentId: category.parentId || '', description: category.description || '', kind: category.kind || '', tone: category.tone || '', imageUrl: category.imageUrl || '', sortOrder: String(category.sortOrder ?? 0), isActive: category.isActive } : BLANK)
  const [confirmClose, setConfirmClose] = useState(false)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const parents = all.filter((c) => c.id !== category.id)
  const tryClose = () => (dirty && !busy ? setConfirmClose(true) : onClose())

  const submit = async (e) => {
    e.preventDefault()
    const errs = validateCategory(f)
    setErrors(errs)
    if (hasErrors(errs)) return
    setBusy(true)
    try {
      const body = { name: f.name.trim(), ...(f.slug.trim() ? { slug: f.slug.trim() } : {}), parentId: f.parentId || null, description: f.description.trim() || null, kind: f.kind.trim() || null, tone: f.tone.trim() || null, imageUrl: f.imageUrl.trim() || null, sortOrder: parseIntStrict(f.sortOrder || '0') ?? 0, isActive: f.isActive }
      if (isEdit) await api.put(`/admin/categories/${category.id}`, body)
      else await api.post('/admin/categories', body)
      onSaved()
    } catch (er) {
      const fe = { ...er.fieldErrors, ...uniqueFieldErrors(er) }
      if (er.code === 'CATEGORY_CYCLE') fe.parentId = 'A category cannot be placed inside itself or its own sub-category'
      setErrors({ ...fe, form: Object.keys(fe).length ? undefined : er.message })
    } finally { setBusy(false) }
  }
  return (
    <>
      <Modal open onClose={tryClose} dismissible={!busy} title={isEdit ? 'Edit category' : 'Add category'}
        footer={<><Button onClick={tryClose} disabled={busy}>Cancel</Button><Button variant="primary" type="submit" form="cat-form" loading={busy}>Save category</Button></>}>
        <form id="cat-form" onSubmit={submit} noValidate className="form-grid">
          {errors.form ? <div className="form-error full" role="alert">{errors.form}</div> : null}
          <Field label="Name" error={errors.name} required className="full"><Input value={f.name} onChange={set('name')} maxLength={100} data-autofocus /></Field>
          <Field label="URL slug" error={errors.slug} hint="Blank = generated from the name"><Input value={f.slug} onChange={set('slug')} /></Field>
          <Field label="Parent category" error={errors.parentId}><Select value={f.parentId} onChange={set('parentId')} placeholder="None (top level)" options={parents.map((c) => ({ value: c.id, label: c.name }))} /></Field>
          <Field label="Kind" error={errors.kind} hint="Storefront illustration, e.g. sofa"><Input value={f.kind} onChange={set('kind')} maxLength={40} /></Field>
          <Field label="Accent colour" error={errors.tone} hint="Like #7B1E2E"><Input value={f.tone} onChange={set('tone')} maxLength={7} placeholder="#7B1E2E" /></Field>
          <ImageField label="Category photo" value={f.imageUrl} onChange={(url) => setF((x) => ({ ...x, imageUrl: url }))} error={errors.imageUrl} hint="Shown on the category tile. JPEG, PNG, WebP or GIF, up to 15 MB." />
          <Field label="Description" error={errors.description} className="full"><Textarea value={f.description} onChange={set('description')} maxLength={1000} /></Field>
          <Field label="Display order" error={errors.sortOrder} hint="Lower numbers come first"><Input inputMode="numeric" value={f.sortOrder} onChange={set('sortOrder')} /></Field>
          <div className="field"><span className="label">Visibility</span><Switch label={f.isActive ? 'Visible in the shop' : 'Hidden'} checked={f.isActive} onChange={(v) => setF((s) => ({ ...s, isActive: v }))} /></div>
        </form>
      </Modal>
      <ConfirmDialog open={confirmClose} title="Discard changes?" confirmLabel="Discard" danger onConfirm={onClose} onCancel={() => setConfirmClose(false)}><p>Your edits to this category have not been saved.</p></ConfirmDialog>
    </>
  )
}
