import * as XLSX from 'xlsx-js-style'
import {
  GARMENT_LABELS, type Cell, type GarmentRow, type GarmentType, type ImportIssue, type ImportRequest, type ImportRowResult,
  type MeasurementField, type MeasureStudent, type StudentValuesRow,
} from '../api/measurements'

/** Student details shown in every export: the list (LIST n) and the S.No inside it identify a student. */
const EXPORT_STUDENT_HEADERS = ['School', 'Year', 'List', 'S.No', 'Name', 'Gender', 'Class', 'Section']
const IMPORT_STUDENT_HEADERS = ['Student Name', 'Gender', 'Class', 'Section']
const GARMENT_ORDER: GarmentType[] = ['SHIRT', 'PANT', 'COAT', 'PINAFORE_SKIRT']
const GENDER_WORDS: Record<string, string> = { BOYS: 'Boys', GIRLS: 'Girls' }

const HEADER_STYLE = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '1E3A5F' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } }
const CALCULATED_HEADER_STYLE = { ...HEADER_STYLE, fill: { fgColor: { rgb: '2563EB' } } }
const CALCULATED_CELL_STYLE = { fill: { fgColor: { rgb: 'EEF4FF' } }, font: { bold: true, color: { rgb: '1E3A8A' } } }
const EDITED_CELL_STYLE = { fill: { fgColor: { rgb: 'F5F3FF' } }, font: { bold: true, color: { rgb: '5B21B6' } } }
const MISSING_CELL_STYLE = { fill: { fgColor: { rgb: 'FFFBEB' } } }
const TITLE_STYLE = { font: { bold: true, sz: 13 } }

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

const studentDetailCells = (student: MeasureStudent): Styled[] => [
  student.schoolName, student.academicYear, `LIST ${student.listNo}`, String(student.serialNo), student.studentName, GENDER_WORDS[student.gender] ?? student.gender,
  student.standard, student.section,
].map(v => ({ v, t: 's' as const }))

const studentCells = (row: GarmentRow): Styled[] => studentDetailCells(row.student)

const headerCell = (v: string, calculated = false): Styled => ({ v, t: 's', s: calculated ? CALCULATED_HEADER_STYLE : HEADER_STYLE })

function saveWorkbook(workbook: XLSX.WorkBook, fileName: string) {
  XLSX.writeFile(workbook, fileName)
}

function sheetFrom(aoa: Styled[][], widths: number[]): XLSX.WorkSheet {
  const sheet = XLSX.utils.aoa_to_sheet(aoa as unknown as unknown[][])
  sheet['!cols'] = widths.map(wch => ({ wch }))
  return sheet
}

export interface ExportSummary { sheets: number; studentRows: number }

/**
 * Separate Shirt, Pant, Coat and Pinafore & Skirt sheets (one block per style) plus one combined sheet.
 * Returns how many students were written so the screen can show it next to the count the user selected.
 */
export function exportGarmentWorkbook(
  byGarment: Partial<Record<GarmentType, GarmentRow[]>>, fileName: string, originals?: { rows: StudentValuesRow[]; fields: MeasurementField[] }
): ExportSummary {
  const workbook = XLSX.utils.book_new()
  let studentRows = 0
  let sheets = 0
  const combined = new Map<string, { row: GarmentRow; cells: Map<string, Cell> }>()
  const combinedColumns: string[] = []

  GARMENT_ORDER.forEach(type => {
    const rows = byGarment[type] ?? []
    const styleIds = Array.from(new Set(rows.flatMap(r => r.styles.map(s => s.styleId))))
    if (styleIds.length === 0) return
    const aoa: Styled[][] = []
    styleIds.forEach(styleId => {
      const members = rows.filter(r => r.styles.some(s => s.styleId === styleId))
      const first = members[0].styles.find(s => s.styleId === styleId)!
      aoa.push([{ v: `${first.styleName} (${members.length} students)`, t: 's', s: TITLE_STYLE }])
      aoa.push([...EXPORT_STUDENT_HEADERS.map(h => headerCell(h)), ...first.cells.map(c => headerCell(c.label, c.origin === 'CALCULATED'))])
      members.forEach(member => {
        const result = member.styles.find(s => s.styleId === styleId)!
        aoa.push([...studentCells(member), ...result.cells.map(exportCell)])
        studentRows += 1
        const entry = combined.get(member.student.id) ?? { row: member, cells: new Map<string, Cell>() }
        result.cells.forEach(c => {
          const key = `${GARMENT_LABELS[type]} - ${result.styleName} - ${c.label}`
          if (!combinedColumns.includes(key)) combinedColumns.push(key)
          entry.cells.set(key, c)
        })
        combined.set(member.student.id, entry)
      })
      aoa.push([])
    })
    XLSX.utils.book_append_sheet(workbook, sheetFrom(aoa, [26, 10, 24, 9, 8, 9, ...Array(12).fill(11)]), GARMENT_LABELS[type].replace('&', 'and').slice(0, 31))
    sheets += 1
  })

  if (combined.size > 0) {
    const aoa: Styled[][] = [[...EXPORT_STUDENT_HEADERS.map(h => headerCell(h)), ...combinedColumns.map(c => headerCell(c, true))]]
    combined.forEach(({ row, cells }) => aoa.push([...studentCells(row), ...combinedColumns.map(c => cells.has(c) ? exportCell(cells.get(c)!) : ({ v: '', t: 's' as const }))]))
    XLSX.utils.book_append_sheet(workbook, sheetFrom(aoa, [26, 10, 24, 9, 8, 9, ...combinedColumns.map(() => 14)]), 'All Garments')
    sheets += 1
  }
  if (sheets === 0) return { sheets: 0, studentRows: 0 }
  if (originals && originals.rows.length > 0) {
    const used = originals.fields.filter(f => f.isMaster && f.active && originals.rows.some(r => r.values[f.code] != null))
    const aoa: Styled[][] = [[...EXPORT_STUDENT_HEADERS.map(h => headerCell(h)), ...used.map(f => headerCell(f.label))]]
    originals.rows.forEach(({ student, values }) => aoa.push([...studentDetailCells(student),
      ...used.map(f => (values[f.code] != null ? asNumberOrText(values[f.code]) : { v: '', t: 's' as const, s: MISSING_CELL_STYLE }))]))
    XLSX.utils.book_append_sheet(workbook, sheetFrom(aoa, [26, 10, 24, 9, 8, 14, ...used.map(() => 9)]), 'Original Measurements')
    workbook.SheetNames.unshift(workbook.SheetNames.pop()!)
  }
  saveWorkbook(workbook, fileName)
  return { sheets, studentRows: combined.size }
}

/** Blank import template: student columns followed by one column per body measurement, with an instructions sheet. */
export function downloadImportTemplate(fields: MeasurementField[]) {
  const masters = fields.filter(f => f.isMaster && f.active)
  const header: Styled[] = [...IMPORT_STUDENT_HEADERS, ...masters.map(f => f.code)].map(h => headerCell(h))
  const example: Styled[] = [
    ...['Example Student', 'A1001', 'Boys', 'V', 'A'].map(v => ({ v, t: 's' as const })),
    ...masters.map(() => ({ v: '', t: 's' as const })),
  ]
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheetFrom([header, example], [24, 14, 10, 8, 9, ...masters.map(() => 8)]), 'Students')
  const help = [
    ['How to fill this sheet'],
    ['1. Pick the school and academic year on the Import page. They are not typed in the sheet.'],
    ['2. Fill one row per student. Delete the example row.'],
    ['3. Gender: Boys or Girls. Class: LKG, UKG or I to XII. Section: A, B, C ...'],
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
