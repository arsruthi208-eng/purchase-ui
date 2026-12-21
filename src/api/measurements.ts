import { api } from './client'

const BASE = '/api/v1/measurements'

// ---- Types (match the purchase service DTOs) ---------------------------------------------------

export type Gender = 'BOYS' | 'GIRLS'
export type GarmentType = 'SHIRT' | 'PANT' | 'COAT' | 'PINAFORE_SKIRT'

export interface MeasurementField {
  code: string; label: string; description?: string; unit: string
  minValue?: number; maxValue?: number; decimalPlaces: number
  isMaster: boolean; isText: boolean; sortOrder: number; active: boolean
}

export interface FieldRequest {
  code?: string; label: string; description?: string; unit?: string
  minValue?: number | null; maxValue?: number | null; decimalPlaces?: number
  isMaster?: boolean; isText?: boolean; active?: boolean
}

export interface MeasureStudent {
  id: string; schoolId: string; schoolName: string; academicYear: string; studentName: string
  serialNo: number; qty?: number; batchId: string; listNo: number; gender: Gender; standard: string; section: string; version: number; enteredCount: number; missingCodes: string[]
}

export interface StudentValuesRow { student: MeasureStudent; values: Record<string, string> }

export interface StudentFilters {
  schoolId?: string; academicYear?: string; standard?: string; section?: string; gender?: string; search?: string; listId?: string
}

export interface AuditEntry {
  id: string; styleName?: string; fieldCode: string; fieldLabel: string; oldValue?: string; newValue?: string
  formulaVersion?: number; trigger: string; changedBy?: string; changedAt: string
}

export interface StyleColumn { fieldCode: string; label: string; position: number; isText: boolean; hasFormula: boolean }

export interface GarmentStyle {
  id: string; name: string; garmentType: GarmentType; gender: 'BOYS' | 'GIRLS' | 'BOTH'; part: 'TOP' | 'BOTTOM' | 'WHOLE'
  standardFrom?: string; standardTo?: string; active: boolean; columns: StyleColumn[]; pendingFormulaCount: number
}

export interface StyleRequest {
  name: string; garmentType: string; gender: string; part: string; standardFrom?: string; standardTo?: string; active?: boolean
}

export type FormulaKind = 'SIMPLE' | 'BANDED'

export interface Band { from?: number | null; to?: number | null; expression?: string | null; resultText?: string | null }

export interface FormulaRequest { kind: FormulaKind; expression?: string; selectorExpression?: string; roundingScale?: number | null; bands?: Band[] }

export interface Formula {
  id: string; version: number; kind: FormulaKind; expression?: string; selectorExpression?: string
  roundingScale?: number; status: 'DRAFT' | 'CONFIRMED' | 'SUPERSEDED'; bands: Band[]; plainWords: string
  createdBy?: string; confirmedBy?: string; confirmedAt?: string; createdAt: string
}

export interface Example { value?: string; status: string; message?: string; fix?: string }

export interface ReviewColumn {
  fieldCode: string; label: string; position: number; isText: boolean
  active?: Formula; draft?: Formula; example?: Example; draftExample?: Example
}

export interface Review { style: GarmentStyle; columns: ReviewColumn[]; exampleStudent?: string; exampleInputs: Record<string, string> }

export interface Problem { message: string; fix: string }
export interface FormulaTest { problems: Problem[]; result?: Example }

export interface ApplyRequest { schoolId?: string; academicYear?: string; standard?: string; section?: string; acknowledged?: boolean }
export interface ApplyChange { fieldCode: string; fieldLabel: string; oldValue?: string; newValue?: string; status: string }
export interface ApplyStudentPreview { studentId: string; studentName: string; standard: string; section: string; changes: ApplyChange[]; blankCount: number }
export interface ApplyPreview {
  styleName: string; studentCount: number; changedCount: number; blankCount: number; skippedCount: number
  skippedReasons: string[]; unconfirmedLabels: string[]; students: ApplyStudentPreview[]
}
export interface ApplyResult { studentCount: number; changedCount: number; blankCount: number; message: string }

