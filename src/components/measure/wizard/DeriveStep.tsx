import { useEffect, useState } from 'react'
import { measurementsApi } from '../../../api/measurements'
import { ErrorBanner, InfoBanner } from '../ErrorBanner'
import { describeError } from '../../../utils/measurementErrors'
import { requestOf, type StepProps } from './wizardTypes'

/** Step 5: a dry run of every derived value. Nothing is saved; missing and wrong values are listed by style. */
export default function DeriveStep({ state, update, next, back }: StepProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null)
  const result = state.derive

  useEffect(() => {
    if (result) return
    setBusy(true); setError(null)
    measurementsApi.derivePreview(requestOf(state, true)).then(r => update({ derive: r, acknowledgedValues: false }))
      .catch(e => setError(describeError(e))).finally(() => setBusy(false))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (busy) return <div className="loading">Calculating every value…</div>
  const unconfirmed = result?.styles.filter(s => s.unconfirmedLabels.length > 0) ?? []

  return (
    <>
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
      {result && (
        <>
          {unconfirmed.length > 0 && <ErrorBanner message={`Formulas are not confirmed for: ${unconfirmed.map(s => s.styleName).join(', ')}.`} fix="Go back, press the style's name under 'Formulas to confirm' and confirm its formulas." />}
          {result.studentsWithoutStyle > 0 && <InfoBanner tone="warning">{result.studentsWithoutStyle} student{result.studentsWithoutStyle === 1 ? ' has' : 's have'} no style chosen, so they will be saved with their measurements only.</InfoBanner>}
          <div className="cp-table-wrap" style={{ maxHeight: 300 }}>
            <table className="cp-table">
              <thead><tr><th>Style</th><th className="cp-num">Students</th><th className="cp-num">Values worked out</th><th className="cp-num">Missing a measurement</th><th className="cp-num">Could not calculate</th></tr></thead>
              <tbody>{result.styles.map(s => (
                <tr key={s.styleId}>
                  <td style={{ fontWeight: 600 }}>{s.styleName}</td><td className="cp-num">{s.studentCount}</td>
                  <td className="cp-num cp-calculated">{s.calculatedValues}</td>
                  <td className={`cp-num ${s.missingValues ? 'cp-missing' : ''}`}>{s.missingValues || '-'}</td>
                  <td className={`cp-num ${s.errorValues ? 'cp-error-cell' : ''}`}>{s.errorValues || '-'}</td>
                </tr>))}</tbody>
            </table>
          </div>
          {result.styles.some(s => s.missingInputs.length > 0) && (
            <details style={{ marginTop: 12 }}><summary style={{ cursor: 'pointer' }}>Students with blank values (please check these measurements)</summary>
              <div className="cp-table-wrap" style={{ maxHeight: 260 }}>
                <table className="cp-table"><thead><tr><th>Student</th><th>Class</th><th>Style</th><th>Blank</th></tr></thead>
                  <tbody>{result.styles.flatMap(s => s.missingInputs).map((m, i) => (
                    <tr key={i}><td>{m.studentName}</td><td>{m.standard}-{m.section}</td><td>{m.styleName}</td><td className="cp-missing">{m.labels.join(', ')}</td></tr>))}</tbody></table>
              </div>
            </details>)}
          <details style={{ marginTop: 12 }} open><summary style={{ cursor: 'pointer' }}>Sample of worked-out values</summary>
            <div className="cp-table-wrap" style={{ maxHeight: 300 }}>
              <table className="cp-table"><thead><tr><th>Student</th><th>Style</th><th>Values</th></tr></thead>
                <tbody>{result.sample.map((s, i) => (
                  <tr key={i}><td style={{ whiteSpace: 'nowrap' }}>{s.studentName} ({s.standard}-{s.section})</td><td>{s.styleName}</td>
                    <td>{s.cells.map(c => <span key={c.label} className={`cp-chip ${c.value == null ? 'cp-missing' : ''}`} style={{ cursor: 'default' }}>{c.label}: <b>{c.value ?? 'blank'}</b></span>)}</td></tr>))}</tbody></table>
            </div>
          </details>
          <label className="cp-checkbox" style={{ marginTop: 14 }}>
            <input type="checkbox" checked={state.acknowledgedValues} disabled={unconfirmed.length > 0} onChange={e => update({ acknowledgedValues: e.target.checked })} />
            <span>I have checked these values. Save the students and create the file.</span>
          </label>
        </>
      )}
      <div className="flex gap-2 mt-4">
        <button className="btn btn-secondary" onClick={back}>Back</button>
        <button className="btn btn-primary" disabled={!result || unconfirmed.length > 0 || !state.acknowledgedValues} onClick={next}>Continue</button>
      </div>
    </>
  )
}
