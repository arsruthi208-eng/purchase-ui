import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2 } from '../icons'
import { SearchableSelect } from '../components/ui/SearchableSelect'
import { packingApi, type PackingEntry, type CreatePackingRequest, type CreatePackingItemRequest } from '../api/packing'
import { schoolsApi, type School } from '../api/schools'
import { schoolOrdersApi, type SchoolOrderSummary, type SchoolOrderDetail } from '../api/schoolOrders'
import { stylesApi, type Style } from '../api/styles'
import { Modal, FormError, FormActions, statusBadge, today, LoadError, FilterBar, SortableTh } from '../components/ui'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'

type Line = CreatePackingItemRequest & { _styleLabel?: string }

const emptyLine = (): Line => ({
  styleId: '', gender: 'BOYS', standard: '', quantity: 0,
})

const STATUS_OPEN = 'OPEN_FOR_PACKING'
const STATUS_PACKED = 'PACKED'

function statusLabel(s: string) {
  if (s === STATUS_OPEN) return 'OPEN FOR PACKING'
  if (s === STATUS_PACKED) return 'PACKED'
  if (s === 'CONFIRMED') return 'CONFIRMED'
  return s
}

function statusColor(s: string): string {
  if (s === STATUS_PACKED) return 'badge-success'
  if (s === STATUS_OPEN) return 'badge-warning'
  return 'badge-info'
}

