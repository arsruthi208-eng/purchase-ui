import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2 } from '../icons'
import { SearchableSelect } from '../components/ui/SearchableSelect'
import { dispatchApi, type DispatchEntry, type CreateDispatchRequest, type CreateDispatchItemRequest } from '../api/dispatch'
import { schoolsApi, type School } from '../api/schools'
import { schoolOrdersApi, type SchoolOrderSummary, type SchoolOrderDetail } from '../api/schoolOrders'
import { stylesApi, type Style } from '../api/styles'
import { Modal, FormError, FormActions, statusBadge, today, LoadError, FilterBar, SortableTh } from '../components/ui'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'

type Line = CreateDispatchItemRequest & { _styleLabel?: string; _soLabel?: string }

const emptyLine = (): Line => ({ styleId: '', gender: 'BOYS', standard: '', quantity: 0 })

const PARCEL_PRESETS = ['MSS PARCEL SERVICE', 'DTDC', 'Blue Dart', 'Delhivery', 'Ekart', 'India Post']

export default function Dispatch() {
  const navigate = useNavigate()
  const [items, setItems] = useState<DispatchEntry[]>([])
  const [schools, setSchools] = useState<School[]>([])
  const [schoolOrders, setSchoolOrders] = useState<SchoolOrderSummary[]>([])
  const [styles, setStyles] = useState<Style[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [schoolFilter, setSchoolFilter] = useState('')
  const [search, setSearch] = useState('')
  const [fullyDispatchedIds, setFullyDispatchedIds] = useState<Set<string>>(new Set())

  const { dialog, showError, showConfirm } = useAlertDialog()
  const [showForm, setShowForm] = useState(false)
  const [showConfirmPopup, setShowConfirmPopup] = useState(false)

  // Form state
  const [selectedSchoolOrderIds, setSelectedSchoolOrderIds] = useState<string[]>([])
  const [manualSchoolId, setManualSchoolId] = useState('')
  const [dispatchDate, setDispatchDate] = useState(today())
  const [deliveryMode, setDeliveryMode] = useState<'DIRECT' | 'PARCEL'>('DIRECT')
  const [vehicleNumber, setVehicleNumber] = useState('')
  const [driverName, setDriverName] = useState('')
  const [lrNumber, setLrNumber] = useState('')
  const [parcelService, setParcelService] = useState('')
  const [bundleCount, setBundleCount] = useState<number | ''>('')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [lines, setLines] = useState<Line[]>([emptyLine()])

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Available school orders (not fully dispatched, not already selected)
  const availableOrders = schoolOrders.filter(o =>
    o.status === 'CONFIRMED' && !fullyDispatchedIds.has(o.id) && !selectedSchoolOrderIds.includes(o.id)
  )

  const load = () => {
    setLoading(true)
    setLoadError('')
    dispatchApi.list()
      .then(setItems)
      .catch((e: Error) => setLoadError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  useEffect(() => {
    schoolsApi.list().then(setSchools)
    schoolOrdersApi.list().then(setSchoolOrders)
    stylesApi.list().then(setStyles)
    dispatchApi.fullyDispatchedOrderIds()
      .then(ids => setFullyDispatchedIds(new Set(ids)))
      .catch(() => {/* ignore */})
  }, [])

  const resetForm = () => {
    setSelectedSchoolOrderIds([])
    setManualSchoolId(schools[0]?.id ?? '')
    setDispatchDate(today())
    setDeliveryMode('DIRECT')
    setVehicleNumber('')
    setDriverName('')
    setLrNumber('')
    setParcelService('')
    setBundleCount('')
    setDeliveryAddress('')
    setLines([emptyLine()])
    setError('')
  }

  const openCreate = () => {
    resetForm()
    setShowForm(true)
  }

  const addSchoolOrder = async (soId: string) => {
    if (!soId || selectedSchoolOrderIds.includes(soId)) return
    try {
      const detail: SchoolOrderDetail = await schoolOrdersApi.getById(soId)
      setSelectedSchoolOrderIds(prev => [...prev, soId])

      // group items by style+gender+standard for this order
      const grouped = new Map<string, Line>()
      detail.items.forEach(item => {
        const key = `${item.styleId}|${item.gender}|${item.standard}|${soId}`
        const existing = grouped.get(key)
        if (existing) {
          existing.quantity += item.quantity
        } else {
          grouped.set(key, {
            styleId: item.styleId,
            schoolOrderId: soId,
            gender: item.gender,
            standard: item.standard,
            quantity: item.quantity,
            _styleLabel: styles.find(s => s.id === item.styleId)?.styleName,
            _soLabel: `${detail.orderNumber}`,
          })
        }
      })

      const newLines = Array.from(grouped.values())
      setLines(prev => {
        // remove old empty placeholder if it's the only line and empty
        const cleanPrev = prev.length === 1 && !prev[0].styleId ? [] : prev
        return [...cleanPrev, ...newLines]
      })

      // lock school from first order
      if (selectedSchoolOrderIds.length === 0) {
        setManualSchoolId(detail.schoolId)
      }
    } catch (e: any) {
      setError(e.message ?? 'Failed to load school order')
    }
  }

  const removeSchoolOrder = (soId: string) => {
    setSelectedSchoolOrderIds(prev => prev.filter(id => id !== soId))
    setLines(prev => {
      const remaining = prev.filter(l => l.schoolOrderId !== soId)
      return remaining.length > 0 ? remaining : [emptyLine()]
    })
  }

  const updateLine = (idx: number, patch: Partial<Line>) =>
    setLines(prev => prev.map((l, i) => i === idx ? { ...l, ...patch } : l))

  const removeLine = (idx: number) =>
    setLines(prev => { const n = prev.filter((_, i) => i !== idx); return n.length > 0 ? n : [emptyLine()] })

  // Determine school from first linked school order or manual selection
  const resolvedSchoolId = (() => {
    if (selectedSchoolOrderIds.length > 0) {
      const firstOrder = schoolOrders.find(o => o.id === selectedSchoolOrderIds[0])
      return firstOrder?.schoolId ?? manualSchoolId
    }
    return manualSchoolId
  })()

  const presave = () => {
    if (!resolvedSchoolId || !dispatchDate) { setError('School and date are required'); return }
    if (lines.some(l => !l.styleId || !l.quantity)) {
      setError('Each line needs a style and quantity > 0'); return
    }
    if (deliveryMode === 'DIRECT' && !vehicleNumber) { setError('Vehicle number is required for direct delivery'); return }
    if (deliveryMode === 'PARCEL' && !lrNumber) { setError('LR number is required for parcel delivery'); return }
    setError('')
    setShowConfirmPopup(true)
  }

  const doSave = async () => {
    setSaving(true)
    try {
      const payload: CreateDispatchRequest = {
        schoolId: resolvedSchoolId,
        dispatchDate,
        deliveryMode,
        vehicleNumber: deliveryMode === 'DIRECT' ? vehicleNumber || undefined : undefined,
        driverName: deliveryMode === 'DIRECT' ? driverName || undefined : undefined,
        lrNumber: deliveryMode === 'PARCEL' ? lrNumber || undefined : undefined,
        parcelService: deliveryMode === 'PARCEL' ? parcelService || undefined : undefined,
        bundleCount: bundleCount !== '' ? Number(bundleCount) : undefined,
        deliveryAddress: deliveryAddress || undefined,
        items: lines
          .filter(l => l.styleId && l.quantity > 0)
          .map(({ _styleLabel: _, _soLabel: __, ...rest }) => rest),
      }
      await dispatchApi.create(payload)
      setShowConfirmPopup(false)
      setShowForm(false)
      load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const deleteDispatch = (d: DispatchEntry, e: React.MouseEvent) => {
    e.stopPropagation()
    showConfirm(
      'Delete Dispatch Note',
      `Permanently delete ${d.dispatchNumber}? This cannot be undone.`,
      async () => {
        try { await dispatchApi.delete(d.id); load() }
        catch (err: any) { isForbiddenError(err) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Delete Failed', err.response?.data?.message ?? err.message) }
      }
    )
  }

  const doDispatch = (id: string) => {
    showConfirm(
      'Mark as Dispatched',
      'This will finalize the dispatch and cannot be undone.',
      async () => {
        try { await dispatchApi.dispatch(id); load() }
        catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Dispatch Failed', e.message) }
      }
    )
  }

  const [sortDesc, setSortDesc] = useState(true)
  const filtered = items.filter(r => {
    if (statusFilter && r.status !== statusFilter) return false
    if (schoolFilter && r.schoolName !== schoolFilter) return false
    if (search) {
      const q = search.toLowerCase()
      if (!(r.dispatchNumber.toLowerCase().includes(q) || r.schoolName.toLowerCase().includes(q) || (r.vehicleNumber ?? '').toLowerCase().includes(q))) return false
    }
    return true
  })
  const sorted = [...filtered].sort((a, b) =>
    sortDesc ? b.dispatchDate.localeCompare(a.dispatchDate) : a.dispatchDate.localeCompare(b.dispatchDate)
  )

  const resolvedSchoolName = schools.find(s => s.id === resolvedSchoolId)?.schoolName ?? '—'
  const totalQty = lines.reduce((s, l) => s + (l.quantity || 0), 0)

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div>
          <div className="page-title">Dispatch</div>
          <div className="page-subtitle">{items.length} dispatch entries</div>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} />New Dispatch</button>
      </div>

      {/* ── New Dispatch Modal ─────────────────────────────────────────── */}
      {showForm && (
        <Modal title="New Dispatch Entry" onClose={() => setShowForm(false)} width={820}>
          <FormError message={error} />

          {/* School Orders */}
          <div className="form-group" style={{ marginBottom: 16 }}>
            <label>School Orders <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional — add one or more)</span></label>
            <SearchableSelect
              value=""
              onChange={addSchoolOrder}
              placeholder={selectedSchoolOrderIds.length ? '+ Add another school order' : '— Select school order —'}
              options={availableOrders.map(o => ({ value: o.id, label: `${o.orderNumber} — ${o.schoolName}`, sublabel: o.subject }))}
            />
            {selectedSchoolOrderIds.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {selectedSchoolOrderIds.map(id => {
                  const so = schoolOrders.find(s => s.id === id)
                  return (
                    <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: 14, padding: '3px 10px', fontSize: 12 }}>
                      <strong>{so?.orderNumber ?? id}</strong>
                      {so && <span style={{ color: 'var(--text-muted)' }}>{so.schoolName}</span>}
                      <button type="button" style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#dc2626', fontSize: 14, lineHeight: 1, padding: 0 }}
                        onClick={() => removeSchoolOrder(id)}>×</button>
                    </span>
                  )
                })}
              </div>
            )}
          </div>

          {/* School + Date + Bundles */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
            <div className="form-group">
              <label>School *</label>
              {selectedSchoolOrderIds.length > 0 ? (
                <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 14, fontWeight: 500 }}>
                  {resolvedSchoolName}
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>from school order</span>
                </div>
              ) : (
                <SearchableSelect
                  value={manualSchoolId}
                  onChange={setManualSchoolId}
                  placeholder="Select school"
                  options={schools.map(s => ({ value: s.id, label: s.schoolName }))}
                />
              )}
            </div>
            <div className="form-group">
              <label>Dispatch Date *</label>
              <input type="date" value={dispatchDate} onChange={e => setDispatchDate(e.target.value)} />
            </div>
            <div className="form-group">
              <label>No. of Bundles</label>
              <input
                type="number" min={1} placeholder="e.g. 5"
                value={bundleCount}
                onChange={e => setBundleCount(e.target.value === '' ? '' : Number(e.target.value))}
              />
            </div>
          </div>

          {/* Delivery Mode Toggle */}
          <div className="form-group" style={{ marginBottom: 16 }}>
            <label>Delivery Mode *</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className={deliveryMode === 'DIRECT' ? 'btn btn-primary' : 'btn btn-secondary'}
                style={{ flex: 1 }}
                onClick={() => setDeliveryMode('DIRECT')}
              >
                🚛 Direct Delivery
              </button>
              <button
                type="button"
                className={deliveryMode === 'PARCEL' ? 'btn btn-primary' : 'btn btn-secondary'}
                style={{ flex: 1 }}
                onClick={() => setDeliveryMode('PARCEL')}
              >
                📦 Parcel / Courier
              </button>
            </div>
          </div>

          {/* Conditional delivery fields */}
          {deliveryMode === 'DIRECT' ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
              <div className="form-group">
                <label>Vehicle Number *</label>
                <input placeholder="e.g. TN 38 AB 1234" value={vehicleNumber} onChange={e => setVehicleNumber(e.target.value)} />
              </div>
              <div className="form-group">
                <label>Driver Name</label>
                <input placeholder="Driver name" value={driverName} onChange={e => setDriverName(e.target.value)} />
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
              <div className="form-group">
                <label>LR Number *</label>
                <input placeholder="Lorry Receipt number" value={lrNumber} onChange={e => setLrNumber(e.target.value)} />
              </div>
              <div className="form-group">
                <label>Parcel Service Name</label>
                <div style={{ position: 'relative' }}>
                  <input
                    list="parcel-service-list"
                    placeholder="e.g. MSS PARCEL SERVICE"
                    value={parcelService}
                    onChange={e => setParcelService(e.target.value)}
                  />
                  <datalist id="parcel-service-list">
                    {PARCEL_PRESETS.map(p => <option key={p} value={p} />)}
                  </datalist>
                </div>
              </div>
            </div>
          )}

          {/* Delivery Address */}
          <div className="form-group" style={{ marginBottom: 16 }}>
            <label>Delivery Address <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
            <textarea rows={2} value={deliveryAddress} onChange={e => setDeliveryAddress(e.target.value)} />
          </div>

          {/* Items table */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>Dispatch Items</span>
            {selectedSchoolOrderIds.length > 0 && (
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Auto-filled from school orders — adjust quantities as needed</span>
            )}
          </div>

          {/* Column headers */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 80px 32px', gap: 6, marginBottom: 4 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>STYLE</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>SCHOOL ORDER</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>GENDER</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>STD</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textAlign: 'right' }}>QTY</span>
            <span />
          </div>

          {lines.map((line, idx) => (
            <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 80px 32px', gap: 6, marginBottom: 6, alignItems: 'center' }}>
              {/* Style */}
              {line._styleLabel ? (
                <div style={{ padding: '7px 10px', borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 13, fontWeight: 500 }}>{line._styleLabel}</div>
              ) : (
                <SearchableSelect
                  value={line.styleId}
                  onChange={v => updateLine(idx, { styleId: v })}
                  placeholder="Style"
                  options={styles.map(s => ({ value: s.id, label: `${s.styleCode} — ${s.styleName}` }))}
                />
              )}

              {/* School Order badge or empty */}
              {line._soLabel ? (
                <div style={{ padding: '4px 8px', borderRadius: 12, background: '#eef2ff', border: '1px solid #c7d2fe', fontSize: 11, color: '#3730a3', fontWeight: 600, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {line._soLabel}
                </div>
              ) : (
                <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center' }}>—</div>
              )}

              {/* Gender */}
              {line.schoolOrderId ? (
                <div style={{ padding: '7px 10px', borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 13 }}>{line.gender}</div>
              ) : (
                <select value={line.gender} onChange={e => updateLine(idx, { gender: e.target.value })}>
                  <option value="BOYS">BOYS</option>
                  <option value="GIRLS">GIRLS</option>
                  <option value="UNISEX">UNISEX</option>
                </select>
              )}

              {/* Standard */}
              <input placeholder="Standard" value={line.standard} onChange={e => updateLine(idx, { standard: e.target.value })} />

              {/* Qty */}
              <input
                type="number" min={0} style={{ textAlign: 'right' }} placeholder="0"
                value={line.quantity || ''}
                onChange={e => updateLine(idx, { quantity: Number(e.target.value) })}
              />

              <button
                className="btn-icon" title="Remove line" disabled={lines.length === 1}
                onClick={() => removeLine(idx)}
                style={{ color: lines.length === 1 ? '#d1d5db' : '#dc2626' }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}

          <button
            type="button" className="btn btn-sm btn-secondary" style={{ marginTop: 4 }}
            onClick={() => setLines(p => [...p, emptyLine()])}
          >
            + Add manual line
          </button>

          <FormActions onCancel={() => setShowForm(false)} onSave={presave} saving={saving} saveLabel="Review & Save" />
        </Modal>
      )}

      {/* ── Confirmation Popup ─────────────────────────────────────────── */}
      {showConfirmPopup && (
        <Modal title="Confirm Dispatch" onClose={() => setShowConfirmPopup(false)} width={580}>
          <FormError message={error} />

          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>Review before saving:</div>

            {/* Delivery summary */}
            <div style={{ padding: '12px 16px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)', marginBottom: 14, fontSize: 13 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div><span style={{ color: 'var(--text-muted)' }}>School: </span><strong>{resolvedSchoolName}</strong></div>
                <div><span style={{ color: 'var(--text-muted)' }}>Date: </span><strong>{dispatchDate}</strong></div>
                <div><span style={{ color: 'var(--text-muted)' }}>Mode: </span><strong>{deliveryMode === 'DIRECT' ? '🚛 Direct Delivery' : '📦 Parcel / Courier'}</strong></div>
                {bundleCount !== '' && <div><span style={{ color: 'var(--text-muted)' }}>Bundles: </span><strong>{bundleCount}</strong></div>}
                {deliveryMode === 'DIRECT' && vehicleNumber && <div><span style={{ color: 'var(--text-muted)' }}>Vehicle: </span><strong>{vehicleNumber}</strong></div>}
                {deliveryMode === 'DIRECT' && driverName && <div><span style={{ color: 'var(--text-muted)' }}>Driver: </span><strong>{driverName}</strong></div>}
                {deliveryMode === 'PARCEL' && lrNumber && <div><span style={{ color: 'var(--text-muted)' }}>LR No: </span><strong>{lrNumber}</strong></div>}
                {deliveryMode === 'PARCEL' && parcelService && <div><span style={{ color: 'var(--text-muted)' }}>Service: </span><strong>{parcelService}</strong></div>}
              </div>
            </div>

            {/* Items summary */}
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--border)' }}>
                  <th style={{ textAlign: 'left', padding: '6px 8px', fontWeight: 600 }}>Style</th>
                  <th style={{ textAlign: 'center', padding: '6px 8px', fontWeight: 600 }}>Gender</th>
                  <th style={{ textAlign: 'center', padding: '6px 8px', fontWeight: 600 }}>Std</th>
                  <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 600 }}>Qty</th>
                </tr>
              </thead>
              <tbody>
                {lines.filter(l => l.styleId && l.quantity > 0).map((l, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '6px 8px', fontWeight: 500 }}>{l._styleLabel ?? styles.find(s => s.id === l.styleId)?.styleName ?? l.styleId}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'center' }}>{l.gender}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'center' }}>{l.standard || '—'}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 600, color: 'var(--navy)' }}>{l.quantity}</td>
                  </tr>
                ))}
                <tr style={{ borderTop: '2px solid var(--border)', fontWeight: 700 }}>
                  <td colSpan={3} style={{ padding: '6px 8px', textAlign: 'right', fontSize: 13 }}>Total Pieces</td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', color: 'var(--navy)', fontSize: 15 }}>{totalQty}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button className="btn btn-secondary" onClick={() => setShowConfirmPopup(false)}>Back to Edit</button>
            <button className="btn btn-primary" disabled={saving} onClick={doSave}>
              {saving ? 'Saving…' : 'Create Dispatch'}
            </button>
          </div>
        </Modal>
      )}

      {/* ── List Table ────────────────────────────────────────────────── */}
      <div className="card">
        <FilterBar
          filters={[
            { label: 'School', options: Array.from(new Set(items.map(i => i.schoolName))).sort().map(n => ({ value: n, label: n })), value: schoolFilter, onChange: setSchoolFilter, allLabel: 'All schools' },
            { label: 'Status', options: [{ value: 'DRAFT', label: 'Draft' }, { value: 'DISPATCHED', label: 'Dispatched' }], value: statusFilter, onChange: setStatusFilter, allLabel: 'All statuses' },
          ]}
          search={{ placeholder: 'Dispatch #, school, vehicle…', value: search, onChange: setSearch }}
          count={filtered.length} countLabel="entries"
        />
        {loadError ? (
          <LoadError message={loadError} onRetry={load} />
        ) : loading ? <div className="loading">Loading…</div> : (
          <table>
            <thead>
              <tr>
                <th>Dispatch #</th>
                <th>School</th>
                <SortableTh label="Date" desc={sortDesc} onToggle={() => setSortDesc(p => !p)} />
                <th>Mode</th>
                <th>Vehicle / LR</th>
                <th>Status</th>
                <th style={{ width: 120 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={7}><div className="empty-state">No dispatch entries yet</div></td></tr>
              ) : sorted.map(d => (
                <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/dispatch/${d.id}`)}>
                  <td style={{ fontWeight: 600, color: 'var(--navy)' }}>{d.dispatchNumber}</td>
                  <td>{d.schoolName}</td>
                  <td>{d.dispatchDate}</td>
                  <td style={{ fontSize: 12 }}>{d.deliveryMode === 'PARCEL' ? '📦 Parcel' : '🚛 Direct'}</td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{d.vehicleNumber ?? d.lrNumber ?? '—'}</td>
                  <td><span className={`badge ${statusBadge(d.status)}`}>{d.status}</span></td>
                  <td onClick={e => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                    {d.status !== 'DISPATCHED' && (
                      <button className="btn btn-sm btn-secondary" onClick={() => doDispatch(d.id)}>Dispatch</button>
                    )}
                    {d.status === 'DRAFT' ? (
                      <button className="btn-icon" title="Delete draft" style={{ color: '#dc2626', marginLeft: 6 }} onClick={e => deleteDispatch(d, e)}>
                        <Trash2 size={14} />
                      </button>
                    ) : (
                      <Trash2 size={14} style={{ color: '#d1d5db', marginLeft: 6, verticalAlign: 'middle' }} aria-label="Cannot delete — already dispatched" />
                    )}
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
