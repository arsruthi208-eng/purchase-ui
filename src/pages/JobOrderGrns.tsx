import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, FileText, Trash2 } from '../icons'
import { jobOrderGrnsApi, type JobOrderGrnSummary } from '../api/jobOrderGrns'
import { useApiList } from '../hooks/useApiData'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { useJobOrderGrnConfirm } from '../hooks/useJobOrderGrnConfirm'
import { LoadError, FilterBar, SortableTh, statusBadge } from '../components/ui'
import { JobOrderGrnFormModal } from '../components/JobOrderGrnFormModal'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { formatInr } from '../utils/jobOrderCalc'

export default function JobOrderGrns() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const presetJobOrderId = params.get('jobOrderId') ?? undefined
  const [showForm, setShowForm] = useState(!!presetJobOrderId)
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [sortDesc, setSortDesc] = useState(true)
  const { data: grns, loading, error, reload } = useApiList(() => jobOrderGrnsApi.list(), [])
  const { dialog, showError, showConfirm } = useAlertDialog()
  const { requestConfirm, busyId } = useJobOrderGrnConfirm({ showConfirm, showError, onDone: reload })

  // A "New GRN" link from a job order opens the form once; clear the param so a refresh does not reopen it.
  useEffect(() => { if (presetJobOrderId) setParams({}, { replace: true }) }, [presetJobOrderId, setParams])

  const displayed = useMemo(() => {
    const q = search.trim().toLowerCase()
    return grns
      .filter(g => !status || g.status === status)
      .filter(g => !q || g.grnNumber.toLowerCase().includes(q) || g.joNumber.toLowerCase().includes(q)
        || g.purchasePartyName.toLowerCase().includes(q) || (g.billNo ?? '').toLowerCase().includes(q))
      .slice().sort((a, b) => sortDesc ? b.receivedDate.localeCompare(a.receivedDate) : a.receivedDate.localeCompare(b.receivedDate))
  }, [grns, status, search, sortDesc])

  const confirmGrn = async (g: JobOrderGrnSummary) => {
    try { requestConfirm(await jobOrderGrnsApi.getById(g.id)) }
    catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Load Failed', e.message) }
  }

  const deleteGrn = (g: JobOrderGrnSummary) => showConfirm(
    'Delete Job Order GRN', `Permanently delete ${g.grnNumber}? This cannot be undone.`,
    async () => {
      try { await jobOrderGrnsApi.delete(g.id); reload() }
      catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Delete Failed', e.message) }
    }, 'Delete'
  )

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div>
          <div className="page-title">Job Order GRN</div>
          <div className="page-subtitle">{grns.length} GRNs</div>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={16} />New GRN</button>
      </div>

      {showForm && (
        <JobOrderGrnFormModal
          presetJobOrderId={presetJobOrderId}
          onClose={() => setShowForm(false)}
          onSaved={grn => { setShowForm(false); reload(); navigate(`/job-order-grns/${grn.id}`) }}
        />
      )}

      <div className="card">
        <FilterBar
          filters={[{ label: 'Status', options: ['DRAFT', 'CONFIRMED'].map(s => ({ value: s, label: s })), value: status, onChange: setStatus, allLabel: 'All statuses' }]}
          search={{ placeholder: 'GRN no, job order, party, bill no…', value: search, onChange: setSearch }}
          count={displayed.length} countLabel="GRNs"
        />
        {error ? <LoadError message={error} onRetry={reload} /> : loading ? <div className="loading">Loading…</div> : (
          <table>
            <thead>
              <tr>
                <th>GRN No</th><th>Job Order</th><th>Job Type</th><th>Purchase Party</th>
                <SortableTh label="Date" desc={sortDesc} onToggle={() => setSortDesc(p => !p)} />
                <th style={{ textAlign: 'right' }}>Amount</th><th>Bill</th><th>Status</th>
                <th style={{ width: 150 }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {displayed.length === 0 ? (
                <tr><td colSpan={9}>
                  <div className="empty-state"><FileText size={40} />
                    <p>{grns.length === 0 ? 'No job order GRNs yet. Raise one when goods come back from a party.' : 'No GRNs match your filters.'}</p>
                  </div>
                </td></tr>
              ) : displayed.map(g => (
                <tr key={g.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/job-order-grns/${g.id}`)}>
                  <td style={{ fontWeight: 600, color: 'var(--navy)' }}>{g.grnNumber}</td>
                  <td>{g.joNumber}</td>
                  <td>{g.jobTypeName}</td>
                  <td>{g.purchasePartyName}</td>
                  <td>{g.receivedDate}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatInr(g.totalAmount)}</td>
                  <td>{g.billNo ? <><div style={{ fontWeight: 600 }}>{g.billNo}</div><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{formatInr(g.billTotal ?? 0)}</div></> : <span style={{ color: 'var(--text-muted)' }}>—</span>}</td>
                  <td><span className={`badge ${statusBadge(g.status)}`}>{g.status}</span></td>
                  <td onClick={e => e.stopPropagation()}>
                    {g.status === 'DRAFT' && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <button className="btn btn-sm btn-primary" disabled={busyId === g.id} onClick={() => confirmGrn(g)}>
                          {busyId === g.id ? 'Confirming…' : 'Confirm'}
                        </button>
                        <button className="btn-icon" title="Delete" style={{ color: '#dc2626' }} onClick={() => deleteGrn(g)}><Trash2 size={14} /></button>
                      </div>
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