export default function Packing() {
  const navigate = useNavigate()
  const [items, setItems] = useState<PackingEntry[]>([])
  const [schools, setSchools] = useState<School[]>([])
  const [schoolOrders, setSchoolOrders] = useState<SchoolOrderSummary[]>([])
  const [styles, setStyles] = useState<Style[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [schoolFilter, setSchoolFilter] = useState('')
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [fullyPackedIds, setFullyPackedIds] = useState<Set<string>>(new Set())
  const [alreadyPackedMap, setAlreadyPackedMap] = useState<Record<string, number>>({})

  const [form, setForm] = useState<CreatePackingRequest>({
    schoolId: '', packingDate: today(), items: [emptyLine()],
  })
  const [lines, setLines] = useState<Line[]>([emptyLine()])
  const [lockedSchoolId, setLockedSchoolId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [showConfirmPopup, setShowConfirmPopup] = useState(false)
  const { dialog, showError, showConfirm } = useAlertDialog()

  const confirmedOrders = schoolOrders.filter(o =>
    o.status === 'CONFIRMED' && !fullyPackedIds.has(o.id)
  )

  const load = () => {
    setLoading(true)
    setLoadError('')
    packingApi.list()
      .then(setItems)
      .catch((e: Error) => setLoadError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  useEffect(() => {
    schoolsApi.list().then(setSchools)
    schoolOrdersApi.list().then(setSchoolOrders)
    stylesApi.list().then(setStyles)
    packingApi.fullyPackedOrderIds()
      .then(ids => setFullyPackedIds(new Set(ids)))
      .catch(() => {/* ignore */})
  }, [])

  const openCreate = () => {
    const firstSchool = schools[0]?.id ?? ''
    setForm({ schoolId: firstSchool, packingDate: today(), items: [] })
    setLines([emptyLine()])
    setLockedSchoolId('')
    setAlreadyPackedMap({})
    setError('')
    setShowForm(true)
  }

  const onSchoolOrderChange = async (soId: string) => {
    if (!soId) {
      setLockedSchoolId('')
      setAlreadyPackedMap({})
      setForm(p => ({ ...p, schoolOrderId: undefined }))
      setLines([emptyLine()])
      return
    }
    try {
      const [detail, packedQty]: [SchoolOrderDetail, Record<string, number>] = await Promise.all([
        schoolOrdersApi.getById(soId),
        packingApi.packedQuantities(soId).catch(() => ({})),
      ])

      // group by style+gender+standard
      const grouped = new Map<string, { styleId: string; styleName: string; gender: string; standard: string; orderedQuantity: number }>()
      detail.items.forEach(item => {
        const key = `${item.styleId}|${item.gender}|${item.standard}`
        const existing = grouped.get(key)
        if (existing) {
          existing.orderedQuantity += item.quantity
        } else {
          grouped.set(key, {
            styleId: item.styleId,
            styleName: (styles.find(s => s.id === item.styleId)?.styleName ?? item.styleId),
            gender: item.gender,
            standard: item.standard,
            orderedQuantity: item.quantity,
          })
        }
      })

      const autoLines: Line[] = Array.from(grouped.values()).map(g => {
        const key = `${g.styleId}|${g.gender}|${g.standard}`
        const alreadyPacked = packedQty[key] ?? 0
        const remaining = Math.max(0, g.orderedQuantity - alreadyPacked)
        return {
          styleId: g.styleId,
          _styleLabel: g.styleName,
          gender: g.gender,
          standard: g.standard,
          orderedQuantity: g.orderedQuantity,
          quantity: remaining,
        }
      })

      setAlreadyPackedMap(packedQty)
      setLockedSchoolId(detail.schoolId)
      setForm(p => ({ ...p, schoolOrderId: soId, schoolId: detail.schoolId }))
      setLines(autoLines.length > 0 ? autoLines : [emptyLine()])
    } catch (e: any) {
      setError(e.message ?? 'Failed to load school order')
    }
  }

  const updateLine = (idx: number, patch: Partial<Line>) =>
    setLines(prev => prev.map((l, i) => i === idx ? { ...l, ...patch } : l))

  const removeLine = (idx: number) =>
    setLines(prev => prev.filter((_, i) => i !== idx))

  // Compute derived balance for display
  const lineWithBalance = lines.map(l => {
    if (l.orderedQuantity == null) return { ...l, balance: undefined }
    const key = `${l.styleId}|${l.gender}|${l.standard}`
    const alreadyPacked = alreadyPackedMap[key] ?? 0
    const balance = l.orderedQuantity - alreadyPacked - (l.quantity || 0)
    return { ...l, balance }
  })

  const derivedStatus = lineWithBalance.some(l => (l.balance ?? 0) > 0) ? STATUS_OPEN : STATUS_PACKED

  const presave = () => {
    if (!form.schoolId || !form.packingDate) { setError('School and date are required'); return }
    if (lines.some(l => !l.styleId || !l.quantity)) {
      setError('Each line needs a style and delivered quantity > 0'); return
    }
    setError('')
    setShowConfirmPopup(true)
  }

  const doSave = async () => {
    setSaving(true)
    try {
      await packingApi.create({
        ...form,
        items: lines.map(({ _styleLabel: _, ...rest }) => rest),
      })
      setShowConfirmPopup(false)
      setShowForm(false)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const deleteEntry = (p: PackingEntry, e: React.MouseEvent) => {
    e.stopPropagation()
    showConfirm(
      'Delete Packing Entry',
      `Permanently delete ${p.packingNumber}? This cannot be undone.`,
      async () => {
        try { await packingApi.delete(p.id); load() }
        catch (err: any) { isForbiddenError(err) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Delete Failed', err.response?.data?.message ?? err.message) }
      }
    )
  }

  const [sortDesc, setSortDesc] = useState(true)
  const filtered = items.filter(r => {
    if (statusFilter && r.status !== statusFilter) return false
    if (schoolFilter && r.schoolName !== schoolFilter) return false
    if (search) {
      const q = search.toLowerCase()
      if (!(r.packingNumber.toLowerCase().includes(q) || r.schoolName.toLowerCase().includes(q))) return false
    }
    return true
  })
  const sorted = [...filtered].sort((a, b) =>
    sortDesc ? b.packingDate.localeCompare(a.packingDate) : a.packingDate.localeCompare(b.packingDate)
  )

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div>
          <div className="page-title">Packing</div>
          <div className="page-subtitle">{items.length} packing entries</div>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} />New Packing</button>
      </div>

      {/* ── New Packing Modal ──────────────────────────────────────────── */}
      {showForm && (
        <Modal title="New Packing Entry" onClose={() => setShowForm(false)} width={760}>
          <FormError message={error} />

          {/* Header fields */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
            <div className="form-group">
              <label>School Order <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
              <SearchableSelect
                value={form.schoolOrderId ?? ''}
                onChange={onSchoolOrderChange}
                placeholder="None — manual entry"
                options={confirmedOrders.map(o => ({ value: o.id, label: `${o.orderNumber} — ${o.schoolName}`, sublabel: o.subject }))}
              />
            </div>
            <div className="form-group">
              <label>School *</label>
              {lockedSchoolId ? (
                <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 14, fontWeight: 500 }}>
                  {schools.find(s => s.id === lockedSchoolId)?.schoolName ?? lockedSchoolId}
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>from school order</span>
                </div>
              ) : (
                <SearchableSelect
                  value={form.schoolId}
                  onChange={v => setForm(p => ({ ...p, schoolId: v }))}
                  placeholder="Select school"
                  options={schools.map(s => ({ value: s.id, label: s.schoolName }))}
                />
              )}
            </div>
            <div className="form-group">
              <label>Packing Date *</label>
              <input type="date" value={form.packingDate} onChange={e => setForm(p => ({ ...p, packingDate: e.target.value }))} />
            </div>
          </div>

          {/* Manual order ref — only when no school order */}
          {!form.schoolOrderId && (
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label>Manual Order Reference <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
              <input
                placeholder="e.g. Lot #12 or Verbal order ref"
                value={form.manualOrderRef ?? ''}
                onChange={e => setForm(p => ({ ...p, manualOrderRef: e.target.value || undefined }))}
              />
            </div>
          )}

          {/* Items table */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>Packing Items</span>
            {form.schoolOrderId && (
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Auto-filled from school order — edit delivered qty as needed</span>
            )}
          </div>

          {/* Column headers */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 80px 80px 80px 32px', gap: 6, marginBottom: 4 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>STYLE</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>GENDER</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>STD</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textAlign: 'right' }}>ORDERED</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textAlign: 'right' }}>PACKED</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textAlign: 'right' }}>BALANCE</span>
            <span />
          </div>

          {lineWithBalance.map((line, idx) => (
            <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 80px 80px 80px 32px', gap: 6, marginBottom: 6, alignItems: 'center' }}>
              {/* Style */}
              {line._styleLabel ? (
                <div style={{ padding: '7px 10px', borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 13, fontWeight: 500 }}>
                  {line._styleLabel}
                </div>
              ) : (
                <SearchableSelect
                  value={line.styleId}
                  onChange={v => updateLine(idx, { styleId: v })}
                  placeholder="Style"
                  options={styles.map(s => ({ value: s.id, label: `${s.styleCode} — ${s.styleName}` }))}
                />
              )}

              {/* Gender */}
              {form.schoolOrderId ? (
                <div style={{ padding: '7px 10px', borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 13 }}>
                  {line.gender}
                </div>
              ) : (
                <select value={line.gender} onChange={e => updateLine(idx, { gender: e.target.value })}>
                  <option value="BOYS">BOYS</option>
                  <option value="GIRLS">GIRLS</option>
                  <option value="UNISEX">UNISEX</option>
                </select>
              )}

              {/* Standard */}
              <input placeholder="Std" value={line.standard} onChange={e => updateLine(idx, { standard: e.target.value })} />

              {/* Ordered qty */}
              <div style={{ textAlign: 'right', padding: '7px 10px', borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 13, color: 'var(--text-muted)' }}>
                {line.orderedQuantity ?? '—'}
              </div>

              {/* Delivered qty — editable */}
              <input
                type="number"
                min={0}
                style={{ textAlign: 'right' }}
                placeholder="0"
                value={line.quantity || ''}
                onChange={e => updateLine(idx, { quantity: Number(e.target.value) })}
              />

              {/* Balance */}
              {line.balance != null ? (
                <div style={{
                  textAlign: 'right', padding: '7px 10px', borderRadius: 6,
                  background: line.balance > 0 ? '#fef3c7' : '#d1fae5',
                  border: `1px solid ${line.balance > 0 ? '#fcd34d' : '#6ee7b7'}`,
                  fontSize: 13, fontWeight: 600,
                  color: line.balance > 0 ? '#92400e' : '#065f46',
                }}>
                  {line.balance}
                </div>
              ) : (
                <div style={{ textAlign: 'right', padding: '7px 10px', fontSize: 13, color: 'var(--text-muted)' }}>—</div>
              )}

              <button
                className="btn-icon"
                title="Remove line"
                disabled={lines.length === 1}
                onClick={() => removeLine(idx)}
                style={{ color: lines.length === 1 ? '#d1d5db' : '#dc2626' }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}

          <button
            type="button"
            className="btn btn-sm btn-secondary"
            style={{ marginTop: 4 }}
            onClick={() => setLines(p => [...p, emptyLine()])}
          >
            + Add line
          </button>

          <FormActions onCancel={() => setShowForm(false)} onSave={presave} saving={saving} saveLabel="Review & Save" />
        </Modal>
      )}

      {/* ── Confirmation Popup ─────────────────────────────────────────── */}
      {showConfirmPopup && (
        <Modal title="Confirm Packing Entry" onClose={() => setShowConfirmPopup(false)} width={620}>
          <FormError message={error} />

          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>Review the packing summary before saving:</div>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--border)' }}>
                  <th style={{ textAlign: 'left', padding: '6px 8px', fontWeight: 600 }}>Style</th>
                  <th style={{ textAlign: 'center', padding: '6px 8px', fontWeight: 600 }}>Gender</th>
                  <th style={{ textAlign: 'center', padding: '6px 8px', fontWeight: 600 }}>Std</th>
                  <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 600 }}>Ordered</th>
                  <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 600 }}>Packed</th>
                  <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 600 }}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {lineWithBalance.map((l, i) => {
                  const style = styles.find(s => s.id === l.styleId)
                  return (
                    <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '6px 8px', fontWeight: 500 }}>{l._styleLabel ?? style?.styleName ?? l.styleId}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'center' }}>{l.gender}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'center' }}>{l.standard || '—'}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', color: 'var(--text-muted)' }}>{l.orderedQuantity ?? '—'}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 600, color: 'var(--navy)' }}>{l.quantity}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, color: (l.balance ?? 0) > 0 ? '#92400e' : '#065f46' }}>
                        {l.balance ?? '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Overall status */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderRadius: 8, background: derivedStatus === STATUS_PACKED ? '#d1fae5' : '#fef3c7', border: `1px solid ${derivedStatus === STATUS_PACKED ? '#6ee7b7' : '#fcd34d'}` }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 2 }}>Entry will be saved as</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: derivedStatus === STATUS_PACKED ? '#065f46' : '#92400e' }}>
                {derivedStatus === STATUS_PACKED ? 'PACKED' : 'OPEN FOR PACKING'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {derivedStatus === STATUS_PACKED
                  ? 'All ordered quantities have been packed.'
                  : 'Some items have remaining balance — this order is not fully packed yet.'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
            <button className="btn btn-secondary" onClick={() => setShowConfirmPopup(false)}>Back to Edit</button>
            <button className="btn btn-primary" disabled={saving} onClick={doSave}>
              {saving ? 'Saving…' : `Save as ${derivedStatus === STATUS_PACKED ? 'PACKED' : 'OPEN FOR PACKING'}`}
            </button>
          </div>
        </Modal>
      )}

      {/* ── List Table ────────────────────────────────────────────────── */}
      <div className="card">
        <FilterBar
          filters={[
            { label: 'School', options: Array.from(new Set(items.map(i => i.schoolName))).sort().map(n => ({ value: n, label: n })), value: schoolFilter, onChange: setSchoolFilter, allLabel: 'All schools' },
            {
              label: 'Status',
              options: [
                { value: STATUS_OPEN, label: 'Open for Packing' },
                { value: STATUS_PACKED, label: 'Packed' },
                { value: 'CONFIRMED', label: 'Confirmed (legacy)' },
              ],
              value: statusFilter, onChange: setStatusFilter, allLabel: 'All statuses',
            },
          ]}
          search={{ placeholder: 'Packing #, school…', value: search, onChange: setSearch }}
          count={filtered.length} countLabel="entries"
        />
        {loadError ? (
          <LoadError message={loadError} onRetry={load} />
        ) : loading ? <div className="loading">Loading…</div> : (
          <table>
            <thead>
              <tr>
                <th>Packing #</th>
                <th>School</th>
                <th>Order</th>
                <SortableTh label="Date" desc={sortDesc} onToggle={() => setSortDesc(p => !p)} />
                <th>Items</th>
                <th>Status</th>
                <th style={{ width: 80 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={7}><div className="empty-state">No packing entries yet</div></td></tr>
              ) : sorted.map(p => (
                <tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/packing/${p.id}`)}>
                  <td style={{ fontWeight: 600, color: 'var(--navy)' }}>{p.packingNumber}</td>
                  <td>{p.schoolName}</td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{p.schoolOrderNumber ?? p.manualOrderRef ?? '—'}</td>
                  <td>{p.packingDate}</td>
                  <td>{p.items?.length ?? 0}</td>
                  <td><span className={`badge ${statusColor(p.status)}`}>{statusLabel(p.status)}</span></td>
                  <td onClick={e => e.stopPropagation()}>
                    <button
                      className="btn-icon"
                      title="Delete packing entry"
                      style={{ color: '#dc2626' }}
                      onClick={e => deleteEntry(p, e)}
                    >
                      <Trash2 size={14} />
                    </button>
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
