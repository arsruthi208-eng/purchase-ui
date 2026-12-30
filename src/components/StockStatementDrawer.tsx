import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download } from '../icons'
import { stockApi, type StockStatement, type StockBalanceSummary } from '../api/stock'
import { exportStockStatement } from '../utils/exportStockStatement'
import { today } from './ui'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import '../pages/stock.css'

const n2 = (v: number) => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

type Preset = 'all' | 'month' | '30' | 'custom'

/**
 * Item statement: opening balance, every IN/OUT with the document that caused it, running balance, closing balance.
 * This is the page the godown team compares with the physical count.
 */
export function StockStatementDrawer({ itemType, summary, onClose, onReconciled }: {
  itemType: string
  summary: StockBalanceSummary
  onClose: () => void
  /** Called after a successful match-ledger-to-rolls so the parent can reload balances. */
  onReconciled?: () => void
}) {
  const [preset, setPreset] = useState<Preset>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [data, setData] = useState<StockStatement | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [onlyType, setOnlyType] = useState<'' | 'IN' | 'OUT'>('')
  const [search, setSearch] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const [showReconcile, setShowReconcile] = useState(false)
  const [reconcileReason, setReconcileReason] = useState('')
  const [reconcileSaving, setReconcileSaving] = useState(false)
  const [reconcileError, setReconcileError] = useState('')
  // After a successful reconcile the parent refreshes balances; keep local numbers until then.
  const [localDrift, setLocalDrift] = useState(summary.drift ?? 0)
  const [localBalance, setLocalBalance] = useState(summary.balance)
  const [localRollTotal, setLocalRollTotal] = useState(summary.rollTotal ?? 0)

  useEffect(() => {
    setLocalDrift(summary.drift ?? 0)
    setLocalBalance(summary.balance)
    setLocalRollTotal(summary.rollTotal ?? 0)
  }, [summary])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    setLoading(true); setError('')
    stockApi.ledger(itemType, summary.referenceId, from || undefined, to || undefined)
      .then(setData)
      .catch((e: any) => setError(e?.response?.data?.message ?? e.message ?? 'Could not load statement'))
      .finally(() => setLoading(false))
  }, [itemType, summary.referenceId, from, to, reloadKey])

  const applyPreset = (p: Preset) => {
    setPreset(p)
    const now = new Date()
    if (p === 'all') { setFrom(''); setTo('') }
    if (p === 'month') { setFrom(iso(new Date(now.getFullYear(), now.getMonth(), 1))); setTo('') }
    if (p === '30') { const d = new Date(); d.setDate(d.getDate() - 30); setFrom(iso(d)); setTo('') }
  }

  const rows = useMemo(() => {
    if (!data) return []
    const q = search.trim().toLowerCase()
    return data.rows.filter(r =>
      (!onlyType || r.movement === onlyType) &&
      (!q || [r.docNumber, r.party, r.detail, r.sourceLabel, r.notes].some(x => (x ?? '').toLowerCase().includes(q))))
  }, [data, onlyType, search])

  const unit = data?.unit ?? ''
  const hasDrift = itemType === 'FABRIC' && Math.abs(localDrift) > 0.005
  const delta = localRollTotal - localBalance

  const doReconcile = async () => {
    if (!reconcileReason.trim()) { setReconcileError('Enter a reason (e.g. godown count matches rolls)'); return }
    setReconcileSaving(true); setReconcileError('')
    try {
      const res = await stockApi.reconcileFabricToRolls({
        fabricId: summary.referenceId,
        reconciliationDate: today(),
        reason: reconcileReason.trim(),
      })
      setLocalBalance(res.newQuantity)
      setLocalRollTotal(res.rollTotal)
      setLocalDrift(0)
      setShowReconcile(false)
      setReconcileReason('')
      setReloadKey(k => k + 1)
      onReconciled?.()
    } catch (e: any) {
      if (isForbiddenError(e)) setReconcileError(PERMISSION_DENIED_MSG)
      else setReconcileError(e?.response?.data?.message ?? e.message ?? 'Reconcile failed')
    } finally {
      setReconcileSaving(false)
    }
  }

  return (
    <div className="stk-overlay" onClick={onClose}>
      <div className="stk-drawer" onClick={e => e.stopPropagation()} role="dialog" aria-label="Stock statement">
        <div className="stk-drawer-head">
          <div>
            <h2>{summary.referenceName}</h2>
            <div className="sub">Stock statement &middot; {itemType === 'FABRIC' ? 'Fabric' : 'Accessory'} &middot; every movement with its document</div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={() => data && exportStockStatement(data)} disabled={!data}><Download size={15} style={{ verticalAlign: -2, marginRight: 6 }} />Excel</button>
            <button onClick={onClose}>Close ✕</button>
          </div>
        </div>

        <div className="stk-drawer-body">
          {hasDrift && (
            <div className="stk-warn">
              <b>Ledger and rolls disagree by {n2(Math.abs(localDrift))} {unit || 'm'}.</b>
              {' '}The ledger (passbook) says {n2(localBalance)}, but rolls add up to {n2(localRollTotal)}.
              Cutting uses rolls — so if the physical godown matches the roll total ({n2(localRollTotal)}),
              use <b>Match ledger to rolls</b> to bring the passbook into line.
              {' '}If the godown matches the ledger instead, correct individual roll metres with <b>Adjust Stock</b> first.
              <div style={{ marginTop: 12 }}>
                {!showReconcile ? (
                  <button
                    type="button"
                    className="stk-pill on"
                    onClick={() => { setShowReconcile(true); setReconcileError(''); setReconcileReason('') }}
                  >
                    Match ledger to rolls ({delta > 0 ? '+' : ''}{n2(delta)} {unit || 'm'})
                  </button>
                ) : (
                  <div style={{ background: '#fff', border: '1.5px solid #f59e0b', borderRadius: 10, padding: 14, maxWidth: 560 }}>
                    <div style={{ fontSize: 15, marginBottom: 10, color: 'var(--text-main)' }}>
                      This will book <b>{delta > 0 ? '+' : ''}{n2(delta)} {unit || 'm'}</b> on the ledger only.
                      Rolls stay as they are. New balance will be <b>{n2(localRollTotal)}</b>.
                    </div>
                    <label style={{ fontSize: 14, fontWeight: 600, display: 'block', marginBottom: 4 }}>Reason *</label>
                    <input
                      style={{ width: '100%', marginBottom: 8 }}
                      placeholder="e.g. Godown count matches rolls after recount"
                      value={reconcileReason}
                      onChange={e => setReconcileReason(e.target.value)}
                    />
                    {reconcileError && <div style={{ color: '#b91c1c', fontSize: 14, marginBottom: 8 }}>{reconcileError}</div>}
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="stk-pill on" disabled={reconcileSaving} onClick={doReconcile}>
                        {reconcileSaving ? 'Saving…' : 'Confirm match'}
                      </button>
                      <button type="button" className="stk-pill" disabled={reconcileSaving} onClick={() => setShowReconcile(false)}>Cancel</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="stk-filters">
            <div className="f">
              <label>Period</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className={`stk-pill ${preset === 'all' ? 'on' : ''}`} onClick={() => applyPreset('all')}>All time</button>
                <button className={`stk-pill ${preset === 'month' ? 'on' : ''}`} onClick={() => applyPreset('month')}>This month</button>
                <button className={`stk-pill ${preset === '30' ? 'on' : ''}`} onClick={() => applyPreset('30')}>Last 30 days</button>
              </div>
            </div>
            <div className="f"><label>From</label><input type="date" value={from} onChange={e => { setPreset('custom'); setFrom(e.target.value) }} /></div>
            <div className="f"><label>To</label><input type="date" value={to} onChange={e => { setPreset('custom'); setTo(e.target.value) }} /></div>
            <div className="f">
              <label>Show</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className={`stk-pill ${onlyType === '' ? 'on' : ''}`} onClick={() => setOnlyType('')}>All</button>
                <button className={`stk-pill ${onlyType === 'IN' ? 'on' : ''}`} onClick={() => setOnlyType('IN')}>IN</button>
                <button className={`stk-pill ${onlyType === 'OUT' ? 'on' : ''}`} onClick={() => setOnlyType('OUT')}>OUT</button>
              </div>
            </div>
            <div className="f" style={{ flex: 1, minWidth: 200 }}>
              <label>Search document / party</label>
              <input style={{ width: '100%' }} placeholder="e.g. AUCU090, school name…" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
          </div>

          {error && <div className="stk-warn" style={{ background: '#fee2e2', borderColor: '#dc2626', color: '#7f1d1d' }}>{error}</div>}

          {data && (
            <div className="stk-cards">
              <div className="stk-card navy"><div className="k">Opening balance</div><div className="v">{n2(data.openingBalance)}</div><div className="s">{unit} before {data.from ?? 'first entry'}</div></div>
              <div className="stk-card green"><div className="k">Total IN</div><div className="v">+{n2(data.totalIn)}</div><div className="s">{unit} received</div></div>
              <div className="stk-card red"><div className="k">Total OUT</div><div className="v">-{n2(data.totalOut)}</div><div className="s">{unit} issued / consumed</div></div>
              <div className="stk-card navy"><div className="k">Closing balance</div><div className="v">{n2(data.closingBalance)}</div><div className="s">{unit} {data.to ? `on ${data.to}` : 'now'}</div></div>
              {(summary.reserved ?? 0) > 0 && !to && (
                <div className="stk-card amber"><div className="k">Reserved by drafts</div><div className="v">{n2(summary.reserved ?? 0)}</div><div className="s">available {n2(summary.available ?? 0)} {unit}</div></div>
              )}
            </div>
          )}

          {loading ? <div className="loading">Loading statement…</div> : data && (
            <div className="stk-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 110 }}>Date</th>
                    <th>Document</th>
                    <th>Party / School / Unit</th>
                    <th>Details</th>
                    <th style={{ textAlign: 'right' }}>IN</th>
                    <th style={{ textAlign: 'right' }}>OUT</th>
                    <th style={{ textAlign: 'right' }}>Balance</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="stk-open-row"><td colSpan={6}>Opening balance</td><td className="stk-num">{n2(data.openingBalance)}</td></tr>
                  {rows.length === 0 ? (
                    <tr><td colSpan={7}><div className="empty-state">No movements for this filter.</div></td></tr>
                  ) : rows.map(r => (
                    <tr key={r.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{r.date}</td>
                      <td className="stk-doc">
                        {r.route && r.docNumber
                          ? <Link className="stk-link" to={r.route} onClick={onClose}>{r.docNumber}</Link>
                          : (r.docNumber ?? '—')}
                        <small>{r.sourceLabel}</small>
                      </td>
                      <td>{r.party ?? '—'}</td>
                      <td>
                        {r.detail ?? '—'}
                        {r.notes && <div className="stk-note">{r.notes}</div>}
                      </td>
                      <td className="stk-num stk-in">{r.movement === 'IN' ? `+${n2(r.quantity)}` : ''}</td>
                      <td className="stk-num stk-out">{r.movement === 'OUT' ? `-${n2(r.quantity)}` : ''}</td>
                      <td className={`stk-num stk-bal ${r.runningBalance < 0 ? 'stk-neg' : ''}`}>{n2(r.runningBalance)}</td>
                    </tr>
                  ))}
                  <tr className="stk-close-row">
                    <td colSpan={4}>Closing balance</td>
                    <td className="stk-num">+{n2(data.totalIn)}</td>
                    <td className="stk-num">-{n2(data.totalOut)}</td>
                    <td className="stk-num">{n2(data.closingBalance)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
