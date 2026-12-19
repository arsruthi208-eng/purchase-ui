import { useEffect, useState } from 'react'
import { measurementsApi, type ApplyPreview, type Review, type GarmentStyle } from '../../api/measurements'
import { Modal } from '../ui'
import { ErrorBanner, InfoBanner } from './ErrorBanner'
import { describeError } from '../../utils/measurementErrors'

/** Shows every formula of a style in words and as written, with an example, before it is confirmed. */
export default function ReviewConfirmDialog({ style, onClose, onConfirmed }: {
  style: GarmentStyle; onClose: () => void; onConfirmed: (message: string) => void
}) {
  const [review, setReview] = useState<Review | null>(null)
  const [impact, setImpact] = useState<ApplyPreview | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null)

  useEffect(() => {
    measurementsApi.review(style.id).then(setReview).catch(e => setError(describeError(e)))
    measurementsApi.impact(style.id).then(setImpact).catch(() => setImpact(null))
  }, [style.id])

  const withFormula = review?.columns.filter(c => c.active || c.draft) ?? []
  const toConfirm = withFormula.filter(c => c.draft || (c.active && c.active.status !== 'CONFIRMED'))
  const roundingUnset = withFormula.some(c => (c.draft ?? c.active)?.roundingScale == null)

  const confirm = async () => {
    setBusy(true); setError(null)
    try { const r = await measurementsApi.confirm(style.id, acknowledged); onConfirmed(r.message) }
    catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }

  return (
    <Modal title={`Review and confirm: ${style.name}`} width={900} onClose={onClose}>
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
      {!review ? <div className="loading">Loading…</div> : (
        <>
          <div className="text-muted" style={{ fontSize: 14, marginBottom: 10 }}>
            Read each formula. {review.exampleStudent ? `The example uses ${review.exampleStudent}.` : 'The example uses sample numbers.'}
            {' '}Confirmed formulas are used to calculate student values.
          </div>
          <div className="cp-table-wrap" style={{ maxHeight: 340 }}>
            <table className="cp-table">
              <thead><tr><th>Measurement</th><th>Formula in words</th><th>As written</th><th>Example</th><th>State</th></tr></thead>
              <tbody>{withFormula.map(c => {
                const f = c.draft ?? c.active!
                const ex = c.draft ? c.draftExample : c.example
                return (
                  <tr key={c.fieldCode}>
                    <td style={{ fontWeight: 600 }}>{c.label}</td>
                    <td>{f.plainWords}</td>
                    <td><span className="cp-code">{f.kind === 'BANDED' ? `by ${f.selectorExpression}` : f.expression}</span></td>
                    <td className={ex?.status === 'OK' ? 'cp-calculated' : 'cp-missing'}>{ex?.value ?? ex?.message ?? '—'}</td>
                    <td><span className={`badge ${f.status === 'CONFIRMED' ? 'badge-success' : 'badge-warning'}`}>{f.status === 'CONFIRMED' ? `Active v${f.version}` : `Draft v${f.version}`}</span></td>
                  </tr>)
              })}</tbody>
            </table>
          </div>
          {roundingUnset && <div style={{ marginTop: 12 }}><InfoBanner tone="warning">Some formulas keep exact values (no rounding set). Decimals may appear in the results. You can set rounding on each formula.</InfoBanner></div>}
          {impact && (
            <div style={{ marginTop: 12 }}>
              <InfoBanner>{impact.studentCount === 0
                ? 'No student uses this style yet, so confirming changes no student values.'
                : `Confirming will recalculate ${impact.studentCount} student${impact.studentCount === 1 ? '' : 's'}: ${impact.changedCount} will get new values and ${impact.blankCount} will stay blank (missing measurements). Edited-by-hand values are kept.`}</InfoBanner>
            </div>)}
          {toConfirm.length === 0 && <InfoBanner tone="success">Every formula in this style is already confirmed.</InfoBanner>}
          <label className="cp-checkbox" style={{ marginTop: 12 }}>
            <input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} />
            <span>I have read these formulas and they are correct. Use them for {style.name}.</span>
          </label>
        </>
      )}
      <div className="flex gap-2 mt-4" style={{ justifyContent: 'flex-end' }}>
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!acknowledged || busy || toConfirm.length === 0} onClick={confirm}>{busy ? 'Confirming…' : 'Confirm formulas'}</button>
      </div>
    </Modal>
  )
}
