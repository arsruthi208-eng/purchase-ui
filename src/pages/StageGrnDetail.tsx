import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { stageGrnApi, type StageGrn } from '../api/stageGrn'
import { useApiData } from '../hooks/useApiData'
import { BackButton, Modal, statusBadge } from '../components/ui'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { printStageGrn, downloadStageGrnAsImage } from '../utils/printDc'
import { exportStageGrnDetail } from '../utils/grnExcel'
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
  const [confirming, setConfirming] = useState(false)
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

  const reviewReceipts = () => {
    const over = entered.find(i => pendingAfter(i) < 0)
    if (over) { showError('Quantity Exceeds Pending', `${over.styleName} ${over.gender} ${over.standard}: received + rejected cannot exceed pending (${over.pendingQty}).`); return }
    if (entered.length === 0) { showError('Nothing to Save', 'Enter a received or rejected quantity on at least one line.'); return }
    setConfirming(true)
  }

  const confirmSave = async () => {
    setBusy(true)
    try {
      const saved = await stageGrnApi.addReceipts(doc.id, {
        receivedDate: receiptDate,
        lines: entered.map(i => ({ itemId: i.id, receivedQty: num(entryOf(i.id).received), rejectedQty: num(entryOf(i.id).rejected), notes: entryOf(i.id).notes || undefined })),
      })
      setEntries({}); setConfirming(false); reload()
      if (saved.fullyReceived) closeGrn()
    } catch (e: any) { setConfirming(false); fail('Save Failed', e) } finally { setBusy(false) }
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
  const n = (v: number) => v.toLocaleString()
  const donePct = doc.totalSent ? Math.min(100, (doc.totalReceived / doc.totalSent) * 100) : 0
  const rejPct = doc.totalSent ? Math.min(100 - donePct, (doc.totalRejected / doc.totalSent) * 100) : 0
  const itemName = (i: StageGrn['items'][0]) => `${i.styleName} · ${i.gender} · ${i.standard}`

  const pendingItems = doc.items.filter(i => i.pendingQty > 0)
  const doneItems = doc.items.filter(i => i.pendingQty <= 0)
  const entTotRec = entered.reduce((a, i) => a + num(entryOf(i.id).received), 0)
  const entTotRej = entered.reduce((a, i) => a + num(entryOf(i.id).rejected), 0)
  const balanceAfterAll = doc.totalPending - entTotRec - entTotRej

  // Receipt history grouped by date, with running balance per item
  type HistRow = { id: string; date: string; name: string; rec: number; rej: number; notes?: string; balance: number }
  const hist: HistRow[] = []
  doc.items.forEach(item => {
    let running = item.sentQty
    ;[...item.receipts].sort((a, b) => a.receivedDate.localeCompare(b.receivedDate)).forEach(r => {
      running -= r.receivedQty + r.rejectedQty
      hist.push({ id: r.id, date: r.receivedDate, name: itemName(item), rec: r.receivedQty, rej: r.rejectedQty, notes: r.notes, balance: running })
    })
  })
  const days = Array.from(new Set(hist.map(h => h.date))).sort().reverse()

  const nextField = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (ev.key !== 'Enter') return
    ev.preventDefault()
    const all = Array.from(document.querySelectorAll<HTMLInputElement>('.sg-fields input.num'))
    all[all.indexOf(ev.currentTarget) + 1]?.focus()
  }

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BackButton onClick={() => navigate(-1)} />
          <div>
            <div className="page-title" style={{ marginBottom: 2, fontSize: 22 }}>{doc.grnNumber}</div>
            <span className={`badge ${statusBadge(doc.status)}`} style={{ fontSize: 13 }}>{doc.status === 'OPEN' ? 'OPEN' : 'CLOSED (locked)'}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => printStageGrn(doc)}>Print</button>
          <button className="btn btn-secondary" onClick={() => {
            try { exportStageGrnDetail(doc) } catch (e: any) { showError('Export Failed', e.message ?? 'Could not export GRN') }
          }}><Download size={15} />Export Excel</button>
          <button className="btn btn-secondary" disabled={downloading}
            onClick={async () => { setDownloading(true); try { await downloadStageGrnAsImage(doc) } finally { setDownloading(false) } }}>
            <Download size={15} />{downloading ? 'Preparing…' : 'Download Image'}
          </button>
          {isOpen && !hasReceipts && (
            <button className="btn btn-secondary" style={{ color: '#dc2626' }} onClick={deleteGrn}><Trash2 size={14} />Delete</button>
          )}
        </div>
      </div>

      <div className="sg-meta">
        <span><b>Source DC</b>{doc.sourceDcNumber || '—'}</span>
        <span><b>School</b>{doc.schoolName ?? '—'}</span>
        <span><b>Sales Order</b>{doc.schoolOrderNumber ?? '—'}</span>
        <span><b>GRN Date</b>{doc.receivedDate}</span>
        <span><b>Type</b>{doc.sourceLabel || doc.sourceType}</span>
        {doc.notes && <span><b>Notes</b>{doc.notes}</span>}
      </div>

      <div className="sg-tiles">
        <div className="sg-tile sent"><div className="t-label">Sent</div><div className="t-value">{n(doc.totalSent)}</div><div className="t-help">Pieces sent out in the DC</div></div>
        <div className="sg-tile ok"><div className="t-label">Received OK</div><div className="t-value">{n(doc.totalReceived)}</div><div className="t-help">Good pieces came back</div></div>
        <div className="sg-tile rej"><div className="t-label">Rejected</div><div className="t-value">{n(doc.totalRejected)}</div><div className="t-help">Damaged / not accepted</div></div>
        <div className={`sg-tile bal${doc.totalPending === 0 ? ' done' : ''}`}><div className="t-label">Balance</div><div className="t-value">{n(doc.totalPending)}</div><div className="t-help">{doc.totalPending === 0 ? 'Nothing left — complete' : 'Still to come back'}</div></div>
      </div>
      <div className="sg-progress" style={{ marginBottom: 6 }} title="Received and rejected out of sent">
        <div className="ok" style={{ width: `${donePct}%` }} /><div className="rej" style={{ width: `${rejPct}%` }} />
      </div>
      <div style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 20 }}>
        {n(doc.totalReceived + doc.totalRejected)} of {n(doc.totalSent)} pieces accounted for
      </div>

      {isOpen && doc.fullyReceived && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 18px', marginBottom: 20, background: '#ecfdf5', border: '1px solid #6ee7b7', borderRadius: 10 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 17, color: '#047857' }}>All pieces are received</div>
            <div style={{ fontSize: 15, color: '#065f46' }}>Sent {n(doc.totalSent)} = received {n(doc.totalReceived)} + rejected {n(doc.totalRejected)}. Close this GRN to complete it.</div>
          </div>
          <button className="btn btn-primary sg-big-btn" onClick={closeGrn}>Close GRN</button>
        </div>
      )}

      {isOpen && (
        <div className="sg-section entry">
          <div className="sg-section-head">
            <span>Record New Receipt</span>
            <label>Date received
              <input type="date" value={receiptDate} onChange={e => setReceiptDate(e.target.value)} />
            </label>
          </div>
          {pendingItems.length === 0 && <div className="sg-complete">All items are fully received.</div>}
          {pendingItems.map(item => {
            const e = entryOf(item.id)
            const left = pendingAfter(item)
            const cls = left < 0 ? 'bad' : left === 0 ? 'good' : 'warn'
            return (
              <div className="sg-card" key={item.id}>
                <div className="sg-card-title">{itemName(item)}</div>
                <div className="sg-card-line">
                  Sent <b>{n(item.sentQty)}</b> · Received <b>{n(item.receivedQty)}</b> · Rejected <b>{n(item.rejectedQty)}</b> · Balance <b style={{ color: 'var(--warning)' }}>{n(item.pendingQty)}</b>
                </div>
                <div className="sg-fields">
                  <div>
                    <label>Received now (OK)</label>
                    <input className="num" type="number" inputMode="numeric" min={0} placeholder="0" value={e.received}
                      onFocus={ev => ev.target.select()} onKeyDown={nextField}
                      onChange={ev => setEntry(item.id, { received: ev.target.value })} />
                    <button type="button" className="sg-fill" onClick={() => setEntry(item.id, { received: String(Math.max(0, item.pendingQty - num(e.rejected))) })}>Fill balance ({n(item.pendingQty)})</button>
                  </div>
                  <div>
                    <label>Rejected now (damaged)</label>
                    <input className="num" type="number" inputMode="numeric" min={0} placeholder="0" value={e.rejected}
                      onFocus={ev => ev.target.select()} onKeyDown={nextField}
                      onChange={ev => setEntry(item.id, { rejected: ev.target.value })} />
                  </div>
                  <div>
                    <label>Notes (optional)</label>
                    <input className="txt" placeholder="e.g. vehicle no., remarks" value={e.notes} onChange={ev => setEntry(item.id, { notes: ev.target.value })} />
                  </div>
                  <div>
                    <label>Balance after this entry</label>
                    <div className={`sg-after ${cls}`}>
                      {left < 0 ? `Too many (${n(-left)} over)` : left === 0 ? '0 — Complete' : `${n(left)} still to come`}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
          {doneItems.length > 0 && (
            <div className="sg-complete">Complete: {doneItems.map(itemName).join('  |  ')}</div>
          )}
          {pendingItems.length > 0 && (
            <div style={{ padding: '16px 20px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 16 }}>
              {entered.length > 0 && <span style={{ fontSize: 15 }}>{entered.length} item(s) filled</span>}
              <button className="btn btn-primary sg-big-btn" disabled={busy || entered.length === 0} onClick={reviewReceipts}>Review &amp; Save</button>
            </div>
          )}
        </div>
      )}

      <div className="sg-section history">
        <div className="sg-section-head"><span>Receipt History</span><span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-muted)' }}>Already saved</span></div>
        {days.length === 0 && <div className="sg-card" style={{ fontSize: 15, color: 'var(--text-muted)' }}>No receipts recorded yet.</div>}
        {days.map(d => {
          const rows = hist.filter(h => h.date === d)
          return (
            <div key={d}>
              <div className="sg-day">{d} — {rows.length} line(s)</div>
              <table className="sg-table">
                <thead><tr><th>Item</th><th style={{ textAlign: 'right' }}>Received OK</th><th style={{ textAlign: 'right' }}>Rejected</th><th style={{ textAlign: 'right' }}>Balance after</th><th>Notes</th>{isOpen && <th style={{ width: 50 }} />}</tr></thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{r.name}</td>
                      <td style={{ textAlign: 'right', color: 'var(--success)', fontWeight: 600 }}>{n(r.rec)}</td>
                      <td style={{ textAlign: 'right', color: r.rej > 0 ? 'var(--danger)' : 'var(--text-muted)' }}>{n(r.rej)}</td>
                      <td style={{ textAlign: 'right' }}><span className={`sg-pill ${r.balance === 0 ? 'good' : 'warn'}`}>{n(r.balance)}</span></td>
                      <td style={{ color: 'var(--text-muted)' }}>{r.notes || '—'}</td>
                      {isOpen && <td><button className="btn-icon" title="Remove this receipt line" style={{ color: '#dc2626' }} onClick={() => removeReceipt(r.id)}><Trash2 size={15} /></button></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        })}
      </div>

      {confirming && (
        <Modal title="Confirm Receipt" width={760} onClose={() => !busy && setConfirming(false)}>
          <div style={{ fontSize: 15, marginBottom: 12 }}>Receipt date: <b>{receiptDate}</b> · {doc.grnNumber}</div>
          <table className="sg-table">
            <thead><tr><th>Item</th><th style={{ textAlign: 'right' }}>Balance now</th><th style={{ textAlign: 'right' }}>Received OK</th><th style={{ textAlign: 'right' }}>Rejected</th><th style={{ textAlign: 'right' }}>Balance after</th></tr></thead>
            <tbody>
              {entered.map(i => {
                const left = pendingAfter(i)
                return (
                  <tr key={i.id}>
                    <td style={{ fontWeight: 600 }}>{itemName(i)}</td>
                    <td style={{ textAlign: 'right' }}>{n(i.pendingQty)}</td>
                    <td style={{ textAlign: 'right', color: 'var(--success)', fontWeight: 600 }}>{n(num(entryOf(i.id).received))}</td>
                    <td style={{ textAlign: 'right', color: 'var(--danger)' }}>{n(num(entryOf(i.id).rejected))}</td>
                    <td style={{ textAlign: 'right' }}><span className={`sg-pill ${left === 0 ? 'good' : 'warn'}`}>{n(left)}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div style={{ marginTop: 14, padding: '12px 14px', background: 'var(--off-white)', borderRadius: 8, fontSize: 16 }}>
            This entry: <b style={{ color: 'var(--success)' }}>{n(entTotRec)} received</b>, <b style={{ color: 'var(--danger)' }}>{n(entTotRej)} rejected</b>.<br />
            Balance remaining for this GRN: <b style={{ color: balanceAfterAll === 0 ? 'var(--success)' : 'var(--warning)' }}>{n(balanceAfterAll)}</b> (was {n(doc.totalPending)})
          </div>
          {balanceAfterAll === 0 && (
            <div style={{ marginTop: 10, color: '#047857', fontWeight: 600, fontSize: 15 }}>This will complete the GRN. You can then close it.</div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
            <button className="btn btn-secondary sg-big-btn" disabled={busy} onClick={() => setConfirming(false)}>Go Back &amp; Edit</button>
            <button className="btn btn-primary sg-big-btn" disabled={busy} onClick={confirmSave}>{busy ? 'Saving…' : 'Confirm & Save'}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
