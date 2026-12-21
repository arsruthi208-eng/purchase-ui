import * as XLSX from 'xlsx-js-style'
import type { ImportRow, MeasurementField } from '../api/measurements'

/** What an Excel column means to the system. Anything else is a measurement code such as CH. */
export const TARGET = {
  NAME: 'NAME', GENDER: 'GENDER', CLASS: 'CLASS', SECTION: 'SECTION', QTY: 'QTY', IGNORE: 'IGNORE',
} as const

export const TARGET_LABELS: Record<string, string> = {
  NAME: 'Student name', GENDER: 'Gender', CLASS: 'Class', SECTION: 'Section', QTY: 'Qty (quantity)', IGNORE: 'Ignore this column',
}

/** The headers the server reads. The browser renames each sheet's own headers to these. */
const SERVER_HEADER: Record<string, string> = {
  NAME: 'Student Name', GENDER: 'Gender', CLASS: 'Class', SECTION: 'Section', QTY: 'Qty',
}

const ALIASES: Record<string, string[]> = {
  NAME: ['NAME', 'STUDENTNAME'],
  GENDER: ['GENDER', 'SEX'],
  CLASS: ['CLASS', 'STANDARD', 'STD', 'NYEAR', 'NEXTYEAR', 'NEXTCLASS', 'CYEAR'],
  SECTION: ['SECTION', 'SEC'],
  QTY: ['QTY', 'QUANTITY'],
}
const ORDER_COLUMN_PREFIX = 'ORDER'
const NOT_STUDENT_ROW_WORDS = ['TOTAL', 'GRANDTOTAL', 'SUBTOTAL']

export const normalizeHeader = (header: string) => header.toUpperCase().replace(/[^A-Z0-9]/g, '')

export type CellValue = string | number | boolean | null | undefined

export interface SheetData { name: string; headers: string[]; rows: CellValue[][] }

export interface SheetPlan {
  name: string
  headers: string[]
  /** What each header means, by position. */
  targets: string[]
  /** 'Boys' or 'Girls', or '' when it must be chosen. Ignored when a Gender column is mapped. */
  gender: string
  studentRows: number
  include: boolean
  /** Why the sheet is not used by default, in plain words. */
  note?: string
}

export async function readWorkbook(file: File): Promise<SheetData[]> {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  return workbook.SheetNames.map(name => {
    const grid = XLSX.utils.sheet_to_json<CellValue[]>(workbook.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false })
    const [head = [], ...rows] = grid
    return { name: name.trim(), headers: head.map(h => (h == null ? '' : String(h).trim())), rows }
  })
}

const text = (v: CellValue) => (v == null ? '' : String(v).trim())

function genderFromText(...sources: string[]): string {
  const joined = sources.join(' ').toUpperCase()
  if (/\bGIRLS?\b/.test(joined)) return 'Girls'
  if (/\bBOYS?\b/.test(joined)) return 'Boys'
  return ''
}

/** Guesses what a header means. The user can change every guess on the "Match columns" screen. */
function guessTarget(header: string, fields: MeasurementField[]): string {
  const key = normalizeHeader(header)
  if (!key || key.startsWith(ORDER_COLUMN_PREFIX) ) return TARGET.IGNORE
  if (/(BOYS|GIRLS)$/.test(key) || /CBSE/.test(key)) return TARGET.NAME
  const alias = Object.entries(ALIASES).find(([, names]) => names.includes(key))
  if (alias) return alias[0]
  const field = fields.find(f => f.isMaster && f.active && (normalizeHeader(f.code) === key || normalizeHeader(f.label) === key))
  return field ? field.code : TARGET.IGNORE
}

/** True when the header is a calculated column (for example CH+1 or PATTERN): the sheet is a results sheet, not original measurements. */
const isCalculatedHeader = (header: string, fields: MeasurementField[]) =>
  fields.some(f => !f.isMaster && normalizeHeader(f.label) === normalizeHeader(header))

