import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2, Download } from '../icons'
import { exportStageGrnList } from '../utils/grnExcel'
import { SearchableSelect } from '../components/ui/SearchableSelect'
import {
  stageGrnApi,
  type StageGrn,
  type CreateStageGrnRequest,
  type DcItemSummary,
  type DcSourceInfo,
} from '../api/stageGrn'
import { useApiList } from '../hooks/useApiData'
import { Modal, FormError, FormActions, statusBadge, today, LoadError, FilterBar, SortableTh } from '../components/ui'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'


export default function StageGrnPage() {
  const navigate = useNavigate()
  const [records, setRecords] = useState<StageGrn[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [sourceFilter, setSourceFilter] = useState('')
  const [search, setSearch] = useState('')

  const { data: sources } = useApiList<DcSourceInfo>(() => stageGrnApi.sources())

  const [showForm, setShowForm] = useState(false)
  const [sourceType, setSourceType] = useState('')
  const [sourceId, setSourceId] = useState('')
  const [receivedDate, setReceivedDate] = useState(today())
  const [notes, setNotes] = useState('')
  const [items, setItems] = useState<DcItemSummary[]>([])
  const [loadingItems, setLoadingItems] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { dialog, showError, showConfirm } = useAlertDialog()

  const load = () => {
    setLoading(true)
    setLoadError('')
    stageGrnApi.list()
      .then(setRecords)
      .catch((e: Error) => setLoadError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const sourceTypeOptions = useMemo(() => {
    const fromRecords = records.map(r => r.sourceLabel || r.sourceType)
    const fromSources = sources.map(s => s.label)
    return Array.from(new Set([...fromSources, ...fromRecords])).sort()
  }, [records, sources])

  const [sortDesc, setSortDesc] = useState(true)
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return records.filter(r => {
      if (statusFilter && r.status !== statusFilter) return false
      const label = r.sourceLabel || r.sourceType
      if (sourceFilter && label !== sourceFilter && r.sourceType !== sourceFilter) return false
      if (!q) return true
      return (
        r.grnNumber.toLowerCase().includes(q) ||
        (r.sourceDcNumber ?? '').toLowerCase().includes(q) ||
        (r.schoolName ?? '').toLowerCase().includes(q) ||
        label.toLowerCase().includes(q)
      )
    })
  }, [records, statusFilter, sourceFilter, search])
  const sorted = [...filtered].sort((a, b) =>
    sortDesc ? b.receivedDate.localeCompare(a.receivedDate) : a.receivedDate.localeCompare(b.receivedDate)
  )

  const openCreate = () => {
    const first = sources[0]
    setSourceType(first?.sourceType ?? '')
    setSourceId('')
    setReceivedDate(today())
    setNotes('')
    setItems([])
    setError('')
    setShowForm(true)
  }

  const onSourceTypeChange = (type: string) => {
    setSourceType(type)
    setSourceId('')
    setItems([])
  }

  const onSourceChange = async (type: string, id: string) => {
    setSourceType(type)
    setSourceId(id)
    if (!id) { setItems([]); return }
    setLoadingItems(true)
    try {
      setItems(await stageGrnApi.sourceItems(type, id))
    } catch (e: any) {
      setItems([])
      showError('Load DC Items Failed', e.message)
    } finally {
      setLoadingItems(false)
    }
  }

  const save = async () => {
    if (!sourceType || !sourceId) { setError('Select a source DC'); return }
    setSaving(true); setError('')
    try {
      const payload: CreateStageGrnRequest = { sourceType, sourceId, receivedDate, notes: notes || undefined }
      const created = await stageGrnApi.create(payload)
      setShowForm(false)
      navigate(`/stage-grn/${created.id}`)
    } catch (e: any) { setError(e.response?.data?.message ?? e.message) } finally { setSaving(false) }
  }

  const deleteGrn = (r: StageGrn, e: React.MouseEvent) => {
    e.stopPropagation()
    showConfirm(
      'Delete Stage GRN',
      `Permanently delete ${r.grnNumber}? This cannot be undone.`,
      async () => {
        try { await stageGrnApi.delete(r.id); load() }
        catch (err: any) { isForbiddenError(err) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Delete Failed', err.response?.data?.message ?? err.message) }
      }
    )
  }

  const selectedSource = sources.find(s => s.sourceType === sourceType)
  const sourceDcs = selectedSource?.confirmedDcs ?? []

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div>
          <div className="page-title">Stage GRN</div>
          <div className="page-subtitle">One GRN per DC — add receipt lines as garments come back, close when fully received</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" disabled={loading} onClick={() => {
            if (sorted.length === 0) { showError('Nothing to Export', 'No stage GRNs match the current filters.'); return }
            try { exportStageGrnList(sorted) } catch (e: any) { showError('Export Failed', e.message ?? 'Could not export GRNs') }
          }}><Download size={16} />Export Excel</button>
          <button className="btn btn-primary" onClick={openCreate}><Plus size={16} />New Stage GRN</button>
        </div>
      </div>

      {showForm && (
        <Modal title="New Stage GRN" onClose={() => setShowForm(false)} width={700}>
          <FormError message={error} />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
            <div className="form-group">
              <label>Source Type *</label>
              <select value={sourceType} onChange={e => onSourceTypeChange(e.target.value)}>
                <option value="">Select type</option>
                {sources.map(s => (
                  <option key={s.sourceType} value={s.sourceType}>{s.label}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label>Source DC *</label>
              <SearchableSelect
                value={sourceId}
                onChange={v => onSourceChange(sourceType, v)}
                placeholder={`Select ${selectedSource?.label ?? 'DC'}`}
                disabled={!sourceType}
                options={sourceDcs.map(d => ({ value: d.id, label: `${d.dcNumber}${d.schoolName ? ` — ${d.schoolName}` : ''}` }))}
              />
            </div>
            <div className="form-group">
              <label>GRN Date *</label>
              <input type="date" value={receivedDate} onChange={e => setReceivedDate(e.target.value)} />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 12 }}>
            <label>Notes</label>
            <input placeholder="Optional notes" value={notes} onChange={e => setNotes(e.target.value)} />
          </div>

          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
            Sent from DC
            <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: 8, fontSize: 12 }}>
              Saved as OPEN. Add receipt lines on the GRN as garments come back.
            </span>
          </div>

          <div style={{ maxHeight: 280, overflowY: 'auto' }}>
            {loadingItems && <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '8px 0' }}>Loading items…</div>}
            {!loadingItems && items.length === 0 && (
              <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '8px 0' }}>Select a source DC above to see its sent quantities.</div>
            )}
            {items.length > 0 && (
              <table>
                <thead><tr><th>Style</th><th>Gender</th><th>Standard</th><th style={{ textAlign: 'right' }}>Sent</th></tr></thead>
                <tbody>
                  {items.map((it, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 600 }}>{it.styleName}</td><td>{it.gender}</td><td>{it.standard}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{it.sentQty.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <FormActions onCancel={() => setShowForm(false)} onSave={save} saving={saving} />
        </Modal>
      )}

      <div className="card">
        <FilterBar
          filters={[
            { label: 'Source', options: sourceTypeOptions.map(s => ({ value: s, label: s })), value: sourceFilter, onChange: setSourceFilter, allLabel: 'All sources' },
            { label: 'Status', options: [{ value: 'OPEN', label: 'Open' }, { value: 'CLOSED', label: 'Closed' }], value: statusFilter, onChange: setStatusFilter, allLabel: 'All statuses' },
          ]}
          search={{ placeholder: 'GRN #, DC number, school…', value: search, onChange: setSearch }}
          count={filtered.length} countLabel="GRNs"
        />
        {loadError ? (
          <LoadError message={loadError} onRetry={load} />
        ) : loading ? <div className="loading">Loading…</div> : (
          <table>
            <thead>
              <tr>
                <th>GRN #</th>
                <th>Source Type</th>
                <th>Source DC</th>
                <th>School</th>
                <th style={{ textAlign: 'right' }}>Sent</th>
                <th style={{ textAlign: 'right' }}>Received</th>
                <th style={{ textAlign: 'right' }}>Rejected</th>
                <th style={{ textAlign: 'right' }}>Balance</th>
                <SortableTh label="Date" desc={sortDesc} onToggle={() => setSortDesc(p => !p)} />
                <th>Status</th>
                <th style={{ width: 50 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={11}><div className="empty-state">No stage GRNs match the current filters</div></td></tr>
              ) : sorted.map(r => (
                <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/stage-grn/${r.id}`)}>
                  <td style={{ fontWeight: 600, color: 'var(--navy)' }}>{r.grnNumber}</td>
                  <td><span className="badge badge-info">{r.sourceLabel || r.sourceType}</span></td>
                  <td style={{ fontWeight: 600, fontFamily: 'monospace', fontSize: 13 }}>
                    {r.sourceDcNumber || '—'}
                  </td>
                  <td>{r.schoolName ?? '—'}</td>
                  <td style={{ textAlign: 'right' }}>{r.totalSent.toLocaleString()}</td>
                  <td style={{ textAlign: 'right' }}>{r.totalReceived.toLocaleString()}</td>
                  <td style={{ textAlign: 'right', color: r.totalRejected > 0 ? '#dc2626' : undefined }}>{r.totalRejected.toLocaleString()}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: r.totalPending > 0 ? '#d97706' : '#16a34a' }}>{r.totalPending.toLocaleString()}</td>
                  <td>{r.receivedDate}</td>
                  <td><span className={`badge ${statusBadge(r.status)}`}>{r.status}</span></td>
                  <td onClick={e => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                    {r.status === 'OPEN' && r.totalReceived + r.totalRejected === 0 ? (
                      <button className="btn-icon" title="Delete GRN" style={{ color: '#dc2626' }} onClick={e => deleteGrn(r, e)}>
                        <Trash2 size={14} />
                      </button>
                    ) : (
                      <Trash2 size={14} style={{ color: '#d1d5db', verticalAlign: 'middle' }} aria-label="Cannot delete — has receipts or is closed" />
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
