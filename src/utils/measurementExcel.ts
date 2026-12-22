import * as XLSX from 'xlsx-js-style'
import {
  type Cell, type GarmentRow, type GarmentType, type ImportIssue, type ImportRequest, type ImportRowResult,
  type MeasurementField, type MeasureStudent, type StudentValuesRow,
} from '../api/measurements'
import { buildStyleSummary, type StyleSummary } from './styleSummary'

/** Student details shown in every export. School, year and list are the same for the whole file, so they are left out. */
const EXPORT_STUDENT_HEADERS = ['S.No', 'Name', 'Class', 'Section']
/** Qty is always the last column of a table. */
const QTY_HEADER = 'Qty'
const IMPORT_STUDENT_HEADERS = ['Student Name', 'Gender', 'Class', 'Section', 'Qty']
const GARMENT_ORDER: GarmentType[] = ['SHIRT', 'PANT', 'COAT', 'PINAFORE_SKIRT']

const HEADER_STYLE = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '1E3A5F' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } }
const CALCULATED_HEADER_STYLE = { ...HEADER_STYLE, fill: { fgColor: { rgb: '2563EB' } } }
const CALCULATED_CELL_STYLE = { fill: { fgColor: { rgb: 'EEF4FF' } }, font: { bold: true, color: { rgb: '1E3A8A' } } }
const EDITED_CELL_STYLE = { fill: { fgColor: { rgb: 'F5F3FF' } }, font: { bold: true, color: { rgb: '5B21B6' } } }
const MISSING_CELL_STYLE = { fill: { fgColor: { rgb: 'FFFBEB' } } }

type Styled = { v: string | number; t: 's' | 'n'; s?: object }

const asNumberOrText = (v: string): Styled => {
  const n = Number(v)
  return v.trim() !== '' && !Number.isNaN(n) ? { v: n, t: 'n' } : { v, t: 's' }
}

/** A cell for the export. Calculated, edited and missing values are coloured so they are not mistaken for originals. */
function exportCell(cell: Cell): Styled {
  const text = cell.text ?? cell.value
  if (cell.status !== 'OK' && cell.status !== 'ORIGINAL') return { v: '', t: 's', s: MISSING_CELL_STYLE }
  if (text == null || text === '') return { v: '', t: 's', s: MISSING_CELL_STYLE }
  const base = asNumberOrText(text)
  if (cell.overridden) return { ...base, s: EDITED_CELL_STYLE }
  return cell.origin === 'CALCULATED' ? { ...base, s: CALCULATED_CELL_STYLE } : base
}

const studentDetailCells = (student: MeasureStudent): Styled[] =>
  [String(student.serialNo), student.studentName, student.standard, student.section].map(v => ({ v, t: 's' as const }))

/** Qty is a whole number, or an empty cell when the school gave none; the column is always present and last. */
const qtyCell = (student: MeasureStudent): Styled =>
  student.qty != null ? { v: student.qty, t: 'n' as const } : { v: '', t: 's' as const }

const studentCells = (row: GarmentRow): Styled[] => studentDetailCells(row.student)

const headerCell = (v: string, calculated = false): Styled => ({ v, t: 's', s: calculated ? CALCULATED_HEADER_STYLE : HEADER_STYLE })

function saveWorkbook(workbook: XLSX.WorkBook, fileName: string) {
  XLSX.writeFile(workbook, fileName)
}

const THIN = { style: 'thin', color: { rgb: '000000' } }
const BORDER = { top: THIN, bottom: THIN, left: THIN, right: THIN }
/** Excel's default font is 11; tables are written 2 larger. */
const TABLE_FONT_SIZE = 13

