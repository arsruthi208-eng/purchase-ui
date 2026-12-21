import { useEffect, useState } from 'react'
import { measurementsApi, GENDER_LABELS, type GarmentStyle } from '../../../api/measurements'
import { ErrorBanner, InfoBanner } from '../ErrorBanner'
import ReviewConfirmDialog from '../ReviewConfirmDialog'
import { describeError } from '../../../utils/measurementErrors'
import { choiceKey, GARMENT_CHOICES, requestOf, type StepProps } from './wizardTypes'

/** Step 4: which style sheets are needed. Styles are suggested from gender and class; the user can change or skip any. */
export default function StylesStep({ state, update, next, back }: StepProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null)
  const [styles, setStyles] = useState<GarmentStyle[]>([])
  const [confirming, setConfirming] = useState<GarmentStyle | null>(null)
  const plan = state.stylePlan

  useEffect(() => { measurementsApi.styles(undefined, false).then(setStyles).catch(() => setStyles([])) }, [])

  const toggle = (type: typeof GARMENT_CHOICES[number]['type']) =>
    update({ garments: state.garments.includes(type) ? state.garments.filter(g => g !== type) : [...state.garments, type], stylePlan: null, derive: null })

  const findStyles = async () => {
    setBusy(true); setError(null)
    try {
      const result = await measurementsApi.stylePlan(requestOf(state, false))
      const choices: Record<string, string> = {}
      result.groups.forEach(g => g.garments.forEach(ga => { choices[choiceKey(g.gender, g.standard, ga.garmentType)] = ga.defaultStyleId ?? '' }))
      update({ stylePlan: result, choices, derive: null, acknowledgedValues: false })
    } catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }

  const usedIds = new Set(Object.values(state.choices).filter(Boolean))
  const unconfirmed = styles.filter(s => usedIds.has(s.id) && s.pendingFormulaCount > 0)
  const refreshStyles = () => measurementsApi.styles(undefined, false).then(setStyles)
  const garmentLabel = (t: string) => GARMENT_CHOICES.find(g => g.type === t)?.label ?? t

  return (
    <>
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
      {confirming && <ReviewConfirmDialog style={confirming} onClose={() => setConfirming(null)}
        onConfirmed={() => { setConfirming(null); refreshStyles() }} />}
      <div style={{ fontWeight: 600, marginBottom: 8 }}>Which style sheets are needed?</div>
      <div className="flex gap-2" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
        {GARMENT_CHOICES.map(g => (
          <label key={g.type} className="cp-checkbox" style={{ padding: '8px 14px' }}>
            <input type="checkbox" checked={state.garments.includes(g.type)} onChange={() => toggle(g.type)} /><span>{g.label}</span></label>))}
      </div>
      <button className="btn btn-secondary" disabled={busy || state.garments.length === 0} onClick={findStyles}>{busy ? 'Finding styles…' : plan ? 'Refresh styles' : 'Find styles for these students'}</button>

      {plan && (
        <>
          <div className="text-muted" style={{ margin: '12px 0 8px', fontSize: 13 }}>
            Styles are suggested for the gender and class of each group, but any configured style for that gender can be chosen. Choose "Skip" if that garment is not needed for that group.
          </div>
          <div className="cp-table-wrap" style={{ maxHeight: 420 }}>
            <table className="cp-table">
              <thead><tr><th>Gender</th><th>Class</th><th className="cp-num">Students</th>{state.garments.map(g => <th key={g}>{garmentLabel(g)}</th>)}</tr></thead>
              <tbody>{plan.groups.map(group => (
                <tr key={group.gender + group.standard}>
                  <td>{GENDER_LABELS[group.gender] ?? group.gender}</td><td style={{ fontWeight: 600 }}>{group.standard}</td><td className="cp-num">{group.studentCount}</td>
                  {group.garments.map(ga => {
                    const key = choiceKey(group.gender, group.standard, ga.garmentType)
                    return (
                      <td key={ga.garmentType}>
                        {ga.options.length === 0 ? <span className="cp-field-error" title={ga.fix}>{ga.problem}</span> : (
                          <select value={state.choices[key] ?? ''} style={{ minWidth: 190 }} onChange={e => update({ choices: { ...state.choices, [key]: e.target.value }, derive: null })}>
                            <option value="">Skip</option>
                            {ga.options.map(o => <option key={o.styleId} value={o.styleId}>{o.name}{o.classRange ? ` (${o.classRange})` : ''}{o.unconfirmedCount ? ' (formulas to confirm)' : ''}</option>)}
                          </select>)}
                      </td>)
                  })}
                </tr>))}</tbody>
            </table>
          </div>
          {unconfirmed.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <InfoBanner tone="warning">
                Formulas of these styles are not confirmed yet. Read and confirm them before the values are saved:
                {unconfirmed.map(s => <button key={s.id} className="btn btn-sm btn-secondary" style={{ margin: '4px 6px 0 0' }} onClick={() => setConfirming(s)}>{s.name}</button>)}
              </InfoBanner>
            </div>)}
        </>
      )}
      <div className="flex gap-2 mt-4">
        <button className="btn btn-secondary" onClick={back}>Back</button>
        <button className="btn btn-primary" disabled={!plan || usedIds.size === 0 || unconfirmed.length > 0} onClick={next}>Check values</button>
      </div>
      {plan && usedIds.size === 0 && <div className="cp-field-error" style={{ marginTop: 8 }}>Choose at least one style to continue.</div>}
    </>
  )
}
