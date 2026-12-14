import { useEffect, useState } from 'react'
import { dcSubline } from '../utils/dcSubline'
import { useNavigate, useParams } from 'react-router-dom'
import { Plus, Trash2 } from '../icons'
import { SearchableSelect } from '../components/ui/SearchableSelect'
import { processDcApi, processTypeBySlug, type ProcessDc as ProcessDcDoc, type CreateProcessDcRequest } from '../api/processDc'
import { schoolOrdersApi, type SchoolOrderSummary, type SchoolOrderDetail } from '../api/schoolOrders'
import { useApiList } from '../hooks/useApiData'
import { Modal, FormError, FormActions, statusBadge, today, LoadError, FilterBar, SortableTh } from '../components/ui'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'

type Line = CreateProcessDcRequest['items'][0]

const emptyLine = (): Line => ({ styleId: '', gender: 'BOYS', standard: '', quantity: 0 })

export default function ProcessDc() {
  const { slug } = useParams<{ slug: string }>()
  const info = processTypeBySlug(slug)
  if (!info) return <div className="page"><div className="empty-state">Unknown process</div></div>
  return <ProcessDcList key={info.slug} slug={info.slug} label={info.label} dateLabel={info.dateLabel} />
}

function ProcessDcList({ slug, label, dateLabel }: { slug: string; label: string; dateLabel: string }) {
  const navigate = useNavigate()
  const [items, setItems] = useState<ProcessDcDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const { data: schoolOrders } = useApiList<SchoolOrderSummary>(() => schoolOrdersApi.list())
  const confirmedOrders = schoolOrders.filter(o => o.status === 'CONFIRMED')

  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<CreateProcessDcRequest>({
    schoolOrderId: '', deliveryDate: today(), sentToPersonName: undefined, items: [emptyLine()],
  })
  const [selectedOrder, setSelectedOrder] = useState<SchoolOrderDetail | null>(null)
  const [loadingOrder, setLoadingOrder] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { dialog, showError, showConfirm } = useAlertDialog()

  const load = () => {
    setLoading(true)
    setLoadError('')
    processDcApi.list(slug)
      .then(setItems)
      .catch((e: Error) => setLoadError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [slug])

  const openCreate = () => {
    setForm({ schoolOrderId: '', deliveryDate: today(), sentToPersonName: undefined, items: [emptyLine()] })
    setSelectedOrder(null)
    setError('')
    setShowForm(true)
  }

  const onSchoolOrderChange = async (id: string) => {
    setForm(p => ({ ...p, schoolOrderId: id, items: [emptyLine()] }))
    setSelectedOrder(null)
    if (!id) return
    setLoadingOrder(true)
    try {
      const detail = await schoolOrdersApi.getById(id)
      setSelectedOrder(detail)
      const grouped = new Map<string, { styleId: string; gender: string; standard: string; quantity: number }>()
      detail.items.forEach(it => {
        const key = `${it.styleId}|${it.gender}|${it.standard}`
        const g = grouped.get(key)
        if (g) g.quantity += it.quantity
        else grouped.set(key, { styleId: it.styleId, gender: it.gender, standard: it.standard, quantity: it.quantity })
      })
      const autoItems = Array.from(grouped.values())
      setForm(p => ({ ...p, schoolOrderId: id, items: autoItems.length > 0 ? autoItems : [emptyLine()] }))
    } catch {
      showError('Load Failed', 'Could not load school order details.')
    } finally {
      setLoadingOrder(false)
    }
  }

  const updateLine = (idx: number, patch: Partial<Line>) => {
    setForm(p => ({
      ...p,
      items: p.items.map((line, i) => (i === idx ? { ...line, ...patch } : line)),
    }))
  }

  const removeLine = (idx: number) =>
    setForm(p => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))

  const save = async () => {
    if (!form.schoolOrderId || !form.deliveryDate) {
      setError('School order and date are required'); return
    }
    if (form.items.some(l => !l.styleId || !l.quantity || l.quantity <= 0)) {
      setError('Each line needs style and quantity greater than 0'); return
    }
    setSaving(true); setError('')
    try {
      await processDcApi.create(slug, form)
      setShowForm(false); load()
    } catch (e: any) { setError(e.message) } finally { setSaving(false) }
  }

  const confirmDc = (id: string) => {
    showConfirm(
      `Confirm ${label} DC`,
      `This DC becomes available for salary entry and cannot be changed afterwards.`,
      async () => { try { await processDcApi.confirm(slug, id); load() } catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Confirm Failed', e.message) } }
    )
  }

  const deleteDc = (d: ProcessDcDoc, e: React.MouseEvent) => {
    e.stopPropagation()
    showConfirm(
      `Delete ${label} DC`,
      `Permanently delete ${d.dcNumber}? This cannot be undone.`,
      async () => {
        try { await processDcApi.delete(slug, d.id); load() }
        catch (err: any) { isForbiddenError(err) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Delete Failed', err.response?.data?.message ?? err.message) }
      }
    )
  }

  const [sortDesc, setSortDesc] = useState(true)
  const filtered = items.filter(r => {
    if (statusFilter && r.status !== statusFilter) return false
    if (search) {
      const q = search.toLowerCase()
      if (!(r.dcNumber.toLowerCase().includes(q) || (r.schoolOrderNumber ?? '').toLowerCase().includes(q) || (r.schoolName ?? '').toLowerCase().includes(q))) return false
    }
    return true
  })
  const sorted = [...filtered].sort((a, b) =>
    sortDesc ? b.deliveryDate.localeCompare(a.deliveryDate) : a.deliveryDate.localeCompare(b.deliveryDate)
  )

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div>
          <div className="page-title">{label} DC</div>
          <div className="page-subtitle">{items.length} delivery notes</div>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> New {label} DC</button>
      </div>

      {showForm && (
        <Modal title={`New ${label} DC`} onClose={() => setShowForm(false)} width={680}>
          <FormError message={error} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-group">
              <label>School Order *</label>
              <SearchableSelect
                value={form.schoolOrderId}
                onChange={onSchoolOrderChange}
                placeholder="Select school order…"
                options={confirmedOrders.map(o => ({ value: o.id, label: `${o.orderNumber} — ${o.schoolName}`, sublabel: o.subject }))}
              />
            </div>
            <div className="form-group">
              <label>School</label>
              <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 14, fontWeight: 500 }}>
                {selectedOrder ? (
                  <>
                    {selectedOrder.schoolName}
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>from school order</span>
                  </>
                ) : (
                  <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>Select a school order</span>
                )}
              </div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-group">
              <label>{dateLabel} *</label>
              <input type="date" value={form.deliveryDate} onChange={e => setForm(p => ({ ...p, deliveryDate: e.target.value }))} />
            </div>
          </div>
          <div className="form-group">
            <label>Received by (optional)</label>
            <input type="text" placeholder="Name of person who received the DC…"
              value={form.sentToPersonName ?? ''}
              onChange={e => setForm(p => ({ ...p, sentToPersonName: e.target.value || undefined }))} />
          </div>

          <div style={{ marginBottom: 6, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>Items</span>
            {selectedOrder && (
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Auto-filled from {selectedOrder.orderNumber} — qty is editable
              </span>
            )}
          </div>

          {loadingOrder ? (
            <div style={{ padding: '12px 0', fontSize: 13, color: 'var(--text-muted)' }}>Loading school order items…</div>
          ) : !form.schoolOrderId ? (
            <div style={{ padding: '12px', background: '#f8fafc', borderRadius: 6, fontSize: 13, color: 'var(--text-muted)', border: '1px dashed var(--border)' }}>
              Select a school order above to auto-fill style, gender, standard, and quantity.
            </div>
          ) : (
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse', border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
              <thead>
                <tr style={{ background: '#f1f5f9' }}>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, fontSize: 11, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Style</th>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, fontSize: 11, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Gender</th>
                  <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, fontSize: 11, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Standard</th>
                  <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600, fontSize: 11, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Qty (pcs)</th>
                  <th style={{ width: 36 }} />
                </tr>
              </thead>
              <tbody>
                {form.items.map((line, idx) => (
                  <tr key={idx} style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={{ padding: '8px 12px', fontWeight: 600, color: 'var(--navy)' }}>
                      {selectedOrder?.items[idx]?.styleName ?? line.styleId}
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10, background: '#f1f5f9', fontWeight: 600 }}>{line.gender}</span>
                    </td>
                    <td style={{ padding: '8px 12px' }}>{line.standard}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                      <input
                        type="number" min="1" placeholder="Qty"
                        value={line.quantity || ''}
                        onChange={e => updateLine(idx, { quantity: Number(e.target.value) })}
                        style={{ width: 80, padding: '4px 8px', border: '1px solid var(--border)', borderRadius: 5, textAlign: 'right', fontSize: 13 }}
                      />
                    </td>
                    <td style={{ padding: '4px 8px', textAlign: 'center' }}>
                      <button
                        className="btn-icon"
                        title="Remove line"
                        disabled={form.items.length === 1}
                        onClick={() => removeLine(idx)}
                        style={{ color: form.items.length === 1 ? '#d1d5db' : '#dc2626' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: '#f8fafc', borderTop: '2px solid var(--border)' }}>
                  <td colSpan={4} style={{ padding: '8px 12px', fontWeight: 700, fontSize: 12, color: 'var(--text-muted)' }}>TOTAL</td>
                  <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontSize: 14, color: 'var(--navy)' }}>
                    {form.items.reduce((s, l) => s + l.quantity, 0).toLocaleString()} pcs
                  </td>
                </tr>
              </tfoot>
            </table>
          )}

          <FormActions onCancel={() => setShowForm(false)} onSave={save} saving={saving} />
        </Modal>
      )}

      <div className="card">
        <FilterBar
          filters={[
            { label: 'Status', options: [{ value: 'DRAFT', label: 'Draft' }, { value: 'CONFIRMED', label: 'Confirmed' }], value: statusFilter, onChange: setStatusFilter, allLabel: 'All statuses' },
          ]}
          search={{ placeholder: 'DC #, sales order, school…', value: search, onChange: setSearch }}
          count={filtered.length} countLabel="DCs"
        />
        {loadError ? (
          <LoadError message={loadError} onRetry={load} />
        ) : loading ? <div className="loading">Loading…</div> : (
          <table>
            <thead>
              <tr>
                <th>DC Number</th>
                <th>Sales Order</th>
                <th>School</th>
                                <SortableTh label="Date" desc={sortDesc} onToggle={() => setSortDesc(p => !p)} />
                <th>Status</th>
                <th style={{ width: 120 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={6}><div className="empty-state">No {label} DCs yet</div></td></tr>
              ) : sorted.map(d => (
                <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/process-dc/${slug}/${d.id}`)}>
                  <td style={{ fontWeight: 600, color: 'var(--navy)' }}>{d.dcNumber}{dcSubline({ items: d.items }) && <div style={{ fontWeight: 400, fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{dcSubline({ items: d.items })}</div>}</td>
                  <td>{d.schoolOrderNumber ?? '—'}</td>
                  <td>{d.schoolName ?? '—'}</td>
                  <td>{d.deliveryDate}</td>
                  <td><span className={`badge ${statusBadge(d.status)}`}>{d.status}</span></td>
                  <td onClick={e => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                    {d.status === 'DRAFT' && (
                      <button className="btn btn-sm btn-secondary" onClick={() => confirmDc(d.id)}>Confirm</button>
                    )}
                    {d.status === 'DRAFT' ? (
                      <button className="btn-icon" title="Delete draft" style={{ color: '#dc2626', marginLeft: 6 }} onClick={e => deleteDc(d, e)}>
                        <Trash2 size={14} />
                      </button>
                    ) : (
                      <Trash2 size={14} style={{ color: '#d1d5db', marginLeft: 6, verticalAlign: 'middle' }} aria-label="Cannot delete — already confirmed" />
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
