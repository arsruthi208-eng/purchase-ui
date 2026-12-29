import { Fragment, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { FileText, Pencil, Printer, Download } from '../icons'
import { jobOrdersApi, type JobOrderDetail as JobOrderDetailType } from '../api/jobOrders'
import { jobOrderGrnsApi } from '../api/jobOrderGrns'
import { useApiData, useApiList } from '../hooks/useApiData'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { useJobOrderStatusAction } from '../hooks/useJobOrderStatusAction'
import { BackButton, InfoRow, DocStat, StatsStrip, StatDivider, statusBadge } from '../components/ui'
import { JobOrderFormModal } from '../components/JobOrderFormModal'
import { printJobOrder, downloadJobOrderAsImage } from '../utils/printJobOrder'
import { formatInr, formatQty } from '../utils/jobOrderCalc'
import { shortUnit } from '../utils/units'

export default function JobOrderDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: jo, loading, error, reload } = useApiData(
    () => id ? jobOrdersApi.getById(id) : Promise.resolve(null as JobOrderDetailType | null), [id]
  )
  const { data: grns, reload: reloadGrns } = useApiList(() => id ? jobOrderGrnsApi.list(id) : Promise.resolve([]), [id])
  const { dialog, showError, showConfirm } = useAlertDialog()
  const [editing, setEditing] = useState(false)
  const [docBusy, setDocBusy] = useState<'print' | 'image' | null>(null)
  const { requestStatusChange, busyId } = useJobOrderStatusAction({
    showConfirm, showError, onDone: () => { reload(); reloadGrns() },
  })

  const runDoc = async (kind: 'print' | 'image', fn: (jo: JobOrderDetailType) => Promise<void>) => {
    if (!jo) return
    setDocBusy(kind)
    try { await fn(jo) }
    catch (e: any) { showError(kind === 'print' ? 'Print Failed' : 'Download Failed', e.message ?? 'Could not prepare the document') }
    finally { setDocBusy(null) }
  }

  if (loading) return <div className="page"><div className="loading">Loading…</div></div>
  if (error || !jo) return (
    <div className="page">
      <BackButton onClick={() => navigate(-1)} />
      <div className="empty-state" style={{ marginTop: 24 }}><FileText size={40} /><p>{error || 'Not found'}</p></div>
    </div>
  )

  const isDraft = jo.status === 'DRAFT'
  const canReceive = jo.status === 'OPEN' || jo.status === 'PARTIALLY_RECEIVED'
  const canClose = canReceive || jo.status === 'RECEIVED'
  const pendingQty = jo.items.reduce((s, i) => s + Math.max(i.pendingQuantity ?? i.balanceQuantity, 0), 0)
  const fabricItems = jo.items.filter(i => i.fabricId)
  const fabricSent = fabricItems.reduce((s, i) => s + i.orderedQuantity, 0)
  const fabricUnreturned = fabricItems.reduce((s, i) => s + Math.max(i.pendingQuantity, 0), 0)
  const totalReceived = jo.items.reduce((s, i) => s + i.receivedQuantity, 0)
  const busy = busyId === jo.id

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BackButton onClick={() => navigate('/job-orders')} />
          <div>
            <div className="page-title" style={{ marginBottom: 2 }}>{jo.joNumber}</div>
            <span className={`badge ${statusBadge(jo.status)}`}>{jo.status.replace(/_/g, ' ')}</span>
            <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{jo.jobTypeName}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" disabled={docBusy !== null} onClick={() => runDoc('print', printJobOrder)}>
            <Printer size={16} />{docBusy === 'print' ? 'Preparing…' : 'Print / PDF'}
          </button>
          <button className="btn btn-secondary" disabled={docBusy !== null} onClick={() => runDoc('image', downloadJobOrderAsImage)}>
            <Download size={16} />{docBusy === 'image' ? 'Preparing…' : 'Download Image'}
          </button>
          {isDraft && <button className="btn btn-secondary" onClick={() => setEditing(true)}><Pencil size={16} />Edit</button>}
          {isDraft && (
            <button className="btn btn-primary" disabled={busy} onClick={() => requestStatusChange(jo, 'OPEN', undefined, fabricSent)}>
              {busy ? 'Opening…' : 'Open Job Order'}
            </button>
          )}
          {canReceive && (
            <button className="btn btn-primary" onClick={() => navigate(`/job-order-grns?jobOrderId=${jo.id}`)}>New GRN</button>
          )}
          {canClose && (
            <button className="btn btn-secondary" disabled={busy} onClick={() => requestStatusChange(jo, 'CLOSED', pendingQty, fabricUnreturned)}>
              {busy ? 'Closing…' : 'Close Job Order'}
            </button>
          )}
        </div>
      </div>

      {editing && (
        <JobOrderFormModal initial={jo} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload() }} />
      )}

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header" style={{ borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>Order Summary</h2>
        </div>
        <div style={{ padding: '16px 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: 14, columnGap: 40 }}>
          <InfoRow label="Job Order No" value={jo.joNumber} />
          <InfoRow label="Job Type" value={jo.jobTypeName} />
          <InfoRow label="Date" value={jo.joDate} />
          <InfoRow label="Required By" value={jo.expectedDeliveryDate ?? '—'} />
          <InfoRow label="Purchase Party" value={jo.purchasePartyName} />
          <InfoRow label="Status" value={jo.status.replace(/_/g, ' ')} />
          {jo.schoolOrderNumber && <InfoRow label="Sales Order" value={`${jo.schoolOrderNumber}${jo.schoolName ? ` · ${jo.schoolName}` : ''}`} />}
          {jo.deliveryAddress && <div style={{ gridColumn: '1 / -1' }}><InfoRow label="Delivery Address" value={jo.deliveryAddress} /></div>}
          {jo.notes && <div style={{ gridColumn: '1 / -1' }}><InfoRow label="Notes" value={jo.notes} /></div>}
        </div>
        <StatsStrip>
          <DocStat label="Lines" value={jo.items.length.toString()} />
          <StatDivider />
          <DocStat label="Total Ordered" value={formatQty(jo.totalQuantity)} />
          <StatDivider />
          <DocStat label="Received" value={formatQty(totalReceived)} />
          <StatDivider />
          <DocStat label="Pending" value={formatQty(pendingQty)} />
          <StatDivider />
          <DocStat label="Grand Total" value={formatInr(jo.grandTotal)} />
        </StatsStrip>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header"><h2>Job Lines</h2></div>
        <table>
          <thead>
            <tr>
              <th style={{ width: 44 }}>#</th><th>Description</th><th>Unit</th>
              <th style={{ textAlign: 'right' }}>Ordered</th><th style={{ textAlign: 'right' }}>Received</th>
              <th style={{ textAlign: 'right' }}>Pending</th><th style={{ textAlign: 'right' }}>Unit Price</th>
              <th style={{ textAlign: 'right' }}>Amount</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {jo.items.map(i => (
              <Fragment key={i.id}>
                <tr>
                  <td>{i.lineNo}</td>
                  <td style={{ fontWeight: 600 }}>{i.description}</td>
                  <td>{shortUnit(i.unitOfMeasure) || i.unitOfMeasure}</td>
                  <td style={{ textAlign: 'right' }}>{formatQty(i.orderedQuantity)}</td>
                  <td style={{ textAlign: 'right' }}>{formatQty(i.receivedQuantity)}</td>
                  <td style={{ textAlign: 'right', color: i.pendingQuantity < 0 ? '#b45309' : undefined }}>{formatQty(i.pendingQuantity)}</td>
                  <td style={{ textAlign: 'right' }}>{formatInr(i.unitPrice)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatInr(i.amount)}</td>
                  <td><span className={`badge ${statusBadge(i.status === 'PARTIAL' ? 'PARTIALLY_RECEIVED' : i.status)}`}>{i.status}</span></td>
                </tr>
                {i.rolls && i.rolls.length > 0 && (
                  <tr>
                    <td />
                    <td colSpan={8} style={{ paddingTop: 0 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11 }}>
                        {i.rolls.map(r => {
                          const back = r.returnedMeters != null
                          return (
                            <span key={r.rollId} style={{
                              padding: '2px 8px', borderRadius: 6, border: '1px solid var(--border)',
                              background: back ? '#dcfce7' : '#f8fafc', color: back ? '#15803d' : 'var(--text-muted)',
                            }}>
                              Roll #{r.rollNumber}: sent {formatQty(r.sentMeters)} m
                              {back ? (jo.producesFabric ? ' · consumed' : ` · returned ${formatQty(r.returnedMeters as number)} m`) : jo.status === 'DRAFT' ? ' · locked' : ' · with party'}
                            </span>
                          )
                        })}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ fontWeight: 700, background: '#f8fafc' }}>
              <td colSpan={7} style={{ textAlign: 'right' }}>Grand Total</td>
              <td style={{ textAlign: 'right' }}>{formatInr(jo.grandTotal)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="card">
        <div className="card-header"><h2>Goods Received Notes</h2>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{grns.length} GRN{grns.length !== 1 ? 's' : ''}</span>
        </div>
        {grns.length === 0 ? (
          <div style={{ padding: '14px 20px', fontSize: 13, color: 'var(--text-muted)' }}>
            {canReceive ? 'Nothing received yet. Use New GRN when the goods come back.' : 'No GRNs for this job order.'}
          </div>
        ) : (
          <table>
            <thead><tr><th>GRN No</th><th>Date</th><th style={{ textAlign: 'right' }}>Amount</th><th>Bill</th><th>Status</th></tr></thead>
            <tbody>
              {grns.map(g => (
                <tr key={g.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/job-order-grns/${g.id}`)}>
                  <td style={{ fontWeight: 600, color: 'var(--navy)' }}>{g.grnNumber}</td>
                  <td>{g.receivedDate}</td>
                  <td style={{ textAlign: 'right' }}>{formatInr(g.totalAmount)}</td>
                  <td>{g.billNo ? `${g.billNo} · ${formatInr(g.billTotal ?? 0)}` : <span style={{ color: 'var(--text-muted)' }}>No bill</span>}</td>
                  <td><span className={`badge ${statusBadge(g.status)}`}>{g.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
