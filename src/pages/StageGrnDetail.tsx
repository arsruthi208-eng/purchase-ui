import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { stageGrnApi, type StageGrn } from '../api/stageGrn'
import { useApiData } from '../hooks/useApiData'
import { BackButton, InfoRow, DocStat, StatsStrip, StatDivider, statusBadge } from '../components/ui'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { printStageGrn, downloadStageGrnAsImage } from '../utils/printDc'
import { Download, Trash2 } from '../icons'

const today = () => new Date().toISOString().slice(0, 10)

type Entry = { received: string; rejected: string; notes: string }
const emptyEntry: Entry = { received: '', rejected: '', notes: '' }

export default function StageGrnDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: doc, loading, reload } = useApiData(
    () => id ? stageGrnApi.getById(id) : Promise.resolve(null as StageGrn | null),
    [id]
  )
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [receiptDate, setReceiptDate] = useState(today())
  const [entries, setEntries] = useState<Record<string, Entry>>({})
  const { dialog, showError, showConfirm } = useAlertDialog()

  const fail = (title: string, e: any) =>
    isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError(title, e.response?.data?.message ?? e.message)

  const entryOf = (itemId: string) => entries[itemId] ?? emptyEntry
  const setEntry = (itemId: string, patch: Partial<Entry>) =>
    setEntries(prev => ({ ...prev, [itemId]: { ...entryOf(itemId), ...patch } }))

  if (loading) return <div className="page"><div className="loading">Loading…</div></div>
  if (!doc) return <div className="page"><div className="empty-state">Not found</div></div>

  const isOpen = doc.status === 'OPEN'
  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0))
  const entered = doc.items.filter(i => num(entryOf(i.id).received) + num(entryOf(i.id).rejected) > 0)
  const pendingAfter = (i: StageGrn['items'][0]) => i.pendingQty - num(entryOf(i.id).received) - num(entryOf(i.id).rejected)

  const saveReceipts = async () => {
    const over = entered.find(i => pendingAfter(i) < 0)
    if (over) { showError('Quantity Exceeds Pending', `${over.styleName} ${over.gender} ${over.standard}: received + rejected cannot exceed pending (${over.pendingQty}).`); return }
    if (entered.length === 0) { showError('Nothing to Save', 'Enter a received or rejected quantity on at least one line.'); return }
    setBusy(true)
    try {
      await stageGrnApi.addReceipts(doc.id, {
        receivedDate: receiptDate,
        lines: entered.map(i => ({ itemId: i.id, receivedQty: num(entryOf(i.id).received), rejectedQty: num(entryOf(i.id).rejected), notes: entryOf(i.id).notes || undefined })),
      })
      setEntries({}); reload()
    } catch (e: any) { fail('Save Failed', e) } finally { setBusy(false) }
  }

  const removeReceipt = (receiptId: string) =>
    showConfirm('Remove Receipt Line', 'This receipt line will be removed and the pending quantity restored.', async () => {
      try { await stageGrnApi.deleteReceipt(doc.id, receiptId); reload() } catch (e: any) { fail('Remove Failed', e) }
    })

  const closeGrn = () =>
    showConfirm('Close Stage GRN', `All pieces of ${doc.grnNumber} are accounted for. Closing locks the GRN and cannot be undone.`, async () => {
      try { await stageGrnApi.close(doc.id); reload() } catch (e: any) { fail('Close Failed', e) }
    })

  const deleteGrn = () =>
    showConfirm('Delete Stage GRN', `Permanently delete ${doc.grnNumber}?`, async () => {
      try { await stageGrnApi.delete(doc.id); navigate('/stage-grn', { replace: true }) } catch (e: any) { fail('Delete Failed', e) }
    })

  const hasReceipts = doc.items.some(i => i.receipts.length > 0)
  const numInput = { width: 80, textAlign: 'right' as const, padding: '3px 6px', border: '1px solid var(--border)', borderRadius: 4 }

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BackButton onClick={() => navigate(-1)} />
          <div>
            <div className="page-title" style={{ marginBottom: 2 }}>{doc.grnNumber}</div>
            <span className={`badge ${statusBadge(doc.status)}`}>{doc.status}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => printStageGrn(doc)}>Print</button>
          <button className="btn btn-secondary" disabled={downloading}
            onClick={async () => { setDownloading(true); try { await downloadStageGrnAsImage(doc) } finally { setDownloading(false) } }}>
            <Download size={15} />{downloading ? 'Preparing…' : 'Download Image'}
          </button>
          {isOpen && !hasReceipts && (
            <button className="btn btn-secondary" style={{ color: '#dc2626' }} onClick={deleteGrn}><Trash2 size={14} />Delete</button>
          )}
          {isOpen && (
            <button className="btn btn-primary" disabled={busy || entered.length === 0} onClick={saveReceipts}>
              {busy ? 'Saving…' : `Save Receipts${entered.length ? ` (${entered.length})` : ''}`}
            </button>
          )}
        </div>
      </div>

      {isOpen && doc.fullyReceived && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px', marginBottom: 16, background: '#ecfdf5', border: '1px solid #6ee7b7', borderRadius: 8 }}>
          <div>
            <div style={{ fontWeight: 700, color: '#047857' }}>All pieces are received</div>
            <div style={{ fontSize: 13, color: '#065f46' }}>Sent {doc.totalSent.toLocaleString()} = received {doc.totalReceived.toLocaleString()} + rejected {doc.totalRejected.toLocaleString()}. Close this Stage GRN to complete it.</div>
          </div>
          <button className="btn btn-primary" onClick={closeGrn}>Close Stage GRN</button>
        </div>
      )}

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header" style={{ borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>Summary</h2>
        </div>
        <div style={{ padding: '16px 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: 14, columnGap: 40 }}>
          <InfoRow label="GRN Number"   value={doc.grnNumber} />
          <InfoRow label="GRN Date"     value={doc.receivedDate} />
          <InfoRow label="Source Type"  value={doc.sourceLabel || doc.sourceType} />
          <InfoRow label="Source DC"    value={doc.sourceDcNumber || '—'} />
          <InfoRow label="School"       value={doc.schoolName ?? '—'} />
          <InfoRow label="Sales Order"  value={doc.schoolOrderNumber ?? '—'} />
          <InfoRow label="Status"       value={doc.status} />
          <InfoRow label="Notes"        value={doc.notes || '—'} />
        </div>
        <StatsStrip>
          <DocStat label="Items"    value={doc.items.length.toString()} />
          <StatDivider />
          <DocStat label="Sent"     value={doc.totalSent.toLocaleString()} />
          <StatDivider />
          <DocStat label="Received" value={doc.totalReceived.toLocaleString()} />
          <StatDivider />
          <DocStat label="Rejected" value={doc.totalRejected.toLocaleString()} />
          <StatDivider />
          <DocStat label="Pending"  value={doc.totalPending.toLocaleString()} />
        </StatsStrip>
      </div>

      <div className="card">
        <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2>Items &amp; Receipts</h2>
          {isOpen && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              Receipt date
              <input type="date" value={receiptDate} onChange={e => setReceiptDate(e.target.value)} />
            </label>
          )}
        </div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Style / Receipt</th>
              <th>Gender</th>
              <th>Standard</th>
              <th style={{ textAlign: 'right' }}>Sent</th>
              <th style={{ textAlign: 'right' }}>Received</th>
              <th style={{ textAlign: 'right' }}>Rejected</th>
              <th style={{ textAlign: 'right' }}>Pending</th>
              {isOpen && <th style={{ width: 36 }} />}
            </tr>
          </thead>
          {doc.items.map((item, idx) => {
            const e = entryOf(item.id)
            const left = pendingAfter(item)
            return (
              <tbody key={item.id} style={{ borderBottom: '2px solid var(--border)' }}>
                <tr style={{ background: 'var(--bg-secondary)' }}>
                  <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{idx + 1}</td>
                  <td style={{ fontWeight: 700 }}>{item.styleName}</td>
                  <td>{item.gender}</td>
                  <td>{item.standard}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{item.sentQty.toLocaleString()}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: 'var(--navy)' }}>{item.receivedQty.toLocaleString()}</td>
                  <td style={{ textAlign: 'right', color: item.rejectedQty > 0 ? '#dc2626' : 'var(--text-muted)' }}>{item.rejectedQty.toLocaleString()}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: item.pendingQty > 0 ? '#d97706' : '#16a34a' }}>{item.pendingQty.toLocaleString()}</td>
                  {isOpen && <td />}
                </tr>
                {item.receipts.map((r, ri) => (
                  <tr key={r.id}>
                    <td />
                    <td colSpan={3} style={{ paddingLeft: 24, fontSize: 13, color: 'var(--text-muted)' }}>
                      Receipt {ri + 1} — {r.receivedDate}{r.notes ? ` · ${r.notes}` : ''}
                    </td>
                    <td />
                    <td style={{ textAlign: 'right' }}>{r.receivedQty.toLocaleString()}</td>
                    <td style={{ textAlign: 'right', color: r.rejectedQty > 0 ? '#dc2626' : 'var(--text-muted)' }}>{r.rejectedQty.toLocaleString()}</td>
                    <td />
                    {isOpen && (
                      <td>
                        <button className="btn-icon" title="Remove receipt line" style={{ color: '#dc2626' }} onClick={() => removeReceipt(r.id)}><Trash2 size={13} /></button>
                      </td>
                    )}
                  </tr>
                ))}
                {isOpen && item.pendingQty > 0 && (
                  <tr>
                    <td />
                    <td colSpan={3} style={{ paddingLeft: 24 }}>
                      <input placeholder="+ New receipt line — notes (optional)" value={e.notes} onChange={ev => setEntry(item.id, { notes: ev.target.value })}
                        style={{ width: '100%', padding: '3px 6px', border: '1px dashed var(--border)', borderRadius: 4 }} />
                    </td>
                    <td />
                    <td style={{ textAlign: 'right' }}>
                      <input type="number" min={0} max={item.pendingQty} placeholder="Received" value={e.received} onChange={ev => setEntry(item.id, { received: ev.target.value })} style={numInput} />
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <input type="number" min={0} placeholder="Rejected" value={e.rejected} onChange={ev => setEntry(item.id, { rejected: ev.target.value })} style={numInput} />
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600, color: left < 0 ? '#dc2626' : left > 0 ? '#d97706' : '#16a34a' }}>{left}</td>
                    <td />
                  </tr>
                )}
              </tbody>
            )
          })}
          <tfoot>
            <tr style={{ borderTop: '2px solid var(--border)', fontWeight: 700 }}>
              <td colSpan={4} style={{ textAlign: 'right', paddingRight: 12, fontSize: 13 }}>Total</td>
              <td style={{ textAlign: 'right' }}>{doc.totalSent.toLocaleString()}</td>
              <td style={{ textAlign: 'right', color: 'var(--navy)' }}>{doc.totalReceived.toLocaleString()}</td>
              <td style={{ textAlign: 'right', color: '#dc2626' }}>{doc.totalRejected.toLocaleString()}</td>
              <td style={{ textAlign: 'right', color: '#d97706' }}>{doc.totalPending.toLocaleString()}</td>
              {isOpen && <td />}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}
