import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { packingApi, type PackingEntry } from '../api/packing'
import { useApiData } from '../hooks/useApiData'
import { BackButton, InfoRow, DocStat, StatsStrip, StatDivider } from '../components/ui'
import { Download } from '../icons'
import { printPackingDc, downloadPackingDcAsImage } from '../utils/printDc'

function statusLabel(s: string) {
  if (s === 'OPEN_FOR_PACKING') return 'OPEN FOR PACKING'
  if (s === 'PACKED') return 'PACKED'
  if (s === 'CONFIRMED') return 'CONFIRMED'
  return s
}

function statusChipStyle(s: string): React.CSSProperties {
  if (s === 'PACKED')
    return { background: '#d1fae5', color: '#065f46', border: '1px solid #6ee7b7' }
  if (s === 'OPEN_FOR_PACKING')
    return { background: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d' }
  return { background: '#dbeafe', color: '#1e40af', border: '1px solid #93c5fd' }
}

export default function PackingDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [downloading, setDownloading] = useState(false)
  const { data: doc, loading } = useApiData(
    () => id ? packingApi.getById(id) : Promise.resolve(null as PackingEntry | null),
    [id]
  )

  if (loading) return <div className="page"><div className="loading">Loading…</div></div>
  if (!doc) return <div className="page"><div className="empty-state">Not found</div></div>

  const totalQty = doc.items.reduce((s, i) => s + i.quantity, 0)
  const totalOrdered = doc.items.reduce((s, i) => s + (i.orderedQuantity ?? 0), 0)
  const totalBalance = doc.items.reduce((s, i) => s + (i.balanceQuantity ?? 0), 0)
  const hasOrderData = doc.items.some(i => i.orderedQuantity != null)

  return (
    <div className="page">
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BackButton onClick={() => navigate(-1)} />
          <div>
            <div className="page-title" style={{ marginBottom: 4 }}>{doc.packingNumber}</div>
            <span style={{
              ...statusChipStyle(doc.status),
              display: 'inline-block', borderRadius: 12, padding: '2px 12px', fontSize: 12, fontWeight: 700,
            }}>
              {statusLabel(doc.status)}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => printPackingDc(doc)}>Print DC</button>
          <button
            className="btn btn-secondary" disabled={downloading}
            onClick={async () => { setDownloading(true); try { await downloadPackingDcAsImage(doc) } finally { setDownloading(false) } }}
          >
            <Download size={15} />{downloading ? 'Preparing…' : 'Download Image'}
          </button>
        </div>
      </div>

      {/* Document Summary */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header" style={{ borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>Document Summary</h2>
        </div>
        <div style={{ padding: '16px 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: 14, columnGap: 40 }}>
          <InfoRow label="Packing Number" value={doc.packingNumber} />
          <InfoRow label="Packing Date"   value={doc.packingDate} />
          <InfoRow label="School"         value={doc.schoolName} />
          {doc.schoolOrderNumber && <InfoRow label="School Order" value={doc.schoolOrderNumber} />}
          {doc.orderListLabel    && <InfoRow label="Order List"   value={doc.orderListLabel} />}
          {doc.manualOrderRef    && <InfoRow label="Manual Ref"   value={doc.manualOrderRef} />}
          <InfoRow label="Status" value={statusLabel(doc.status)} />
        </div>
        <StatsStrip>
          <DocStat label="Lines" value={doc.items.length.toString()} />
          <StatDivider />
          <DocStat label="Total Packed" value={totalQty.toLocaleString()} />
          {hasOrderData && <>
            <StatDivider />
            <DocStat label="Total Ordered" value={totalOrdered.toLocaleString()} />
            <StatDivider />
            <DocStat label="Balance" value={totalBalance.toLocaleString()} />
          </>}
        </StatsStrip>
      </div>

      {/* Items Table */}
      <div className="card">
        <div className="card-header">
          <h2>Packing Lines</h2>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{doc.items.length} line{doc.items.length !== 1 ? 's' : ''}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Style</th>
              <th>Gender</th>
              <th>Std / Size</th>
              {hasOrderData && <th style={{ textAlign: 'right' }}>Ordered</th>}
              <th style={{ textAlign: 'right' }}>Packed</th>
              {hasOrderData && <th style={{ textAlign: 'right' }}>Balance</th>}
            </tr>
          </thead>
          <tbody>
            {doc.items.map((item, idx) => (
              <tr key={item.id}>
                <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{idx + 1}</td>
                <td style={{ fontWeight: 600 }}>{item.styleName}</td>
                <td><span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 12, background: 'var(--off-white)', border: '1px solid var(--border)' }}>{item.gender}</span></td>
                <td>{item.size || item.standard || '—'}</td>
                {hasOrderData && (
                  <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>{item.orderedQuantity ?? '—'}</td>
                )}
                <td style={{ textAlign: 'right', fontWeight: 600, color: 'var(--navy)' }}>{item.quantity.toLocaleString()}</td>
                {hasOrderData && (
                  <td style={{ textAlign: 'right', fontWeight: 700,
                    color: (item.balanceQuantity ?? 0) > 0 ? '#92400e' : '#065f46'
                  }}>
                    {item.balanceQuantity ?? '—'}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ borderTop: '2px solid var(--border)', fontWeight: 700 }}>
              <td colSpan={hasOrderData ? 4 : 3} style={{ textAlign: 'right', paddingRight: 12, fontSize: 13 }}>Total</td>
              {hasOrderData && <td style={{ textAlign: 'right', color: 'var(--text-muted)', fontSize: 14 }}>{totalOrdered.toLocaleString()}</td>}
              <td style={{ textAlign: 'right', color: 'var(--navy)', fontSize: 15 }}>{totalQty.toLocaleString()}</td>
              {hasOrderData && <td style={{ textAlign: 'right', fontSize: 14, fontWeight: 700, color: totalBalance > 0 ? '#92400e' : '#065f46' }}>{totalBalance.toLocaleString()}</td>}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}
