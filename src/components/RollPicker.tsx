import type { FabricRoll } from '../api/fabricRolls'
import { shortUnit } from '../utils/units'

/** Compact roll picker shown per cutting line */
export function RollPicker({
  rolls,
  selectedIds,
  blockedIds = [],
  onToggle,
  requiredMeters,
  unitOfMeasure,
  ownIds = [],
  reservedBy = 'a Draft DC',
  reservedHint = 'confirm or edit that DC to free this roll',
}: {
  rolls: FabricRoll[]
  selectedIds: string[]
  /** Rolls already picked on another line of this form */
  blockedIds?: string[]
  onToggle: (id: string) => void
  requiredMeters?: number
  unitOfMeasure: string
  /** Rolls reserved by the document being edited: shown as normal selectable rolls */
  ownIds?: string[]
  /** Who holds the other reserved rolls (wording only) */
  reservedBy?: string
  reservedHint?: string
}) {
  const unit = shortUnit(unitOfMeasure)
  const availableRolls = rolls.filter(r => (r.status === 'AVAILABLE' || (r.status === 'IN_USE' && ownIds.includes(r.id))) && !blockedIds.includes(r.id))
  const reservedRolls  = rolls.filter(r => r.status === 'IN_USE' && !ownIds.includes(r.id))

  if (rolls.length === 0) return (
    <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '4px 0' }}>
      No rolls for this fabric yet.
    </div>
  )
  const selectedMeters = availableRolls.filter(r => selectedIds.includes(r.id)).reduce((s, r) => s + r.quantityMeters, 0)
  const reservedMeters = reservedRolls.reduce((s, r) => s + r.quantityMeters, 0)
  const shortage = requiredMeters != null && requiredMeters > 0 ? requiredMeters - selectedMeters : 0

  return (
    <div>
      {/* Required vs selected summary bar */}
      {requiredMeters != null && requiredMeters > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          marginBottom: 6, padding: '5px 10px',
          background: selectedMeters >= requiredMeters ? '#dcfce7' : '#fef9c3',
          borderRadius: 6, border: `1px solid ${selectedMeters >= requiredMeters ? '#86efac' : '#fde047'}`,
        }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#92400e' }}>
            Required: <strong style={{ fontSize: 13, color: '#78350f' }}>{requiredMeters.toFixed(2)} {unit}</strong>
          </span>
          <span style={{ fontSize: 11, fontWeight: 700, color: selectedMeters >= requiredMeters ? '#15803d' : '#b45309' }}>
            Selected: {selectedMeters.toFixed(2)} {unit}
            {shortage > 0 && <span style={{ color: '#dc2626', marginLeft: 6 }}>({shortage.toFixed(2)} {unit} short)</span>}
            {shortage <= 0 && selectedMeters > 0 && <span style={{ color: '#15803d', marginLeft: 6 }}>✓</span>}
          </span>
        </div>
      )}

      {/* Reserved rolls notice — only shown if some rolls are IN_USE */}
      {reservedRolls.length > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 6,
          marginBottom: 6, padding: '5px 10px',
          background: '#fef3c7', borderRadius: 6, border: '1px solid #fde68a',
          fontSize: 11, color: '#92400e',
        }}>
          <span style={{ fontWeight: 700 }}>⚠ {reservedRolls.length} roll{reservedRolls.length !== 1 ? 's' : ''} ({reservedMeters.toFixed(2)} {unit}) reserved in {reservedBy}</span>
          <span style={{ color: '#b45309' }}>— shown below in grey, not selectable</span>
        </div>
      )}

      {/* Roll count bar */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        marginBottom: 8, padding: '5px 10px',
        background: selectedIds.length > 0 ? '#eff6ff' : '#f8fafc',
        borderRadius: 6, border: '1px solid var(--border)',
      }}>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Tap a roll to select / deselect &nbsp;·&nbsp; {availableRolls.length} available
        </span>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--navy)' }}>
          {selectedIds.length} selected &nbsp;=&nbsp; {selectedMeters.toFixed(2)} {unit}
        </span>
      </div>

      {/* Roll grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 6 }}>
        {/* AVAILABLE rolls — selectable */}
        {availableRolls.map(r => {
          const selected = selectedIds.includes(r.id)
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => onToggle(r.id)}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
                padding: '7px 10px', borderRadius: 7, cursor: 'pointer',
                transition: 'background 0.12s, border-color 0.12s',
                background: selected ? 'var(--navy)' : '#fff',
                color: selected ? '#fff' : 'var(--text)',
                border: `1.5px solid ${selected ? 'var(--navy)' : 'var(--border)'}`,
                textAlign: 'left',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, opacity: selected ? 0.75 : 0.5, letterSpacing: '0.03em' }}>
                ROLL NO: {r.rollNumber}
              </span>
              <span style={{ fontSize: 14, marginTop: 3, opacity: 0.85 }}>
                {r.quantityMeters.toFixed(2)} {unit}
              </span>
            </button>
          )
        })}

        {/* IN_USE rolls — greyed out, not selectable, labelled "Reserved" */}
        {reservedRolls.map(r => (
          <div
            key={r.id}
            title={`Reserved in ${reservedBy} — ${reservedHint}`}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
              padding: '7px 10px', borderRadius: 7,
              background: '#f3f4f6', color: '#9ca3af',
              border: '1.5px dashed #d1d5db',
              textAlign: 'left', cursor: 'not-allowed',
            }}
          >
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.03em', color: '#d97706' }}>
              RESERVED
            </span>
            <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.03em', marginTop: 1 }}>
              ROLL #{r.rollNumber}
            </span>
            <span style={{ fontSize: 13, marginTop: 3 }}>
              {r.quantityMeters.toFixed(2)} {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