/** Every table cell gets a border, bold text and the larger font, keeping its own fill, colour and alignment. */
function decorate(sheet: XLSX.WorkSheet) {
  Object.keys(sheet).filter(k => !k.startsWith('!')).forEach(addr => {
    const cell = sheet[addr] as XLSX.CellObject & { s?: { font?: object } & Record<string, unknown> }
    const style = cell.s ?? {}
    cell.s = { ...style, font: { name: 'Calibri', ...(style.font ?? {}), bold: true, sz: TABLE_FONT_SIZE }, border: BORDER }
  })
}

function sheetFrom(aoa: Styled[][], widths: number[]): XLSX.WorkSheet {
  const sheet = XLSX.utils.aoa_to_sheet(aoa as unknown as unknown[][])
  decorate(sheet)
  // Wider columns, because the text is larger.
  sheet['!cols'] = widths.map(wch => ({ wch: Math.ceil(wch * 1.2) }))
  return sheet
}

/** `sheets` counts style sheets only; each style sheet is followed by one summary sheet (`summarySheets`). */
export interface ExportSummary {
  sheets: number; studentRows: number; summarySheets: number
  /** Students left out of a summary because a key measurement has no value. */
  skippedInSummaries: number
  /** Style sheets that got no summary, with the reason. */
  notSummarised: string[]
}

const MAX_SHEET_NAME = 31
const SUMMARY_SUFFIX = ' Summary'

/** Plain-words warning about summaries that are incomplete, or an empty string. */
export function summaryNote(s: ExportSummary): string {
  const parts: string[] = []
  if (s.skippedInSummaries > 0) parts.push(`${s.skippedInSummaries} student${s.skippedInSummaries === 1 ? ' is' : 's are'} listed as "Not included" in summaries because a key measurement has no value.`)
  if (s.notSummarised.length > 0) parts.push(`No summary for: ${s.notSummarised.join('; ')}.`)
  return parts.length ? ` ${parts.join(' ')}` : ''
}

const TOTAL_STYLE = { font: { bold: true }, fill: { fgColor: { rgb: 'E5E7EB' } } }

/** Summary table: the two key measurements, the student count, a total, and any students that could not be counted. */
function summaryCells(summary: StyleSummary): Styled[][] {
  const num = (v: number, s?: object): Styled => ({ v, t: 'n', s })
  const txt = (v: string, s?: object): Styled => ({ v, t: 's', s })
  const aoa: Styled[][] = [[headerCell(summary.firstLabel), headerCell(summary.secondLabel), headerCell('Qty')]]  // pieces: sum of each student's Qty
  summary.rows.forEach(r => aoa.push([num(r.first), num(r.second), num(r.count)]))
  aoa.push([txt('Total', TOTAL_STYLE), txt('', TOTAL_STYLE), num(summary.total, TOTAL_STYLE)])
  if (summary.skipped.length > 0) {
    aoa.push([], [txt('Not included (no value for a key measurement)', { font: { bold: true } })])
    aoa.push([headerCell('S.No'), headerCell('Name'), headerCell(''), headerCell('Reason')])
    summary.skipped.forEach(s => aoa.push([txt(String(s.serialNo)), txt(s.studentName), txt(''), txt(s.reason)]))
  }
  return aoa
}

/** An Excel sheet name: no forbidden characters, at most 31 characters and different from every earlier name. */
function uniqueSheetName(wanted: string, taken: Set<string>): string {
  const clean = wanted.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim() || 'Sheet'
  let name = clean.slice(0, MAX_SHEET_NAME).trim()
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) {
    const suffix = ` ${n}`
    name = `${clean.slice(0, MAX_SHEET_NAME - suffix.length).trim()}${suffix}`
  }
  taken.add(name.toLowerCase())
  return name
}

/**
 * One sheet for each worked sheet of the uploaded file and style, named like the school's own sheet
 * (for example "I TO V BOYS Boys Shirt"), plus the original measurements.
 * `sourceOf` tells which sheet of the uploaded file a student came from.
 * Returns how many students were written so the screen can show it next to the count the user selected.
 */
