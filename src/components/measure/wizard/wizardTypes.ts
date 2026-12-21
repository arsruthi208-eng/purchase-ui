import type { GarmentType, ImportPreview, ImportRequest, StylePlan, DerivePreview, ImportCommit, StyleChoice } from '../../../api/measurements'
import type { BuiltImport, SheetData, SheetPlan } from '../../../utils/measurementWorkbook'

export const WIZARD_STEPS = ['Upload', 'Match columns', 'Check data', 'Style sheets', 'Check values', 'Download'] as const

export const GARMENT_CHOICES: { type: GarmentType; label: string }[] = [
  { type: 'SHIRT', label: 'Shirt' }, { type: 'PANT', label: 'Pant / Trouser' },
  { type: 'COAT', label: 'Coat' }, { type: 'PINAFORE_SKIRT', label: 'Pinafore & Skirt' },
]

/** Everything the six screens share. */
export interface WizardState {
  schoolId: string
  academicYear: string
  /** LIST 1, LIST 2 ... the number this upload is saved under. */
  listNo: string
  note: string
  fileName: string
  sheets: SheetData[]
  plans: SheetPlan[]
  built: BuiltImport | null
  preview: ImportPreview | null
  acknowledgedErrors: boolean
  garments: GarmentType[]
  stylePlan: StylePlan | null
  /** Chosen style per gender, class and garment; an empty string means "skip this garment here". */
  choices: Record<string, string>
  derive: DerivePreview | null
  acknowledgedValues: boolean
  result: ImportCommit | null
}

export const initialWizardState: WizardState = {
  schoolId: '', academicYear: '', listNo: '', note: '', fileName: '', sheets: [], plans: [], built: null, preview: null, acknowledgedErrors: false,
  garments: ['SHIRT', 'PANT', 'COAT'], stylePlan: null, choices: {}, derive: null, acknowledgedValues: false, result: null,
}

export const choiceKey = (gender: string, standard: string, garment: string) => `${gender}|${standard}|${garment}`

export function styleChoicesOf(state: WizardState): StyleChoice[] {
  return (state.stylePlan?.groups ?? []).flatMap(group => group.garments.map(garment => ({
    gender: group.gender, standard: group.standard, garmentType: garment.garmentType,
    styleId: state.choices[choiceKey(group.gender, group.standard, garment.garmentType)] || null,
  })))
}

/** The request sent to the server for every wizard call. */
export function requestOf(state: WizardState, withChoices: boolean): ImportRequest {
  return {
    schoolId: state.schoolId, academicYear: state.academicYear.trim(), fileName: state.fileName,
    listNo: Number(state.listNo) || undefined, note: state.note.trim() || undefined,
    columns: state.built?.columns ?? [], rows: state.built?.rows ?? [], garments: state.garments,
    ...(withChoices ? { styleChoices: styleChoicesOf(state) } : {}),
  }
}

export interface StepProps {
  state: WizardState
  update: (patch: Partial<WizardState>) => void
  next: () => void
  back: () => void
}
