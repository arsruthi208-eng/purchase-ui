import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, FileText, Trash2, Pencil } from '../icons'
import { jobOrdersApi, jobOrderTypesApi, type JobOrderSummary, type JobOrderDetail } from '../api/jobOrders'
import { useApiList } from '../hooks/useApiData'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { LoadError, FilterBar, SortableTh, statusBadge } from '../components/ui'
import { JobOrderFormModal } from '../components/JobOrderFormModal'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { useJobOrderStatusAction } from '../hooks/useJobOrderStatusAction'

const ALL_STATUSES = ['DRAFT', 'OPEN', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED']

export default function JobOrders() {
  const navigate = useNavigate()
  const [status, setStatus] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [search, setSearch] = useState('')
  const [sortDesc, setSortDesc] = useState(true)
  const [editing, setEditing] = useState<{ open: boolean; id?: string }>({ open: false })
  const { data: orders, loading, error, reload } = useApiList(() => jobOrdersApi.list(status || undefined), [status])
  const { data: types } = useApiList(() => jobOrderTypesApi.list())
  const { dialog, showError, showConfirm } = useAlertDialog()
  const { requestStatusChange, busyId } = useJobOrderStatusAction({ showConfirm, showError, onDone: reload })

  const displayed = useMemo(() => {
    const q = search.trim().toLowerCase()
    return orders
      .filter(o => !typeFilter || o.jobTypeName === typeFilter)
      .filter(o => !q || o.joNumber.toLowerCase().includes(q) || o.purchasePartyName.toLowerCase().includes(q) || o.jobTypeName.toLowerCase().includes(q) || (o.schoolOrderNumber ?? '').toLowerCase().includes(q))
      .slice().sort((a, b) => sortDesc ? b.joDate.localeCompare(a.joDate) : a.joDate.localeCompare(b.joDate))
  }, [orders, search, typeFilter, sortDesc])

  const deleteJo = (jo: JobOrderSummary) => showConfirm(
    'Delete Job Order',
    `Permanently delete ${jo.joNumber}? This cannot be undone.`,
    async () => {
      try { await jobOrdersApi.delete(jo.id); reload() }
      catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Delete Failed', e.message) }
    },
    'Delete'
  )

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div>
          <div className="page-title">Job Orders</div>
          <div className="page-subtitle">{orders.length} orders</div>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing({ open: true })}><Plus size={16} />New Job Order</button>
      </div>

      {editing.open && (
        <EditLoader id={editing.id} onClose={() => setEditing({ open: false })} onSaved={jo => {
          setEditing({ open: false })
          reload()
          if (!editing.id) navigate(`/job-orders/${jo.id}`)
        }} onError={showError} />
      )}

      <div className="card">
        <FilterBar
          filters={[
            { label: 'Status', options: ALL_STATUSES.map(s => ({ value: s, label: s.replace('_', ' ') })), value: status, onChange: setStatus, allLabel: 'All statuses' },
            { label: 'Job Type', options: types.map(t => ({ value: t.name, label: t.name })), value: typeFilter, onChange: setTypeFilter, allLabel: 'All types' },
          ]}
          search={{ placeholder: 'Job order no, party, type…', value: search, onChange: setSearch }}
          count={displayed.length} countLabel="orders"
        />
        {error ? <LoadError message={error} onRetry={reload} /> : loading ? <div className="loading">Loading…</div> : (
          <table>
            <thead>
              <tr>
                <th>Job Order No</th>
                <th>Job Type</th>
                <th>Purchase Party</th>
                <th>Sales Order</th>
                <SortableTh label="Date" desc={sortDesc} onToggle={() => setSortDesc(p => !p)} />
                <th>Required By</th>
                <th>Lines</th>
                <th>Status</th>
                <th style={{ width: 170 }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {displayed.length === 0 ? (
                <tr><td colSpan={9}>
                  <div className="empty-state"><FileText size={40} />
                    <p>{orders.length === 0 ? 'No job orders yet. Create your first job order.' : 'No job orders match your filters.'}</p>
                  </div>
                </td></tr>
              ) : displayed.map(jo => (
                <tr key={jo.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/job-orders/${jo.id}`)}>
                  <td style={{ fontWeight: 600, color: 'var(--navy)' }}>{jo.joNumber}</td>
                  <td>{jo.jobTypeName}</td>
                  <td>{jo.purchasePartyName}</td>
                  <td style={{ fontSize: 12 }}>{jo.schoolOrderNumber ? <><div style={{ fontWeight: 600 }}>{jo.schoolOrderNumber}</div><div style={{ color: 'var(--text-muted)' }}>{jo.schoolName}</div></> : '—'}</td>
                  <td>{jo.joDate}</td>
                  <td style={{ color: 'var(--text-muted)' }}>{jo.expectedDeliveryDate ?? '—'}</td>
                  <td>{jo.itemCount} line{jo.itemCount !== 1 ? 's' : ''}</td>
                  <td><span className={`badge ${statusBadge(jo.status)}`}>{jo.status.replace(/_/g, ' ')}</span></td>
                  <td onClick={e => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      {jo.status === 'DRAFT' && (
                        <>
                          <button className="btn btn-sm btn-primary" disabled={busyId === jo.id}
                            onClick={() => requestStatusChange(jo, 'OPEN')}>{busyId === jo.id ? 'Opening…' : 'Open'}</button>
                          <button className="btn-icon" title="Edit" onClick={() => setEditing({ open: true, id: jo.id })}><Pencil size={14} /></button>
                          <button className="btn-icon" title="Delete" style={{ color: '#dc2626' }} onClick={() => deleteJo(jo)}><Trash2 size={14} /></button>
                        </>
                      )}
                      {(jo.status === 'OPEN' || jo.status === 'PARTIALLY_RECEIVED' || jo.status === 'RECEIVED') && (
                        <button className="btn btn-sm btn-secondary" disabled={busyId === jo.id}
                          onClick={() => requestStatusChange(jo, 'CLOSED')}>Close</button>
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

/** Fetches the full job order when editing (list rows only carry a summary), then shows the form. */
function EditLoader({ id, onClose, onSaved, onError }: {
  id?: string
  onClose: () => void
  onSaved: (jo: JobOrderDetail) => void
  onError: (title: string, message?: string) => void
}) {
  const [detail, setDetail] = useState<JobOrderDetail | undefined>()
  const [ready, setReady] = useState(!id)
  useEffect(() => {
    if (!id) return
    jobOrdersApi.getById(id)
      .then(d => { setDetail(d); setReady(true) })
      .catch((e: any) => { onClose(); isForbiddenError(e) ? onError('Access Denied', PERMISSION_DENIED_MSG) : onError('Load Failed', e.message) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
  if (!ready) return null
  return <JobOrderFormModal initial={detail} onClose={onClose} onSaved={onSaved} />
}
