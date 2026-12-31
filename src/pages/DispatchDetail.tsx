import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { dispatchApi, type DispatchEntry } from '../api/dispatch'
import { useApiData } from '../hooks/useApiData'
import { BackButton, InfoRow, DocStat, StatsStrip, StatDivider, statusBadge } from '../components/ui'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { Download } from '../icons'
import { printDispatchDc, downloadDispatchDcAsImage } from '../utils/printDc'

export default function DispatchDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: doc, loading, reload } = useApiData(
    () => id ? dispatchApi.getById(id) : Promise.resolve(null as DispatchEntry | null),
    [id]
  )
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const { dialog, showError, showConfirm } = useAlertDialog()

  const doDispatch = async () => {
    if (!doc) return
    setBusy(true)
    try { await dispatchApi.dispatch(doc.id); reload() }
    catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Dispatch Failed', e.message) }
    finally { setBusy(false) }
  }

  if (loading) return <div className="page"><div className="loading">Loading…</div></div>
  if (!doc) return <div className="page"><div className="empty-state">Not found</div></div>

  const totalQty = doc.items.reduce((s, i) => s + i.quantity, 0)
  const isParcel = doc.deliveryMode === 'PARCEL'

  // Group items by school order for display
  const groups = new Map<string, { label: string; items: typeof doc.items }>()
  doc.items.forEach(item => {
    const key = item.schoolOrderId ?? '__manual__'
    if (!groups.has(key)) {
      groups.set(key, { label: item.schoolOrderNumber ? `Order ${item.schoolOrderNumber}` : 'Manual items', items: [] })
    }
    groups.get(key)!.items.push(item)
  })
  const groupList = Array.from(groups.entries())

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BackButton onClick={() => navigate(-1)} />
          <div>
            <div className="page-title" style={{ marginBottom: 2 }}>{doc.dispatchNumber}</div>
            <span className={`badge ${statusBadge(doc.status)}`}>{doc.status}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => printDispatchDc(doc)}>Print DC</button>
          <button
            className="btn btn-secondary" disabled={downloading}
            onClick={async () => { setDownloading(true); try { await downloadDispatchDcAsImage(doc) } finally { setDownloading(false) } }}
          >
            <Download size={15} />{downloading ? 'Preparing…' : 'Download Image'}
          </button>
          {doc.status !== 'DISPATCHED' && (
            <button className="btn btn-primary" disabled={busy}
              onClick={() => showConfirm('Mark as Dispatched', 'This will finalize the dispatch and cannot be undone.', doDispatch)}>
              {busy ? 'Processing…' : 'Mark Dispatched'}
            </button>
          )}
        </div>
      </div>

      {/* Document Summary */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header" style={{ borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>Document Summary</h2>
        </div>
        <div style={{ padding: '16px 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: 14, columnGap: 40 }}>
          <InfoRow label="Dispatch Number" value={doc.dispatchNumber} />
          <InfoRow label="Dispatch Date"   value={doc.dispatchDate} />
          <InfoRow label="School"          value={doc.schoolName} />
          <InfoRow label="Status"          value={doc.status} />
          <InfoRow label="Delivery Mode"   value={isParcel ? '📦 Parcel / Courier' : '🚛 Direct Delivery'} />
          {doc.bundleCount != null && <InfoRow label="No. of Bundles" value={String(doc.bundleCount)} />}
          {isParcel ? (
            <>
              {doc.lrNumber    && <InfoRow label="LR Number"      value={doc.lrNumber} />}
              {doc.parcelService && <InfoRow label="Parcel Service" value={doc.parcelService} />}
            </>
          ) : (
            <>
              {doc.vehicleNumber && <InfoRow label="Vehicle Number" value={doc.vehicleNumber} />}
              {doc.driverName    && <InfoRow label="Driver Name"    value={doc.driverName} />}
            </>
          )}
          {doc.deliveryAddress && (
            <div style={{ gridColumn: '1 / -1' }}>
              <InfoRow label="Delivery Address" value={doc.deliveryAddress} />
            </div>
          )}
        </div>
        <StatsStrip>
          <DocStat label="Lines"                   value={doc.items.length.toString()} />
          <StatDivider />
          <DocStat label="Total Pieces Dispatched" value={totalQty.toLocaleString()} />
          {doc.bundleCount != null && <>
            <StatDivider />
            <DocStat label="Bundles" value={doc.bundleCount.toString()} />
          </>}
        </StatsStrip>
      </div>

      {/* Items — grouped by school order */}
      {groupList.map(([key, group]) => (
        <div key={key} className="card" style={{ marginBottom: 16 }}>
          <div className="card-header">
            <h2>{group.label}</h2>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {group.items.length} line{group.items.length !== 1 ? 's' : ''} · {group.items.reduce((s, i) => s + i.quantity, 0).toLocaleString()} pcs
            </span>
          </div>
          <table>
            <thead>
              <tr>
                <th>#</th><th>Style</th><th>Gender</th><th>Standard</th>
                <th style={{ textAlign: 'right' }}>Quantity</th>
              </tr>
            </thead>
            <tbody>
              {group.items.map((item, idx) => (
                <tr key={item.id}>
                  <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{idx + 1}</td>
                  <td style={{ fontWeight: 600 }}>{item.styleName}</td>
                  <td><span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 12, background: 'var(--off-white)', border: '1px solid var(--border)' }}>{item.gender}</span></td>
                  <td>{item.standard}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: 'var(--navy)' }}>{item.quantity.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {/* Total footer */}
      <div style={{ textAlign: 'right', fontSize: 14, fontWeight: 700, color: 'var(--navy)', padding: '8px 16px' }}>
        Grand Total: {totalQty.toLocaleString()} pieces
      </div>
    </div>
  )
}
