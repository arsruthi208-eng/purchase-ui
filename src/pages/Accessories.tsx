import { useEffect, useState } from 'react'
import { Plus, Pencil, Trash2 } from '../icons'
import { SearchableSelect } from '../components/ui/SearchableSelect'
import { accessoriesApi, accessoryTypesApi, type Accessory, type AccessoryType, type CreateAccessoryRequest } from '../api/accessories'
import { purchasePartiesApi, type PurchaseParty } from '../api/purchaseParties'
import { Modal, FormError, FormActions, statusBadge, LoadError, FilterBar, PresetOrCustomSelect } from '../components/ui'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { useAuth } from '../context/AuthContext'
import { shortUnit, UOM_PRESETS } from '../utils/units'

const empty: CreateAccessoryRequest = {
  accessoryName: '', typeId: '', unitOfMeasure: 'PCS', partyId: '', minStock: undefined,
}

export default function Accessories() {
  const { user } = useAuth()
  const role = user?.role ?? ''
  const [items, setItems] = useState<Accessory[]>([])
  const [types, setTypes] = useState<AccessoryType[]>([])
  const [parties, setParties] = useState<PurchaseParty[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [partyFilter, setPartyFilter] = useState('')
  const [uomFilter, setUomFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Accessory | null>(null)
  const [form, setForm] = useState<CreateAccessoryRequest>(empty)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { dialog, showError, showConfirm } = useAlertDialog()

  const load = () => {
    setLoading(true)
    setLoadError('')
    Promise.all([accessoriesApi.list(), accessoryTypesApi.list(), purchasePartiesApi.list('ACCESSORY')])
      .then(([a, t, p]) => { setItems(a); setTypes(t); setParties(p) })
      .catch((e: Error) => setLoadError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const categories = Array.from(new Set(items.map(a => a.categoryName).filter(Boolean))).sort()
  // Presets + any units already saved on accessories (so custom units stay filterable)
  const uomOptions = Array.from(new Set([...UOM_PRESETS, ...items.map(a => a.unitOfMeasure).filter(Boolean)])).sort()

  const filtered = items.filter(a => {
    const matchSearch = !search ||
      a.accessoryName.toLowerCase().includes(search.toLowerCase()) ||
      a.accessoryCode.toLowerCase().includes(search.toLowerCase()) ||
      a.typeName.toLowerCase().includes(search.toLowerCase()) ||
      (a.partyNames ?? []).some(p => p.toLowerCase().includes(search.toLowerCase()))
    const matchCat = !categoryFilter || a.categoryName === categoryFilter
    const matchType = !typeFilter || a.typeId === typeFilter
    const matchParty = !partyFilter || (a.partyIds ?? []).includes(partyFilter)
    const matchUom = !uomFilter || a.unitOfMeasure === uomFilter
    const matchStatus = !statusFilter || a.status === statusFilter
    return matchSearch && matchCat && matchType && matchParty && matchUom && matchStatus
  })

  const openCreate = () => {
    setEditing(null)
    setForm({ ...empty, typeId: types[0]?.id ?? '' })
    setError('')
    setShowForm(true)
  }

  const openEdit = (a: Accessory) => {
    setEditing(a)
    setForm({
      accessoryName: a.accessoryName,
      typeId: a.typeId,
      unitOfMeasure: a.unitOfMeasure,
      partyId: a.partyIds?.[0] ?? '',
      minStock: a.minStock ?? undefined,
    })
    setError('')
    setShowForm(true)
  }

  const save = async () => {
    const uom = form.unitOfMeasure.trim().toUpperCase()
    if (!form.accessoryName.trim() || !form.typeId || !uom) {
      setError('Name, type, and unit of measure are required'); return
    }
    setSaving(true); setError('')
    try {
      const payload = {
        accessoryName: form.accessoryName,
        typeId: form.typeId,
        unitOfMeasure: uom,
        partyId: form.partyId || undefined,
        minStock: form.minStock ?? null,
      }
      if (editing) await accessoriesApi.update(editing.id, payload)
      else await accessoriesApi.create({ ...form, unitOfMeasure: uom, partyId: form.partyId || undefined, minStock: form.minStock ?? null })
      setShowForm(false); load()
    } catch (e: any) {
      if (isForbiddenError(e)) showError('Access Denied', PERMISSION_DENIED_MSG)
      else setError(e.message)
    } finally { setSaving(false) }
  }

  const deactivate = (id: string) => {
    showConfirm(
      'Deactivate Accessory',
      'This accessory will be hidden from new entries. Existing records are unaffected.',
      async () => { try { await accessoriesApi.deactivate(id); load() } catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Deactivate Failed', e.message) } }
    )
  }

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div>
          <div className="page-title">Accessories</div>
          <div className="page-subtitle">{items.length} active accessories</div>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} />Add Accessory</button>
      </div>

      {showForm && (
        <Modal title={editing ? 'Edit Accessory' : 'Add Accessory'} onClose={() => setShowForm(false)}>
          <FormError message={error} />
          <div className="form-group">
            <label>Accessory Name *</label>
            <input value={form.accessoryName} onChange={e => setForm(p => ({ ...p, accessoryName: e.target.value }))} />
          </div>
          <div className="form-group">
            <label>Type *</label>
            <SearchableSelect
              value={form.typeId}
              onChange={v => setForm(p => ({ ...p, typeId: v }))}
              placeholder="Select type"
              options={types.map(t => ({ value: t.id, label: t.categoryName ? `${t.categoryName} / ${t.typeName}` : t.typeName }))}
            />
          </div>
          <div className="form-group">
            <label>Unit of Measure *</label>
            <PresetOrCustomSelect
              value={form.unitOfMeasure ?? ''}
              onChange={v => setForm(p => ({ ...p, unitOfMeasure: v }))}
              presets={[...UOM_PRESETS]}
              placeholder="Unit"
              customLabel="Enter custom unit…"
              customPlaceholder="e.g. MTR, DOZEN"
              maxLength={20}
              transform={v => v.toUpperCase()}
            />
          </div>
          <div className="form-group">
            <label>Minimum limit ({shortUnit(form.unitOfMeasure)}) <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>— low-stock warning threshold</span></label>
            <input
              type="number"
              step="any"
              min="0"
              placeholder="e.g. 100"
              value={form.minStock ?? ''}
              onChange={e => setForm(p => ({ ...p, minStock: e.target.value === '' ? undefined : Number(e.target.value) }))}
            />
          </div>
          <div className="form-group">
            <label>Purchase Party</label>
            <SearchableSelect
              value={form.partyId ?? ''}
              onChange={v => setForm(p => ({ ...p, partyId: v }))}
              placeholder="Select party"
              options={parties.map(p => ({ value: p.id, label: p.partyName }))}
            />
          </div>
          <FormActions onCancel={() => setShowForm(false)} onSave={save} saving={saving} />
        </Modal>
      )}

      <div className="card">
        <FilterBar
          filters={[
            { label: 'Category', options: categories.map(c => ({ value: c, label: c })), value: categoryFilter, onChange: setCategoryFilter, allLabel: 'All categories' },
            { label: 'Type', options: types.map(t => ({ value: t.id, label: t.typeName })), value: typeFilter, onChange: setTypeFilter, allLabel: 'All types' },
            { label: 'Party', options: parties.map(p => ({ value: p.id, label: p.partyName })), value: partyFilter, onChange: setPartyFilter, allLabel: 'All parties' },
            { label: 'UOM', options: uomOptions.map(u => ({ value: u, label: u })), value: uomFilter, onChange: setUomFilter, allLabel: 'All UOM' },
            { label: 'Status', options: [{ value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive' }], value: statusFilter, onChange: setStatusFilter, allLabel: 'All statuses' },
          ]}
          search={{ placeholder: 'Name, code, type, party…', value: search, onChange: setSearch }}
          count={filtered.length} countLabel="accessories"
        />
        {loadError ? (
          <LoadError message={loadError} onRetry={load} />
        ) : loading ? <div className="loading">Loading…</div> : (
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Type</th>
                <th>Category</th>
                <th>Purchase Party</th>
                <th>UOM</th>
                <th style={{ textAlign: 'right' }}>Min limit</th>
                <th>Status</th>
                <th style={{ width: 80 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={9}><div className="empty-state">No accessories found</div></td></tr>
              ) : filtered.map(a => (
                <tr key={a.id}>
                  <td style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text-muted)' }}>{a.accessoryCode}</td>
                  <td style={{ fontWeight: 500 }}>{a.accessoryName}</td>
                  <td>{a.typeName}</td>
                  <td style={{ color: 'var(--text-muted)', fontSize: 13 }}>{a.categoryName}</td>
                  <td style={{ fontSize: 12, maxWidth: 180 }}>{(a.partyNames && a.partyNames.length) ? a.partyNames.join(', ') : '—'}</td>
                  <td>{a.unitOfMeasure}</td>
                  <td style={{ textAlign: 'right' }}>{a.minStock != null ? a.minStock.toLocaleString() : '—'}</td>
                  <td><span className={`badge ${statusBadge(a.status)}`}>{a.status}</span></td>
                  <td>
                    <div className="flex gap-2">
                      <button className="btn-icon" title="Edit" onClick={() => openEdit(a)}><Pencil size={14} /></button>
                      {role !== 'PURCHASER' && (
                        <button className="btn-icon" title="Deactivate" onClick={() => deactivate(a.id)}><Trash2 size={14} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
