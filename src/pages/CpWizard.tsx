import { useState } from 'react'
import CheckDataStep from '../components/measure/wizard/CheckDataStep'
import DeriveStep from '../components/measure/wizard/DeriveStep'
import FinishStep from '../components/measure/wizard/FinishStep'
import MapColumnsStep from '../components/measure/wizard/MapColumnsStep'
import StylesStep from '../components/measure/wizard/StylesStep'
import UploadStep from '../components/measure/wizard/UploadStep'
import { initialWizardState, WIZARD_STEPS, type StepProps, type WizardState } from '../components/measure/wizard/wizardTypes'

const STEP_SCREENS = [UploadStep, MapColumnsStep, CheckDataStep, StylesStep, DeriveStep, FinishStep] as const

/** Excel in, checked and derived measurements out: upload, match columns, check, choose style sheets, check values, download. */
export default function CpWizard() {
  const [state, setState] = useState<WizardState>(initialWizardState)
  const [step, setStep] = useState(0)
  const update = (patch: Partial<WizardState>) => setState(s => ({ ...s, ...patch }))
  const props: StepProps = { state, update, next: () => setStep(s => Math.min(s + 1, STEP_SCREENS.length - 1)), back: () => setStep(s => Math.max(s - 1, 0)) }
  const Screen = STEP_SCREENS[step]
  const restart = () => { setState(initialWizardState); setStep(0) }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="page-title">Import and Derive</div>
          <div className="page-subtitle">Upload the school's measurement Excel, choose the style sheets needed, check every value, then download the new file.</div>
        </div>
        {step > 0 && <button className="btn btn-secondary" onClick={restart}>Start again</button>}
      </div>
      <div className="card" style={{ padding: 20 }}>
        <div className="cp-steps">{WIZARD_STEPS.map((label, i) => <span key={label} className={`cp-step ${i === step ? 'active' : i < step ? 'done' : ''}`}>{i + 1}. {label}</span>)}</div>
        <Screen {...props} />
      </div>
    </div>
  )
}
