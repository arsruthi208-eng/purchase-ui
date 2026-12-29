import { Fragment, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { FileText, Pencil, Printer, Download, Trash2 } from '../icons'
import { jobOrderGrnsApi, type JobOrderGrnDetail as JobOrderGrnDetailType } from '../api/jobOrderGrns'
import { useApiData } from '../hooks/useApiData'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { useJobOrderGrnConfirm } from '../hooks/useJobOrderGrnConfirm'
import { BackButton, InfoRow, DocStat, StatsStrip, StatDivider, statusBadge } from '../components/ui'
import { JobOrderGrnFormModal } from '../components/JobOrderGrnFormModal'
import { JobOrderGrnBillModal } from '../components/JobOrderGrnBillModal'
import { exportJobOrderGrnDetail } from '../utils/grnExcel'
import { printJobOrderGrn, downloadJobOrderGrnAsImage } from '../utils/printJobOrderGrn'
import { formatInr, formatQty } from '../utils/jobOrderCalc'
import { shortUnit } from '../utils/units'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'

export default function JobOrderGrnDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: grn, loading, error, reload } = useApiData(
    () => id ? jobOrderGrnsApi.getById(id) : Promise.resolve(null as JobOrderGrnDetailType | null), [id]
  )
  const { dialog, showError, showConfirm } = useAlertDialog()
  const { requestConfirm, busyId } = useJobOrderGrnConfirm({ showConfirm, showError, onDone: reload })
  const [editing, setEditing] = useState(false)
  const [billOpen, setBillOpen] = useState(false)
  const [docBusy, setDocBusy] = useState<'print' | 'image' | null>(null)

  const runDoc = async (kind: 'print' | 'image', fn: (g: JobOrderGrnDetailType) => Promise<void>) => {
    if (!grn) return
    setDocBusy(kind)
    try { await fn(grn) }
    catch (e: any) { showError(kind === 'print' ? 'Print Failed' : 'Download Failed', e.message ?? 'Could not prepare the document') }
    finally { setDocBusy(null) }
  }

  const deleteGrn = () => grn && showConfirm(
    'Delete Job Order GRN', `Permanently delete ${grn.grnNumber}? This cannot be undone.`,
    async () => {
      try { await jobOrderGrnsApi.delete(grn.id); navigate('/job-order-grns') }
      catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Delete Failed', e.message) }
    }, 'Delete'
  )

  if (loading) return <div className="page"><div className="loading">Loading…</div></div>
  if (error || !grn) return (
    <div className="page">
      <BackButton onClick={() => navigate(-1)} />
      <div className="empty-state" style={{ marginTop: 24 }}><FileText size={40} /><p>{error || 'Not found'}</p></div>
    </div>
  )

  const isDraft = grn.status === 'DRAFT'
  const m = formatInr

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BackButton onClick={() => navigate('/job-order-grns')} />
          <div>
            <div className="page-title" style={{ marginBottom: 2 }}>{grn.grnNumber}</div>
            <span className={`badge ${statusBadge(grn.status)}`}>{grn.status}</span>
            <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{grn.jobTypeName}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" disabled={docBusy !== null} onClick={() => runDoc('print', printJobOrderGrn)}>
            <Printer size={16} />{docBusy === 'print' ? 'Preparing…' : 'Print / PDF'}
          </button>
          <button className="btn btn-secondary" disabled={docBusy !== null} onClick={() => runDoc('image', downloadJobOrderGrnAsImage)}>
            <Download size={16} />{docBusy === 'image' ? 'Preparing…' : 'Download Image'}
          </button>
          <button className="btn btn-secondary" onClick={() => {
            try { exportJobOrderGrnDetail(grn) } catch (e: any) { showError('Export Failed', e.message ?? 'Could not export GRN') }
          }}><Download size={16} />Export Excel</button>
          {isDraft && <button className="btn btn-secondary" onClick={() => setEditing(true)}><Pencil size={16} />Edit</button>}
          {isDraft && <button className="btn btn-secondary" style={{ color: '#dc2626' }} onClick={deleteGrn}><Trash2 size={16} />Delete</button>}
          {isDraft && (
            <button className="btn btn-primary" disabled={busyId === grn.id} onClick={() => requestConfirm(grn)}>
              {busyId === grn.id ? 'Confirming…' : 'Confirm GRN'}
            </button>
          )}
        </div>
      </div>

      {editing && (
        <JobOrderGrnFormModal initial={grn} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload() }} />
      )}
      {billOpen && (
        <JobOrderGrnBillModal grn={grn} onClose={() => setBillOpen(false)} onSaved={() => { setBillOpen(false); reload() }} />
      )}

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header" style={{ borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>Document Summary</h2>
        </div>
        <div style={{ padding: '16px 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: 14, columnGap: 40 }}>
          <InfoRow label="GRN Number" value={grn.grnNumber} />
          <InfoRow label="Job Order" value={`${grn.joNumber} (${grn.jobOrderStatus.replace(/_/g, ' ')})`} />
          <InfoRow label="Received Date" value={grn.receivedDate} />
          <InfoRow label="Purchase Party" value={grn.purchasePartyName} />
          <InfoRow label="Vehicle No." value={grn.vehicleNumber ?? '—'} />
          <InfoRow label="Job Type" value={grn.jobTypeName} />
          {grn.notes && <div style={{ gridColumn: '1 / -1' }}><InfoRow label="Notes" value={grn.notes} /></div>}
        </div>
        <div style={{ padding: '0 20px 12px' }}>
          <button className="btn btn-sm btn-secondary" onClick={() => navigate(`/job-orders/${grn.jobOrderId}`)}>View Job Order</button>
        </div>
        <StatsStrip>
          <DocStat label="Lines" value={grn.items.length.toString()} />
          <StatDivider />
          <DocStat label={grn.producesFabric ? 'Total Metres' : 'Total Received'} value={formatQty(grn.totalQuantity)} />
          <StatDivider />
          <DocStat label="Grand Total" value={m(grn.totalAmount)} />
        </StatsStrip>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header" style={{ borderBottom: '1px solid var(--border)' }}>
          <h2>Party Bill</h2>
          <button className="btn btn-sm btn-secondary" onClick={() => setBillOpen(true)}>{grn.bill ? 'Edit Bill' : 'Add Bill'}</button>
        </div>
        {grn.bill ? (
          <div style={{ padding: '16px 20px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', rowGap: 14, columnGap: 40 }}>
            <InfoRow label="Bill No" value={grn.bill.billNo} />
            <InfoRow label="Bill Date" value={grn.bill.billDate} />
            <InfoRow label="Particulars" value={grn.bill.particulars ?? '—'} />
            <InfoRow label="Qty" value={formatQty(grn.bill.qty)} />
            <InfoRow label="Price" value={m(grn.bill.price)} />
            <InfoRow label="Amount" value={m(grn.bill.amount)} />
            <InfoRow label="Others (Ins/Packaging)" value={m(grn.bill.otherCharges)} />
            <InfoRow label="Taxable" value={m(grn.bill.taxable)} />
            <InfoRow label="GST" value={m(grn.bill.gst)} />
            <InfoRow label="R.Off" value={m(grn.bill.roundOff)} />
            <InfoRow label="Total" value={m(grn.bill.total)} />
          </div>
        ) : (
          <div style={{ padding: '14px 20px', fontSize: 13, color: 'var(--text-muted)' }}>
            No bill entered for this GRN yet. A bill appears in Purchase Outstandings once it is added.
          </div>
        )}
      </div>

      {grn.producesFabric && (
        <div className="card">
          <div className="card-header"><h2>Fabric Received (Fused)</h2></div>
          <table>
            <thead>
              <tr>
                <th>Fabric</th><th>Metres entries</th>
                <th style={{ textAlign: 'right' }}>Total Metres</th><th style={{ textAlign: 'right' }}>Job Rate</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ fontWeight: 600 }}>{grn.outputFabricCode} — {grn.outputFabricName}</td>
                <td>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11 }}>
                    {(grn.outputMeters ?? []).map((mt, i) => (
                      <span key={i} style={{ padding: '2px 8px', borderRadius: 6, border: '1px solid var(--border)', background: '#f8fafc', color: 'var(--text-muted)' }}>
                        {formatQty(mt)} m
                      </span>
                    ))}
                  </div>
                </td>
                <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatQty(grn.totalQuantity)}</td>
                <td style={{ textAlign: 'right' }}>{m(grn.outputRate ?? 0)}</td>
                <td style={{ textAlign: 'right', fontWeight: 600 }}>{m(grn.totalAmount)}</td>
              </tr>
            </tbody>
          </table>
          <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--text-muted)' }}>
            {grn.status === 'CONFIRMED'
              ? 'Added to stock as new rolls of this fabric.'
              : 'Will be added to stock as new rolls of this fabric when the GRN is confirmed.'}
            {grn.jobComplete && ' Confirming also consumes the fabrics that were sent and completes the job order.'}
          </div>
        </div>
      )}

      {!grn.producesFabric && <div className="card">
        <div className="card-header"><h2>Received Lines</h2></div>
        <table>
          <thead>
            <tr>
              <th style={{ width: 44 }}>#</th><th>Description</th><th>Unit</th>
              <th style={{ textAlign: 'right' }}>Ordered</th><th style={{ textAlign: 'right' }}>Earlier Received</th>
              <th style={{ textAlign: 'right' }}>Received</th><th style={{ textAlign: 'right' }}>Unit Price</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {grn.items.map((i, idx) => (
              <Fragment key={i.id}>
              <tr>
                <td>{idx + 1}</td>
                <td style={{ fontWeight: 600 }}>
                  {i.description}
                  {i.overReceived && <span style={{ marginLeft: 8, fontSize: 11, color: '#b45309', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 10, padding: '1px 8px' }}>Over balance</span>}
                </td>
                <td>{shortUnit(i.unitOfMeasure) || i.unitOfMeasure}</td>
                <td style={{ textAlign: 'right' }}>{formatQty(i.orderedQuantity)}</td>
                <td style={{ textAlign: 'right' }}>{formatQty(i.previouslyReceived)}</td>
                <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatQty(i.receivedQuantity)}</td>
                <td style={{ textAlign: 'right' }}>{m(i.unitPrice)}</td>
                <td style={{ textAlign: 'right', fontWeight: 600 }}>{m(i.amount)}</td>
              </tr>
              {i.rolls && i.rolls.length > 0 && (
                <tr>
                  <td />
                  <td colSpan={7} style={{ paddingTop: 0 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11 }}>
                      {i.rolls.map(r => (
                        <span key={r.rollId} style={{ padding: '2px 8px', borderRadius: 6, border: '1px solid var(--border)', background: '#f8fafc', color: 'var(--text-muted)' }}>
                          Roll #{r.rollNumber}: sent {formatQty(r.sentMeters)} m · returned {formatQty(r.returnedMeters)} m
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ fontWeight: 700, background: '#f8fafc' }}>
              <td colSpan={5} style={{ textAlign: 'right' }}>Total</td>
              <td style={{ textAlign: 'right' }}>{formatQty(grn.totalQuantity)}</td>
              <td />
              <td style={{ textAlign: 'right' }}>{m(grn.totalAmount)}</td>
            </tr>
          </tfoot>
        </table>
      </div>}
    </div>
  )
}