export function exportGarmentWorkbook(
  byGarment: Partial<Record<GarmentType, GarmentRow[]>>, fileName: string, originals?: { rows: StudentValuesRow[]; fields: MeasurementField[] },
  sourceOf?: (student: MeasureStudent) => string | undefined
): ExportSummary {
  const workbook = XLSX.utils.book_new()
  let sheets = 0
  let summarySheets = 0
  let skippedInSummaries = 0
  const notSummarised: string[] = []
  const seen = new Set<string>()
  const taken = new Set<string>(['original measurements'])

  interface Group { source: string; sourceIndex: number; garmentIndex: number; styleId: string; members: GarmentRow[] }
  const groups: Group[] = []
  const sourceOrder: string[] = []
  GARMENT_ORDER.forEach((type, garmentIndex) => {
    ;(byGarment[type] ?? []).forEach(row => row.styles.forEach(style => {
      const source = sourceOf?.(row.student) ?? ''
      if (!sourceOrder.includes(source)) sourceOrder.push(source)
      let group = groups.find(g => g.source === source && g.garmentIndex === garmentIndex && g.styleId === style.styleId)
      if (!group) { group = { source, sourceIndex: 0, garmentIndex, styleId: style.styleId, members: [] }; groups.push(group) }
      group.members.push(row)
    }))
  })
  groups.forEach(g => { g.sourceIndex = sourceOrder.indexOf(g.source) })
  groups.sort((a, b) => a.sourceIndex - b.sourceIndex || a.garmentIndex - b.garmentIndex)

  groups.forEach(group => {
    const result = (m: GarmentRow) => m.styles.find(st => st.styleId === group.styleId)!
    const first = result(group.members[0])
    const aoa: Styled[][] = [
      [...EXPORT_STUDENT_HEADERS.map(h => headerCell(h)), ...first.cells.map(c => headerCell(c.label, c.origin === 'CALCULATED')), headerCell(QTY_HEADER)],
      ...group.members.map(member => [...studentCells(member), ...result(member).cells.map(exportCell), qtyCell(member.student)]),
    ]
    group.members.forEach(m => seen.add(m.student.id))
    const name = uniqueSheetName(group.source ? `${group.source} ${first.styleName}` : first.styleName, taken)
    XLSX.utils.book_append_sheet(workbook, sheetFrom(aoa, [6, 26, 8, 9, ...Array(first.cells.length).fill(11), 6]), name)
    sheets += 1

    const garmentType = GARMENT_ORDER[group.garmentIndex]
    const built = buildStyleSummary(garmentType, group.styleId, group.members)
    if (!built.ok) { notSummarised.push(`${name}: ${built.reason}`); return }
    const summaryName = uniqueSheetName(`${name.slice(0, MAX_SHEET_NAME - SUMMARY_SUFFIX.length).trim()}${SUMMARY_SUFFIX}`, taken)
    XLSX.utils.book_append_sheet(workbook, sheetFrom(summaryCells(built.summary), [10, 10, 8, 30, 30]), summaryName)
    summarySheets += 1
    skippedInSummaries += built.summary.skipped.length
  })

  if (sheets === 0) return { sheets: 0, studentRows: 0, summarySheets: 0, skippedInSummaries: 0, notSummarised: [] }
  if (originals && originals.rows.length > 0) {
    const used = originals.fields.filter(f => f.isMaster && f.active && originals.rows.some(r => r.values[f.code] != null))
    const aoa: Styled[][] = [[...EXPORT_STUDENT_HEADERS.map(h => headerCell(h)), ...used.map(f => headerCell(f.label)), headerCell(QTY_HEADER)]]
    originals.rows.forEach(({ student, values }) => aoa.push([...studentDetailCells(student),
      ...used.map(f => (values[f.code] != null ? asNumberOrText(values[f.code]) : { v: '', t: 's' as const, s: MISSING_CELL_STYLE })),
      qtyCell(student)]))
    XLSX.utils.book_append_sheet(workbook, sheetFrom(aoa, [6, 26, 8, 9, ...used.map(() => 9), 6]), 'Original Measurements')
    workbook.SheetNames.unshift(workbook.SheetNames.pop()!)
  }
  saveWorkbook(workbook, fileName)
  return { sheets, studentRows: seen.size, summarySheets, skippedInSummaries, notSummarised }
}

