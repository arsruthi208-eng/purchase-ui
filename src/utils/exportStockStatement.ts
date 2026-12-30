import * as XLSX from 'xlsx-js-style'
import type { StockStatement } from '../api/stock'

const NAVY = '0F1F4D'
const thin = { style: 'thin', color: { rgb: 'B8C2D6' } }
const border = { top: thin, bottom: thin, left: thin, right: thin }
const font = (extra: object = {}) => ({ name: 'Calibri', sz: 12, ...extra })
type Style = Record<string, unknown>
const head: Style = { font: font({ bold: true, color: { rgb: 'FFFFFF' } }), fill: { patternType: 'solid', fgColor: { rgb: NAVY } }, border, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } }
const body = (align: 'left' | 'right' | 'center' = 'left', extra: Style = {}): Style => ({ font: font(), border, alignment: { horizontal: align, vertical: 'center', wrapText: true }, ...extra })
const band: Style = { font: font({ bold: true, color: { rgb: NAVY } }), fill: { patternType: 'solid', fgColor: { rgb: 'E8EDF7' } }, border }

/** Excel file of one item's statement: every movement with its document and running balance. */
export function exportStockStatement(s: StockStatement) {
  const fmt = `#,##0.00 "${s.unit}"`
  const cellS = (v: string | number, st: Style, z?: string) => ({ v, t: typeof v === 'number' ? 'n' : 's', s: st, ...(z ? { z } : {}) })
  const rows: unknown[][] = [
    [cellS(`Stock statement - ${s.referenceName}`, { font: font({ bold: true, sz: 14, color: { rgb: NAVY } }) })],
    [cellS(`Period: ${s.from ?? 'start'} to ${s.to ?? 'today'}`, { font: font({ italic: true }) })],
    [],
    ['Date', 'Movement', 'Source', 'Document', 'Party / School / Unit', 'Detail', `IN (${s.unit})`, `OUT (${s.unit})`, `Balance (${s.unit})`, 'Notes'].map(h => cellS(h, head)),
    [cellS('', band), cellS('', band), cellS('Opening balance', band), cellS('', band), cellS('', band), cellS('', band), cellS('', band), cellS('', band), cellS(s.openingBalance, band, fmt), cellS('', band)],
    ...s.rows.map(r => [
      cellS(r.date, body('center')), cellS(r.movement, body('center')), cellS(r.sourceLabel, body()), cellS(r.docNumber ?? '', body()),
      cellS(r.party ?? '', body()), cellS(r.detail ?? '', body()),
      cellS(r.movement === 'IN' ? r.quantity : '', body('right'), fmt), cellS(r.movement === 'OUT' ? r.quantity : '', body('right'), fmt),
      cellS(r.runningBalance, body('right', { font: font({ bold: true }) }), fmt), cellS(r.notes ?? '', body()),
    ]),
    [cellS('', band), cellS('', band), cellS('Closing balance', band), cellS('', band), cellS('', band), cellS('', band),
      cellS(s.totalIn, band, fmt), cellS(s.totalOut, band, fmt), cellS(s.closingBalance, band, fmt), cellS('', band)],
  ]
  const ws = XLSX.utils.aoa_to_sheet(rows as never)
  ws['!cols'] = [12, 10, 24, 18, 28, 30, 14, 14, 16, 40].map(wch => ({ wch }))
  ws['!views'] = [{ state: 'frozen', ySplit: 4 }] as never
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Statement')
  const safe = s.referenceName.replace(/[^a-z0-9]+/gi, '_').slice(0, 40)
  XLSX.writeFile(wb, `Stock_Statement_${safe}.xlsx`)
}