export interface Cell {
  calculatedId?: string; fieldCode: string; label: string; origin: 'ORIGINAL' | 'CALCULATED'
  value?: string; text?: string; formulaValue?: string; status: string; message?: string; fix?: string
  formulaWords?: string; formulaVersion?: number; overridden: boolean; lastUpdated?: string
}
export interface StyleResult { styleId: string; styleName: string; part: string; cells: Cell[] }
export interface GarmentRow { student: MeasureStudent; styles: StyleResult[] }

export interface ImportRow { rowNumber: number; cells: Record<string, string | null> }
export interface StyleChoice { gender: string; standard: string; garmentType: string; styleId?: string | null }
export interface ImportRequest {
  schoolId?: string; academicYear?: string; fileName?: string; columns: string[]; rows: ImportRow[]; acknowledged?: boolean
  listNo?: number; note?: string
  garments?: GarmentType[]; styleChoices?: StyleChoice[]
}
export interface ImportIssue { code: string; message: string; fix: string; field?: string; row?: number; severity: 'ERROR' | 'WARNING' }
export interface ImportRowResult { rowNumber: number; studentName?: string; status: 'OK' | 'WARNING' | 'ERROR'; issues: ImportIssue[] }
export interface ImportPreview {
  totalRows: number; okRows: number; warningRows: number; errorRows: number; newStudents: number
  fileIssues: ImportIssue[]; rows: ImportRowResult[]
}
export interface ImportCommit { totalRows: number; savedRows: number; skippedRows: number; createdStudents: number; message: string; listId?: string }

export interface MeasurementList {
  id: string; listNo: number; schoolId: string; academicYear: string; fileName?: string; note?: string
  studentCount: number; importedBy?: string; createdAt: string
}

export interface StyleOption { styleId: string; name: string; unconfirmedCount: number; classRange?: string }
export interface PlanGarment { garmentType: GarmentType; options: StyleOption[]; defaultStyleId?: string; problem?: string; fix?: string }
export interface PlanGroup { gender: string; standard: string; studentCount: number; garments: PlanGarment[] }
export interface StylePlan { groups: PlanGroup[] }
export interface DerivedCell { label: string; value?: string; status: string }
export interface DerivedSample { studentName: string; standard: string; section: string; styleName: string; cells: DerivedCell[] }
export interface MissingInput { studentName: string; standard: string; section: string; styleName: string; labels: string[] }
export interface StyleDerivation {
  styleId: string; styleName: string; studentCount: number; calculatedValues: number; missingValues: number; errorValues: number
  unconfirmedLabels: string[]; missingInputs: MissingInput[]
}
export interface DerivePreview { styles: StyleDerivation[]; sample: DerivedSample[]; studentsWithoutStyle: number }

export interface MissingRow { studentId: string; studentName: string; standard: string; section: string; gender: string; styleName: string; missingLabels: string[] }
export interface ReportSummary {
  studentCount: number; studentsWithoutStyle: number; studentsWithMissing: number
  unconfirmedFormulaCount: number; manualOverrideCount: number; missing: MissingRow[]
}

// ---- Calls -------------------------------------------------------------------------------------

const get = <T>(url: string, params?: object) => api.get<T>(BASE + url, { params }).then(r => r.data)
const post = <T>(url: string, body?: object) => api.post<T>(BASE + url, body ?? {}).then(r => r.data)
const put = <T>(url: string, body?: object) => api.put<T>(BASE + url, body ?? {}).then(r => r.data)
const del = <T>(url: string) => api.delete<T>(BASE + url).then(r => r.data)