/** Blank import template: student columns followed by one column per body measurement, with an instructions sheet. */
export function downloadImportTemplate(fields: MeasurementField[]) {
  const masters = fields.filter(f => f.isMaster && f.active)
  const header: Styled[] = [...IMPORT_STUDENT_HEADERS, ...masters.map(f => f.code)].map(h => headerCell(h))
  const example: Styled[] = [
    ...['Example Student', 'Boys', 'V', 'A', '2'].map(v => ({ v, t: 's' as const })),
    ...masters.map(() => ({ v: '', t: 's' as const })),
  ]
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheetFrom([header, example], [24, 10, 8, 9, 6, ...masters.map(() => 8)]), 'Students')
  const help = [
    ['How to fill this sheet'],
    ['1. Pick the school and academic year on the Import page. They are not typed in the sheet.'],
    ['2. Fill one row per student. Delete the example row.'],
    ['3. Gender: Boys or Girls. Class and Section: any text, kept as written. Qty: a whole number such as 2 or 3, or leave blank.'],
    ['4. Leave a measurement empty if it was not taken. Do not type 0.'],
    ['Measurement codes and allowed ranges:'],
    ...masters.map(f => [`${f.code} = ${f.label}`, f.minValue != null || f.maxValue != null ? `${f.minValue ?? ''} to ${f.maxValue ?? ''} ${f.unit}` : f.unit]),
  ]
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(help), 'How to fill')
  saveWorkbook(workbook, 'student-measurements-template.xlsx')
}

/** Reads the first sheet in the browser. The server checks every value; this only turns the file into rows. */
export async function parseImportFile(file: File): Promise<Pick<ImportRequest, 'columns' | 'rows' | 'fileName'>> {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) throw new Error('The file has no sheets. Open it in Excel, check it has data and save it again.')
  const grid = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, raw: false, defval: '', blankrows: false })
  if (grid.length === 0) throw new Error('The sheet is empty. Use the template and add one row per student.')
  const columns = (grid[0] as unknown[]).map(h => String(h ?? '').trim())
  const rows = grid.slice(1).map((cells, index) => ({
    rowNumber: index + 2,
    cells: Object.fromEntries(columns.map((c, i) => [c, c === '' ? null : String((cells as unknown[])[i] ?? '').trim() || null])),
  })).filter(r => Object.values(r.cells).some(v => v !== null))
  return { columns, rows, fileName: file.name }
}

/** Every problem in the file, one line each, so it can be fixed in Excel and uploaded again. */
export function downloadImportErrors(fileIssues: ImportIssue[], rows: ImportRowResult[], whereIs?: (rowNumber: number) => string) {
  const aoa: Styled[][] = [['Where', 'Student', 'Level', 'Problem', 'What to do'].map(h => headerCell(h))]
  fileIssues.forEach(i => aoa.push([{ v: 'Whole file', t: 's' }, { v: '', t: 's' }, { v: i.severity, t: 's' }, { v: i.message, t: 's' }, { v: i.fix, t: 's' }]))
  rows.forEach(r => r.issues.forEach(i => aoa.push([
    { v: whereIs ? whereIs(r.rowNumber) : `Row ${r.rowNumber}`, t: 's' }, { v: r.studentName ?? '', t: 's' }, { v: i.severity, t: 's' }, { v: i.message, t: 's' }, { v: i.fix, t: 's' },
  ])))
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheetFrom(aoa, [30, 24, 10, 70, 60]), 'Import problems')
  saveWorkbook(workbook, 'import-problems.xlsx')
}
