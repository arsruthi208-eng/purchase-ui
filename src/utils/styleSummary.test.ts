import { describe, expect, it, vi } from 'vitest'
import type { Cell, GarmentRow, GarmentType } from '../api/measurements'
import { buildStyleSummary, resolveKeyColumns } from './styleSummary'

const written: { names: string[] }[] = []
vi.mock('xlsx-js-style', async () => {
  const actual = await vi.importActual<{ default: typeof import('xlsx-js-style') }>('xlsx-js-style')
  const lib = actual.default ?? actual
  const writeFile = (wb: { SheetNames: string[] }) => { written.push({ names: [...wb.SheetNames] }) }
  return { ...lib, default: { ...lib, writeFile }, writeFile }
})

const cell = (fieldCode: string, label: string, value: string | null, origin: Cell['origin'] = 'ORIGINAL', status = 'OK'): Cell =>
  ({ fieldCode, label, origin, value: value ?? undefined, status, overridden: false })

const student = (n: number) => ({ id: `s${n}`, studentName: `Student ${n}`, serialNo: n }) as GarmentRow['student']

const shirtRow = (n: number, ch: string | null, shLe: string | null): GarmentRow => ({
  student: student(n),
  styles: [{ styleId: 'st1', styleName: 'Boys Shirt', part: 'WHOLE', cells: [
    cell('CH', 'CH', ch), cell('CH_P1', 'CH+1', ch ? String(Number(ch) + 1) : null, 'CALCULATED'),
    cell('SH_LE', 'SH/LE', shLe), cell('SH', 'SH', '10'),
  ] }],
})

const summarise = (rows: GarmentRow[], type: GarmentType = 'SHIRT') => {
  const r = buildStyleSummary(type, 'st1', rows)
  if (!r.ok) throw new Error(r.reason)
  return r.summary
}

describe('buildStyleSummary', () => {
  it('counts students per CH and SH/LE in ascending order', () => {
    const rows = [
      shirtRow(1, '20', '19'), shirtRow(2, '20', '18'), shirtRow(3, '20', '20'), shirtRow(4, '20', '19'),
      shirtRow(5, '20', '18'), shirtRow(6, '20', '19'), shirtRow(7, '20', '18'), shirtRow(8, '20', '19'), shirtRow(9, '20', '20'), shirtRow(10, '20', '20'),
    ]
    expect(summarise(rows).rows).toEqual([
      { first: 20, second: 18, count: 3 }, { first: 20, second: 19, count: 4 }, { first: 20, second: 20, count: 3 },
    ])
  })

  it('orders by the first column, then the second', () => {
    const s = summarise([shirtRow(1, '22', '17'), shirtRow(2, '20', '19'), shirtRow(3, '20', '9'), shirtRow(4, '21', '30')])
    expect(s.rows.map(r => [r.first, r.second])).toEqual([[20, 9], [20, 19], [21, 30], [22, 17]])
  })

  it('compares numbers numerically, including decimals', () => {
    const s = summarise([shirtRow(1, '20.5', '9'), shirtRow(2, '100', '9'), shirtRow(3, '20', '9')])
    expect(s.rows.map(r => r.first)).toEqual([20, 20.5, 100])
  })

  it('lists students without a key value instead of dropping them, and totals add up', () => {
    const rows = [shirtRow(1, '20', '18'), shirtRow(2, null, '18'), shirtRow(3, '20', 'abc')]
    const s = summarise(rows)
    expect(s.total).toBe(1)
    expect(s.skipped.map(x => x.serialNo)).toEqual([2, 3])
    expect(s.total + s.skipped.length).toBe(rows.length)
  })

  it('ignores cells that were not calculated', () => {
    const row = shirtRow(1, '20', '18')
    row.styles[0].cells[0] = cell('CH', 'CH', '20', 'ORIGINAL', 'MISSING_INPUT')
    expect(summarise([row]).skipped).toHaveLength(1)
  })

  it('adds up each student\'s Qty (pieces) instead of counting students', () => {
    const withQty = (n: number, qty: number) => { const r = shirtRow(n, '20', '24'); (r.student as { qty?: number }).qty = qty; return r }
    const s = summarise([withQty(1, 2), withQty(2, 3), withQty(3, 1)])
    expect(s.rows).toEqual([{ first: 20, second: 24, count: 6 }])
    expect(s.total).toBe(6)
  })

  it('handles a single student', () => {
    expect(summarise([shirtRow(1, '20', '18')]).rows).toEqual([{ first: 20, second: 18, count: 1 }])
  })

  it('summarises a pant by WS and P/LE', () => {
    const pant = (n: number, ws: string, le: string): GarmentRow => ({
      student: student(n),
      styles: [{ styleId: 'st1', styleName: 'Pant', part: 'WHOLE', cells: [
        cell('WS', 'WS', ws), cell('WS_P1', 'WS+1', String(Number(ws) + 1), 'CALCULATED'), cell('SE', 'SE', '30'), cell('P_LE', 'P/LE', le),
      ] }],
    })
    const s = summarise([pant(1, '26', '30'), pant(2, '24', '31'), pant(3, '26', '30')], 'PANT')
    expect(s.firstLabel).toBe('WS')
    expect(s.secondLabel).toBe('P/LE')
    expect(s.rows).toEqual([{ first: 24, second: 31, count: 1 }, { first: 26, second: 30, count: 2 }])
  })

  it('reports a style with no students or no key columns', () => {
    expect(buildStyleSummary('SHIRT', 'st1', []).ok).toBe(false)
    const odd: GarmentRow = { student: student(1), styles: [{ styleId: 'st1', styleName: 'X', part: 'WHOLE', cells: [cell('ZZ', 'ZZ', '1', 'CALCULATED')] }] }
    expect(buildStyleSummary('SHIRT', 'st1', [odd]).ok).toBe(false)
  })
})

describe('resolveKeyColumns', () => {
  it('uses trouser length when there is no pant length', () => {
    const r = resolveKeyColumns('PANT', [cell('WS', 'WS', '1'), cell('TR_LE', 'TR/LE', '2')])
    expect(r.ok && r.keys.second.fieldCode).toBe('TR_LE')
  })
})

describe('exportGarmentWorkbook', () => {
  it('puts each summary right after its style sheet', async () => {
    const { exportGarmentWorkbook } = await import('./measurementExcel')
    const pantRow: GarmentRow = {
      student: student(1),
      styles: [{ styleId: 'p1', styleName: 'Pant', part: 'WHOLE', cells: [cell('WS', 'WS', '26'), cell('P_LE', 'P/LE', '30')] }],
    }
    const result = exportGarmentWorkbook({ SHIRT: [shirtRow(1, '20', '18')], PANT: [pantRow] }, 'x.xlsx')
    expect(result.sheets).toBe(2)
    expect(result.summarySheets).toBe(2)
    expect(written.at(-1)!.names).toEqual(['Boys Shirt', 'Boys Shirt Summary', 'Pant', 'Pant Summary'])
  })

  it('keeps summary names within 31 characters', async () => {
    const { exportGarmentWorkbook } = await import('./measurementExcel')
    const row = shirtRow(1, '20', '18')
    row.styles[0].styleName = 'A very long style name that overflows'
    exportGarmentWorkbook({ SHIRT: [row] }, 'x.xlsx')
    const names = written.at(-1)!.names
    expect(names.every(n => n.length <= 31)).toBe(true)
    expect(names[1].endsWith('Summary')).toBe(true)
  })
})
