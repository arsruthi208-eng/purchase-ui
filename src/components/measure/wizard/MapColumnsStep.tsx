import { useEffect, useState } from 'react'
import { measurementsApi, type MeasurementField } from '../../../api/measurements'
import { ErrorBanner, InfoBanner } from '../ErrorBanner'
import { describeError } from '../../../utils/measurementErrors'
import { buildImport, TARGET, TARGET_LABELS, type SheetPlan } from '../../../utils/measurementWorkbook'
import { requestOf, type StepProps } from './wizardTypes'

const SAMPLE_COUNT = 3

/** Step 2: what each Excel column means. Guesses are filled in; the user only fixes what is wrong. */
export default function MapColumnsStep({ state, update, next, back }: StepProps) {
  const [fields, setFields] = useState<MeasurementField[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  useEffect(() => { measurementsApi.fields().then(setFields).catch(() => setFields([])) }, [])

  const plans = state.plans.filter(p => p.include)
  const setTarget = (plan: SheetPlan, col: number, target: string) =>
    update({ plans: state.plans.map(p => p.name === plan.name ? { ...p, targets: p.targets.map((t, i) => (i === col ? target : t)) } : p) })

  const check = async () => {
    setError(null); setProblems([])
    const built = buildImport(state.sheets, state.plans)
    if (built.problems.length > 0) { setProblems(built.problems); return }
    setBusy(true)
    try {
      const withBuilt = { ...state, built }
      const preview = await measurementsApi.previewImport(requestOf(withBuilt, false))
      update({ built, preview, acknowledgedErrors: false, stylePlan: null, derive: null })
      next()
    } catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }

  return (
    <>
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
      {problems.length > 0 && <ErrorBanner message="Some sheets need a choice before we can continue." fix="Fix the points below, then press Check data." items={problems.map(message => ({ message }))} />}
      <InfoBanner>We matched the columns for you. Change any that are wrong. Columns set to "Ignore" are not imported.</InfoBanner>
      {plans.map(plan => {
        const sheet = state.sheets.find(s => s.name === plan.name)!
        return (
          <details key={plan.name} open={plans.length <= 2} style={{ marginBottom: 12 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600, padding: '6px 0' }}>{plan.name} <span className="text-muted" style={{ fontWeight: 400 }}>({plan.studentRows} students)</span></summary>
            <div className="cp-table-wrap" style={{ maxHeight: 300 }}>
              <table className="cp-table">
                <thead><tr><th>Column in your file</th><th>First values</th><th>Meaning</th></tr></thead>
                <tbody>{plan.headers.map((header, col) => header === '' ? null : (
                  <tr key={col}>
                    <td style={{ fontWeight: 600 }}>{header}</td>
                    <td className="text-muted" style={{ fontSize: 13 }}>{sheet.rows.slice(0, SAMPLE_COUNT).map(r => r[col]).filter(v => v != null).join(', ')}</td>
                    <td>
                      <select value={plan.targets[col]} style={{ maxWidth: 240 }} onChange={e => setTarget(plan, col, e.target.value)}>
                        <optgroup label="Student details">
                          {[TARGET.NAME, TARGET.ADMISSION, TARGET.GENDER, TARGET.CLASS, TARGET.SECTION].map(t => <option key={t} value={t}>{TARGET_LABELS[t]}</option>)}
                        </optgroup>
                        <optgroup label="Measurements">
                          {fields.filter(f => f.isMaster && f.active).map(f => <option key={f.code} value={f.code}>{f.label} ({f.code})</option>)}
                        </optgroup>
                        <option value={TARGET.IGNORE}>{TARGET_LABELS[TARGET.IGNORE]}</option>
                      </select>
                    </td>
                  </tr>))}</tbody>
              </table>
            </div>
          </details>)
      })}
      <div className="flex gap-2 mt-4">
        <button className="btn btn-secondary" onClick={back}>Back</button>
        <button className="btn btn-primary" onClick={check} disabled={busy}>{busy ? 'Checking…' : 'Check data'}</button>
      </div>
    </>
  )
}
