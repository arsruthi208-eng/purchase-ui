import type { Cell, GarmentRow, GarmentType } from '../api/measurements'

/**
 * Summary of one style sheet: how many pieces (sum of Qty) share each width + length pair (for example CH 20 with SH/LE 18).
 * Pure functions only, so the rules can be tested without building a workbook.
 */

/** Width then length measurement codes, best match first, per garment. The first code found in the style is used. */
const KEY_CANDIDATES: Record<GarmentType, { width: string[]; length: string[] }> = {
  SHIRT: { width: ['CH'], length: ['SH_LE'] },
  PANT: { width: ['WS'], length: ['P_LE', 'TR_LE'] },
  COAT: { width: ['CH'], length: ['SH_LE', 'C_LE'] },
  PINAFORE_SKIRT: { width: ['CH', 'SE', 'WS'], length: ['PF_LE', 'SK_LE', 'F_SK_LE', 'C_SK_LE'] },
}

export interface KeyColumns { first: Cell; second: Cell }

export type KeyResolution = { ok: true; keys: KeyColumns } | { ok: false; reason: string }

/** Finds the two columns a style is summarised by, or says why it cannot be done. */
export function resolveKeyColumns(garmentType: GarmentType, cells: Cell[]): KeyResolution {
  const byCode = new Map(cells.map(c => [c.fieldCode, c]))
  const pick = (codes: string[]) => codes.map(code => byCode.get(code)).find((c): c is Cell => c !== undefined)
  const rule = KEY_CANDIDATES[garmentType]
  const first = rule && pick(rule.width)
  const second = rule && pick(rule.length)
  if (first && second && first.fieldCode !== second.fieldCode) return { ok: true, keys: { first, second } }
  // Unknown layout: use the first two columns that were measured on the student (not worked out from another column).
  const originals = cells.filter(c => c.origin === 'ORIGINAL')
  if (originals.length >= 2) return { ok: true, keys: { first: originals[0], second: originals[1] } }
  return { ok: false, reason: 'This style has no two measurement columns to summarise by.' }
}

/** A usable number from a cell, or null when the cell is empty, not calculated or not numeric. */
export function cellNumber(cell: Cell | undefined): number | null {
  if (!cell || (cell.status !== 'OK' && cell.status !== 'ORIGINAL')) return null
  const raw = (cell.value ?? cell.text ?? '').trim()
  if (raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

/** Number of pieces a student stands for: their Qty, or 1 when no Qty was given. */
export function pieceCount(qty: number | null | undefined): number {
  return typeof qty === 'number' && Number.isFinite(qty) && qty >= 0 ? qty : 1
}

export interface SummaryRow { first: number; second: number; count: number }
export interface SkippedStudent { studentName: string; serialNo: number; reason: string }

export interface StyleSummary {
  firstLabel: string
  secondLabel: string
  rows: SummaryRow[]
  skipped: SkippedStudent[]
  /** Pieces counted in rows (sum of each student's Qty). */
  total: number
}

export type SummaryResult = { ok: true; summary: StyleSummary } | { ok: false; reason: string }

/**
 * Groups the members of one style by its two key measurements and counts the students in each pair.
 * Order: smaller first value first, then smaller second value. This is the same as sorting by the last
 * column, then each earlier column in turn, because every sort keeps the order of the one before it.
 */
export function buildStyleSummary(garmentType: GarmentType, styleId: string, members: GarmentRow[]): SummaryResult {
  const results = members.map(m => ({ member: m, style: m.styles.find(s => s.styleId === styleId) }))
  const withCells = results.find(r => r.style && r.style.cells.length > 0)
  if (!withCells?.style) return { ok: false, reason: 'No students with values for this style.' }
  const resolved = resolveKeyColumns(garmentType, withCells.style.cells)
  if (!resolved.ok) return resolved
  const { first, second } = resolved.keys

  const counts = new Map<string, SummaryRow>()
  const skipped: SkippedStudent[] = []
  let countedStudents = 0
  results.forEach(({ member, style }) => {
    const cellOf = (code: string) => style?.cells.find(c => c.fieldCode === code)
    const a = cellNumber(cellOf(first.fieldCode))
    const b = cellNumber(cellOf(second.fieldCode))
    if (a === null || b === null) {
      const missing = [a === null ? first.label : null, b === null ? second.label : null].filter(Boolean).join(' and ')
      skipped.push({ studentName: member.student.studentName, serialNo: member.student.serialNo, reason: `${missing} has no value` })
      return
    }
    // Count pieces, not students: each student contributes their Qty (a blank Qty counts as 1 piece).
    const pieces = pieceCount(member.student.qty)
    const key = `${a}|${b}`
    const row = counts.get(key)
    if (row) row.count += pieces
    else counts.set(key, { first: a, second: b, count: pieces })
    countedStudents += 1
  })

  const rows = [...counts.values()].sort((x, y) => x.first - y.first || x.second - y.second)
  const total = rows.reduce((sum, r) => sum + r.count, 0)
  if (countedStudents + skipped.length !== members.length) return { ok: false, reason: 'Summary counts do not add up to the number of students.' }
  return { ok: true, summary: { firstLabel: first.label, secondLabel: second.label, rows, skipped, total } }
}
