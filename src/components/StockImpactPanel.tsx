import { useEffect, useState } from 'react'
import { stockApi, type StockBalanceSummary } from '../api/stock'
import '../pages/stock.css'

export interface ImpactNeed { referenceId: string; name: string; qty: number; unit: string }

const n2 = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 2 })

/**
 * "What will happen to stock if I confirm this DC?" - shown on DRAFT documents.
 * Stock now = live ledger balance; This DC takes = quantity on this document; Balance after = what the godown
 * statement will show. Reports to the parent whether anything is short so Confirm can be disabled.
 */
export function StockImpactPanel({ itemType, needs, onShortChange }: {
  itemType: 'FABRIC' | 'ACCESSORY'
  needs: ImpactNeed[]
  onShortChange?: (short: boolean) => void
}) {
  const [bal, setBal] = useState<Record<string, StockBalanceSummary>>({})
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let live = true
    stockApi.listBalances(itemType)
      .then(list => { if (live) { setBal(Object.fromEntries(list.map(b => [b.referenceId, b]))); setLoaded(true) } })
      .catch(() => { if (live) setLoaded(true) })
    return () => { live = false }
  }, [itemType])

  // group by item (a coat uses the same fabric on several lines)
  const grouped = Object.values(needs.reduce<Record<string, ImpactNeed>>((acc, n) => {
    acc[n.referenceId] = acc[n.referenceId] ? { ...acc[n.referenceId], qty: acc[n.referenceId].qty + n.qty } : { ...n }
    return acc
  }, {}))

  const lines = grouped.map(n => {
    const b = bal[n.referenceId]
    const now = b?.balance ?? 0
    const reserved = b?.reserved ?? 0
    const otherDrafts = Math.max(0, reserved - n.qty)   // this draft is part of "reserved"
    const after = now - n.qty
    return { ...n, now, otherDrafts, after, short: after < -0.0005 }
  })
  const anyShort = loaded && lines.some(l => l.short)

  useEffect(() => { onShortChange?.(anyShort) }, [anyShort])

  if (grouped.length === 0) return null
  return (
    <div className="card stk" style={{ marginBottom: 20, borderColor: anyShort ? '#dc2626' : undefined, borderWidth: 1.5 }}>
      <div className="card-header">
        <h2>Stock impact if you confirm</h2>
        <span className={`stk-chip ${!loaded ? 'navy' : anyShort ? 'red' : 'green'}`}>
          {!loaded ? 'Checking…' : anyShort ? 'Not enough stock' : 'Stock is sufficient'}
        </span>
      </div>
      <table>
        <thead>
          <tr>
            <th>{itemType === 'FABRIC' ? 'Fabric' : 'Accessory'}</th>
            <th className="stk-num">Stock now</th>
            <th className="stk-num">This DC takes</th>
            <th className="stk-num">Balance after</th>
            <th className="stk-num" title="Promised to other draft DCs">Held by other drafts</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(l => (
            <tr key={l.referenceId} style={l.short ? { background: '#fef2f2' } : undefined}>
              <td className="stk-item-name">{l.name}</td>
              <td className="stk-num">{loaded ? `${n2(l.now)} ${l.unit}` : '…'}</td>
              <td className="stk-num stk-out">-{n2(l.qty)} {l.unit}</td>
              <td className={`stk-num stk-bal ${l.short ? 'stk-neg' : ''}`}>{loaded ? `${n2(l.after)} ${l.unit}` : '…'}</td>
              <td className="stk-num" style={{ color: l.otherDrafts > 0 ? '#b45309' : 'var(--text-light)' }}>
                {l.otherDrafts > 0 ? `${n2(l.otherDrafts)} ${l.unit}` : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {anyShort && (
        <div className="stk-hint" style={{ color: '#991b1b', background: '#fef2f2' }}>
          Short by {lines.filter(l => l.short).map(l => `${n2(-l.after)} ${l.unit} of ${l.name}`).join(', ')}. Receive stock (GRN / opening stock) or reduce the quantity before confirming.
        </div>
      )}
    </div>
  )
}
