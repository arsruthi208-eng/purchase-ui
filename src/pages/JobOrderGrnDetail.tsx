import { Fragment, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { FileText, Pencil, Printer, Download, Trash2 } from '../icons'
import { jobOrderGrnsApi, type JobOrderGrnDetail as JobOrderGrnDetailType } from '../api/jobOrderGrns'
import { useApiData } from '../hooks/useApiData'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { useJobOrderGrnConfirm } from '../hooks/useJobOrderGrnConfirm'
import { BackButton, statusBadge } from '../components/ui'
import { JobOrderGrnFormModal } from '../components/JobOrderGrnFormModal'
import { JobOrderGrnBillModal } from '../components/JobOrderGrnBillModal'
import { exportJobOrderGrnDetail } from '../utils/grnExcel'
import { printJobOrderGrn, downloadJobOrderGrnAsImage } from '../utils/printJobOrderGrn'
import { formatInr, formatQty } from '../utils/jobOrderCalc'
import { shortUnit } from '../utils/units'
import '../components/jobGrn.css'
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
    <div className="page jog">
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

      <div className="jog-stat-row">
        <div className="jog-stat"><div className="k">Lines</div><div className="v">{grn.items.length}</div></div>
        <div className="jog-stat green"><div className="k">{grn.producesFabric ? 'Total metres' : 'Total received'}</div><div className="v">{formatQty(grn.totalQuantity)}</div></div>
        <div className="jog-stat"><div className="k">Grand total</div><div className="v">{m(grn.totalAmount)}</div></div>
        <div className={`jog-stat ${grn.bill ? 'green' : 'amber'}`}><div className="k">Party bill</div><div className="v" style={{ fontSize: 20 }}>{grn.bill ? `${grn.bill.billNo}` : 'Not entered'}</div></div>
      </div>

      <section className="jog-sec">
        <div className="jog-sec-head">
          <span className="jog-sec-no">1</span>
          <div><div className="jog-sec-title">Receipt details</div><div className="jog-sec-sub">Who sent it back and against which job order</div></div>
          <button className="btn btn-sm btn-secondary" style={{ marginLeft: 'auto' }} onClick={() => navigate(`/job-orders/${grn.jobOrderId}`)}>View Job Order</button>
        </div>
        <div className="jog-sec-body">
          <div className="jog-kv">
            <div><div className="k">GRN Number</div><div className="v">{grn.grnNumber}</div></div>
            <div><div className="k">Job Order</div><div className="v">{grn.joNumber} <span className="jog-chip">{grn.jobOrderStatus.replace(/_/g, ' ')}</span></div></div>
            <div><div className="k">Received Date</div><div className="v">{grn.receivedDate}</div></div>
            <div><div className="k">Purchase Party</div><div className="v">{grn.purchasePartyName}</div></div>
            <div><div className="k">Job Type</div><div className="v">{grn.jobTypeName}</div></div>
            <div><div className="k">Vehicle No.</div><div className="v">{grn.vehicleNumber ?? '—'}</div></div>
            {grn.notes && <div style={{ gridColumn: '1 / -1' }}><div className="k">Notes</div><div className="v" style={{ fontWeight: 500 }}>{grn.notes}</div></div>}
          </div>
        </div>
      </section>

      {grn.producesFabric && (
        <section className="jog-sec">
          <div className="jog-sec-head">
            <span className="jog-sec-no">2</span>
            <div><div className="jog-sec-title">Fabric received (fused)</div><div className="jog-sec-sub">The new fabric that came back from the party</div></div>
            <div className="jog-sec-right">{formatQty(grn.totalQuantity)} m</div>
          </div>
          <table className="jog-table">
            <thead>
              <tr>
                <th>Fabric</th><th>Metres entries</th>
                <th className="r">Total metres</th><th className="r">Job rate</th><th className="r">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ fontWeight: 700 }}>{grn.outputFabricCode} — {grn.outputFabricName}</td>
                <td>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {(grn.outputMeters ?? []).map((mt, i) => (
                      <span key={i} className="jog-chip" style={{ background: '#f3f6fc', border: '1px solid #c9d3e8' }}>{formatQty(mt)} m</span>
                    ))}
                  </div>
                </td>
                <td className="r" style={{ fontWeight: 700 }}>{formatQty(grn.totalQuantity)}</td>
                <td className="r">{m(grn.outputRate ?? 0)}</td>
                <td className="r" style={{ fontWeight: 700 }}>{m(grn.totalAmount)}</td>
              </tr>
            </tbody>
          </table>
        </section>
      )}

      {!grn.producesFabric && (
        <section className="jog-sec">
          <div className="jog-sec-head">
            <span className="jog-sec-no">2</span>
            <div><div className="jog-sec-title">Received lines</div><div className="jog-sec-sub">What came back against each line of the job order</div></div>
            <div className="jog-sec-right">{m(grn.totalAmount)}</div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="jog-table">
              <thead>
                <tr>
                  <th style={{ width: 44 }}>#</th><th>Description</th><th>Unit</th>
                  <th className="r">Ordered</th><th className="r">Earlier received</th>
                  <th className="r">Received</th><th className="r">Unit price</th><th className="r">Amount</th>
                </tr>
              </thead>
              <tbody>
                {grn.items.map((i, idx) => (
                  <Fragment key={i.id}>
                    <tr>
                      <td>{idx + 1}</td>
                      <td style={{ fontWeight: 600 }}>
                        {i.description}
                        {i.overReceived && <span style={{ marginLeft: 8, fontSize: 13, color: '#b45309', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 10, padding: '1px 10px' }}>Over balance</span>}
                      </td>
                      <td>{shortUnit(i.unitOfMeasure) || i.unitOfMeasure}</td>
                      <td className="r">{formatQty(i.orderedQuantity)}</td>
                      <td className="r">{formatQty(i.previouslyReceived)}</td>
                      <td className="r" style={{ fontWeight: 700 }}>{formatQty(i.receivedQuantity)}</td>
                      <td className="r">{m(i.unitPrice)}</td>
                      <td className="r" style={{ fontWeight: 700 }}>{m(i.amount)}</td>
                    </tr>
                    {i.rolls && i.rolls.length > 0 && (
                      <tr>
                        <td />
                        <td colSpan={7} style={{ paddingTop: 0 }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            {i.rolls.map(r => (
                              <span key={r.rollId} className="jog-chip" style={{ background: '#f3f6fc', border: '1px solid #c9d3e8', color: 'var(--text-main)' }}>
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
                <tr><td colSpan={5} className="r">Total</td><td className="r">{formatQty(grn.totalQuantity)}</td><td /><td className="r">{m(grn.totalAmount)}</td></tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      <section className="jog-sec">
        <div className="jog-sec-head">
          <span className="jog-sec-no">3</span>
          <div><div className="jog-sec-title">Stock effect</div><div className="jog-sec-sub">What this GRN does to your stock</div></div>
          <span className={`jog-chip ${grn.status === 'CONFIRMED' ? '' : ''}`} style={{ marginLeft: 'auto', background: grn.status === 'CONFIRMED' ? '#dcfce7' : '#fef3c7', color: grn.status === 'CONFIRMED' ? '#166534' : '#92400e' }}>
            {grn.status === 'CONFIRMED' ? 'Applied to stock' : 'Not applied yet (draft)'}
          </span>
        </div>
        <div className="jog-sec-body">
          <div className="jog-effect">
            {grn.producesFabric ? (
              <>
                <b>{formatQty(grn.totalQuantity)} m</b> of <b>{grn.outputFabricName}</b> {grn.status === 'CONFIRMED' ? 'was added to stock as 1 roll' : 'will be added to stock as 1 roll when this GRN is confirmed'}.
                <br />
                {grn.jobComplete
                  ? 'Confirming also consumes the fabrics that were sent and completes the job order.'
                  : 'The fabrics sent stay with the party until the job is marked complete.'}
              </>
            ) : (
              <>
                <b>{formatQty(grn.totalQuantity)}</b> {grn.status === 'CONFIRMED' ? 'was received' : 'will be received when this GRN is confirmed'} against {grn.joNumber}. Fabric rolls that come back return to stock with their original roll numbers.
              </>
            )}
          </div>
        </div>
      </section>

      <section className="jog-sec">
        <div className="jog-sec-head">
          <span className="jog-sec-no">4</span>
          <div><div className="jog-sec-title">Party bill</div><div className="jog-sec-sub">A bill appears in Purchase Outstandings once it is added</div></div>
          <button className="btn btn-sm btn-secondary" style={{ marginLeft: 'auto' }} onClick={() => setBillOpen(true)}>{grn.bill ? 'Edit Bill' : 'Add Bill'}</button>
        </div>
        <div className="jog-sec-body">
          {grn.bill ? (
            <div className="jog-kv">
              <div><div className="k">Bill No</div><div className="v">{grn.bill.billNo}</div></div>
              <div><div className="k">Bill Date</div><div className="v">{grn.bill.billDate}</div></div>
              <div><div className="k">Particulars</div><div className="v">{grn.bill.particulars ?? '—'}</div></div>
              <div><div className="k">Qty</div><div className="v">{formatQty(grn.bill.qty)}</div></div>
              <div><div className="k">Price</div><div className="v">{m(grn.bill.price)}</div></div>
              <div><div className="k">Amount</div><div className="v">{m(grn.bill.amount)}</div></div>
              <div><div className="k">Others (Ins/Packaging)</div><div className="v">{m(grn.bill.otherCharges)}</div></div>
              <div><div className="k">Taxable</div><div className="v">{m(grn.bill.taxable)}</div></div>
              <div><div className="k">GST</div><div className="v">{m(grn.bill.gst)}</div></div>
              <div><div className="k">R.Off</div><div className="v">{m(grn.bill.roundOff)}</div></div>
              <div><div className="k">Total</div><div className="v" style={{ color: 'var(--navy)' }}>{m(grn.bill.total)}</div></div>
            </div>
          ) : (
            <div style={{ fontSize: 15, color: 'var(--text-muted)' }}>No bill entered for this GRN yet.</div>
          )}
        </div>
      </section>
    </div>
  )
}
