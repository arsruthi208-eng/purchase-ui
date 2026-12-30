import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download } from '../icons'
import { stockApi, type StockStatement, type StockBalanceSummary } from '../api/stock'
import { exportStockStatement } from '../utils/exportStockStatement'
import '../pages/stock.css'

const n2 = (v: number) => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

type Preset = 'all' | 'month' | '30' | 'custom'

/**
 * Item statement: opening balance, every IN/OUT with the document that caused it, running balance, closing balance.
 * This is the page the godown team compares with the physical count.
 */
export function StockStatementDrawer({ itemType, summary, onClose }: {
  itemType: string
  summary: StockBalanceSummary
  onClose: () => void
}) {
  const [preset, setPreset] = useState<Preset>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [data, setData] = useState<StockStatement | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [onlyType, setOnlyType] = useState<'' | 'IN' | 'OUT'>('')
  const [search, setSearch] = useState('')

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
  }, [itemType, summary.referenceId, from, to])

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
  const drift = summary.drift ?? 0
  const hasDrift = itemType === 'FABRIC' && Math.abs(drift) > 0.005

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
              <b>Ledger and rolls disagree by {n2(Math.abs(drift))} {unit || 'm'}.</b> The ledger says {n2(summary.balance)}, but rolls in the godown add up to {n2(summary.rollTotal ?? 0)}.
              Cutting uses rolls, so use <b>Adjust Stock</b> to match the godown count.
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