export function planSheet(sheet: SheetData, fields: MeasurementField[]): SheetPlan {
  const targets = sheet.headers.map(h => guessTarget(h, fields))
  // Two class columns (C.YEAR and N.YEAR): uniforms are made for the next class, so that one is used and the other is ignored.
  const classCols = targets.map((t, i) => (t === TARGET.CLASS ? i : -1)).filter(i => i >= 0)
  if (classCols.length > 1) {
    const preferred = classCols.find(i => /^(NYEAR|NEXT)/.test(normalizeHeader(sheet.headers[i]))) ?? classCols[0]
    classCols.forEach(i => { if (i !== preferred) targets[i] = TARGET.IGNORE })
  }
  const nameCol = targets.indexOf(TARGET.NAME)
  const studentRows = sheet.rows.filter(row => isStudentRow(row, nameCol)).length
  const measurementCount = targets.filter(t => !(t in TARGET_LABELS)).length
  const hasCalculated = sheet.headers.some(h => isCalculatedHeader(h, fields))
  const missing = [TARGET.NAME].filter(t => !targets.includes(t))
  const usable = studentRows > 0 && measurementCount > 0 && !hasCalculated
  let note: string | undefined
  if (studentRows === 0) note = 'No student rows.'
  else if (hasCalculated) note = 'This looks like a results sheet (it has calculated columns), so it is not used.'
  else if (measurementCount === 0) note = 'No measurement columns were recognised.'
  else if (missing.length > 0) note = `No ${missing.map(m => TARGET_LABELS[m].toLowerCase()).join(' or ')} column was recognised. Choose it on the next screen.`
  const gender = genderFromText(sheet.name, ...sheet.headers.filter((_, i) => targets[i] === TARGET.NAME))
  return { name: sheet.name, headers: sheet.headers, targets, gender, studentRows, include: usable, note }
}

function isStudentRow(row: CellValue[], nameCol: number): boolean {
  if (nameCol < 0) return row.some(v => text(v) !== '')
  const name = text(row[nameCol])
  return name !== '' && !NOT_STUDENT_ROW_WORDS.includes(normalizeHeader(name))
}

export interface RowOrigin { sheet: string; excelRow: number }

export interface BuiltImport {
  columns: string[]
  rows: ImportRow[]
  /** Where each numbered row came from, to explain problems in the user's own terms. */
  origins: Map<number, RowOrigin>
  /** Problems found before anything is sent (sheet has no gender, two columns mean the same thing ...). */
  problems: string[]
}

/** Combines the chosen sheets into one list of students in the shape the server checks. */
export function buildImport(sheets: SheetData[], plans: SheetPlan[]): BuiltImport {
  const columns: string[] = []
  const rows: ImportRow[] = []
  const origins = new Map<number, RowOrigin>()
  const problems: string[] = []
  const addColumn = (c: string) => { if (!columns.includes(c)) columns.push(c) }
  Object.values(SERVER_HEADER).forEach(addColumn)

  plans.filter(p => p.include).forEach(plan => {
    const sheet = sheets.find(s => s.name === plan.name)!
    const nameCol = plan.targets.indexOf(TARGET.NAME)
    const hasGenderColumn = plan.targets.includes(TARGET.GENDER)
    if (nameCol < 0) problems.push(`Sheet "${plan.name}": choose which column holds the student name.`)
    if (!hasGenderColumn && plan.gender === '') problems.push(`Sheet "${plan.name}": choose Boys or Girls.`)
    ;(['NAME', 'CLASS', 'SECTION', 'GENDER', 'QTY'] as const).forEach(t => {
      if (plan.targets.filter(x => x === t).length > 1) problems.push(`Sheet "${plan.name}": more than one column is set as ${TARGET_LABELS[t].toLowerCase()}.`)
    })
    plan.targets.forEach(t => { if (!(t in TARGET_LABELS)) addColumn(t) })

    sheet.rows.forEach((row, index) => {
      if (!isStudentRow(row, nameCol)) return
      const cells: Record<string, string | null> = {}
      plan.targets.forEach((target, col) => {
        if (target === TARGET.IGNORE) return
        const value = text(row[col])
        const key = SERVER_HEADER[target] ?? target
        if (value !== '' || !(key in cells)) cells[key] = value === '' ? null : value
      })
      if (!hasGenderColumn) cells[SERVER_HEADER.GENDER] = plan.gender || null
      const rowNumber = rows.length + 1
      rows.push({ rowNumber, cells })
      origins.set(rowNumber, { sheet: plan.name, excelRow: index + 2 })
    })
  })
  return { columns, rows, origins, problems }
}