export const measurementsApi = {
  fields: () => get<MeasurementField[]>('/catalog/fields'),
  createField: (r: FieldRequest) => post<MeasurementField>('/catalog/fields', r),
  updateField: (code: string, r: FieldRequest) => put<MeasurementField>(`/catalog/fields/${code}`, r),
  standards: () => get<string[]>('/catalog/standards'),

  students: (f: StudentFilters) => get<MeasureStudent[]>('/students', f),
  studentsWithValues: (f: StudentFilters) => get<StudentValuesRow[]>('/students/with-values', f),
  saveMeasurements: (id: string, values: Record<string, string | null>, expectedVersion?: number) =>
    put<{ student: MeasureStudent; values: Record<string, string> }>(`/students/${id}/measurements`, { values, expectedVersion }),
  audit: (id: string) => get<AuditEntry[]>(`/students/${id}/audit`),
  assignStyle: (studentId: string, styleId: string) => post<MeasureStudent>(`/students/${studentId}/styles/${styleId}`),
  unassignStyle: (studentId: string, styleId: string) => del(`/students/${studentId}/styles/${styleId}`),

  styles: (garmentType?: string, includeInactive = false) => get<GarmentStyle[]>('/styles', { garmentType, includeInactive }),
  createStyle: (r: StyleRequest) => post<GarmentStyle>('/styles', r),
  updateStyle: (id: string, r: StyleRequest) => put<GarmentStyle>(`/styles/${id}`, r),
  setColumns: (id: string, fieldCodes: string[]) => put<GarmentStyle>(`/styles/${id}/columns`, { fieldCodes }),
  review: (id: string, studentId?: string, inputs?: Record<string, string>) => post<Review>(`/styles/${id}/review`, { studentId, inputs }),
  testFormula: (id: string, code: string, formula: FormulaRequest, inputs?: Record<string, string>) =>
    post<FormulaTest>(`/styles/${id}/columns/${code}/formula/test`, { formula, inputs }),
  saveFormula: (id: string, code: string, r: FormulaRequest) => put<ReviewColumn>(`/styles/${id}/columns/${code}/formula`, r),
  formulaHistory: (id: string, code: string) => get<Formula[]>(`/styles/${id}/columns/${code}/formula/history`),
  impact: (id: string) => post<ApplyPreview>(`/styles/${id}/impact`),
  confirm: (id: string, acknowledged: boolean) => post<ApplyResult>(`/styles/${id}/confirm`, { acknowledged }),
  previewApply: (id: string, r: ApplyRequest) => post<ApplyPreview>(`/styles/${id}/apply/preview`, r),
  apply: (id: string, r: ApplyRequest) => post<ApplyResult>(`/styles/${id}/apply`, r),

  garment: (type: GarmentType, f: StudentFilters) => get<GarmentRow[]>(`/garments/${type}`, f),
  setOverride: (calculatedId: string, value: string) => put<Cell>(`/garments/values/${calculatedId}/override`, { value }),
  resetOverride: (calculatedId: string) => del<Cell>(`/garments/values/${calculatedId}/override`),

  previewImport: (r: ImportRequest) => post<ImportPreview>('/import/preview', r),
  commitImport: (r: ImportRequest) => post<ImportCommit>('/import/commit', r),
  stylePlan: (r: ImportRequest) => post<StylePlan>('/import/style-plan', r),
  derivePreview: (r: ImportRequest) => post<DerivePreview>('/import/derive-preview', r),
  lists: (schoolId: string, academicYear: string) => get<MeasurementList[]>('/lists', { schoolId, academicYear }),
  deleteList: (id: string) => del(`/lists/${id}`),
  report: (f: StudentFilters) => get<ReportSummary>('/reports/summary', f),
}

export const GARMENT_LABELS: Record<GarmentType, string> = {
  SHIRT: 'Shirt', PANT: 'Pant', COAT: 'Coat', PINAFORE_SKIRT: 'Pinafore & Skirt',
}
export const GENDER_LABELS: Record<string, string> = { BOYS: 'Boys', GIRLS: 'Girls', BOTH: 'Boys & Girls' }
