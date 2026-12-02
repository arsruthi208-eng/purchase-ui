import * as XLSX from 'xlsx-js-style'
import type { SchoolOrderDetail } from '../api/schoolOrders'
import { ORDER_KIND_LABEL } from '../api/schoolOrders'

const NAVY = '0F1F4D'
const BAND = 'E8EDF7'
const ZEBRA = 'F6F8FC'

type Style = Record<string, unknown>
const thin = { style: 'thin', color: { rgb: 'B8C2D6' } }
const border = { top: thin, bottom: thin, left: thin, right: thin }
const f = (extra: object = {}) => ({ name: 'Calibri', sz: 14, ...extra })
const fill = (rgb: string) => ({ patternType: 'solid', fgColor: { rgb } })

const S = {
  company: { font: f({ sz: 16, bold: true, color: { rgb: 'FFFFFF' } }), fill: fill(NAVY), alignment: { horizontal: 'center', vertical: 'center' } } as Style,
  companySub: { font: f({ sz: 10, color: { rgb: 'FFFFFF' } }), fill: fill(NAVY), alignment: { horizontal: 'center', vertical: 'center' } } as Style,
  title: { font: f({ sz: 13, bold: true, color: { rgb: NAVY } }), fill: fill(BAND), border, alignment: { horizontal: 'center', vertical: 'center' } } as Style,
  meta: { font: f({ italic: true, color: { rgb: '475569' } }), alignment: { horizontal: 'center' } } as Style,
  head: { font: f({ bold: true, color: { rgb: 'FFFFFF' } }), fill: fill(NAVY), border, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } } as Style,
  foot: { font: f({ bold: true, color: { rgb: 'FFFFFF' } }), fill: fill(NAVY), border, alignment: { vertical: 'center' } } as Style,
}

const cell = (z: boolean, extra: Style = {}, align: 'left' | 'center' | 'right' = 'left'): Style => ({
  font: f(), border, alignment: { horizontal: align, vertical: 'center', wrapText: true },
  ...(z ? { fill: fill(ZEBRA) } : {}), ...extra,
})

type Cell = { v: string | number; t?: string; s?: Style }
const c = (v: string | number, s: Style): Cell => ({ v, t: typeof v === 'number' ? 'n' : 's', s })

function dmy(iso: string): string {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  return d && m && y ? `${d}-${m}-${y}` : iso
}

function todayIso(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

/** Single-sheet summary of sales order lines: one row per style / standard line. */
export function exportSalesOrderSummary(details: SchoolOrderDetail[]) {
  const heads = ['S.No', 'Order No', 'School', 'Type', 'STD', 'Style', 'Qty']
  const colCount = heads.length

  const pad = (cell0: Cell, style: Style): Cell[] => [cell0, ...Array.from({ length: colCount - 1 }, () => c('', style))]
  const rows: Cell[][] = [
    pad(c('Apple Uniformm', S.company), S.company),
    pad(c('SALES ORDER SUMMARY', S.title), S.title),
    pad(c(`Generated ${dmy(todayIso())}`, S.meta), S.meta),
    [],
  ]
  const merges: XLSX.Range[] = [0, 1, 2].map(r => ({ s: { r, c: 0 }, e: { r, c: colCount - 1 } }))
  const headerRow = rows.length
  rows.push(heads.map(h => c(h, S.head)))

  let sn = 0
  let totalQty = 0
  for (const o of details) {
    for (const it of o.items ?? []) {
      const z = sn % 2 === 1
      sn += 1
      totalQty += it.quantity
      rows.push([
        c(sn, cell(z, {}, 'center')),
        c(o.orderNumber, cell(z, { font: f({ bold: true, color: { rgb: NAVY } }) })),
        c(o.schoolName, cell(z)),
        c(ORDER_KIND_LABEL[o.orderKind] ?? o.orderKind, cell(z)),
        c(it.standard?.trim() || it.size?.trim() || '—', cell(z, {}, 'center')),
        c(it.styleName, cell(z)),
        c(it.quantity, cell(z, {}, 'right')),
      ])
    }
  }

  rows.push([
    c('', S.foot),
    c(`TOTAL (${sn} line${sn === 1 ? '' : 's'} across ${details.length} order${details.length === 1 ? '' : 's'})`, S.foot),
    c('', S.foot), c('', S.foot), c('', S.foot), c('', S.foot),
    c(totalQty, { ...S.foot, alignment: { horizontal: 'right', vertical: 'center' } }),
  ])

  const ws = XLSX.utils.aoa_to_sheet(rows as unknown as XLSX.CellObject[][])
  ws['!cols'] = [8, 18, 36, 18, 12, 40, 12].map(wch => ({ wch }))
  ws['!merges'] = merges
  ws['!rows'] = rows.map((_, i) => (i === 0 ? { hpt: 28 } : i === 1 ? { hpt: 24 } : i === headerRow ? { hpt: 32 } : { hpt: 22 }))
  ws['!views'] = [{ state: 'frozen', ySplit: headerRow + 1, showGridLines: false }] as never
  ;(ws as Record<string, unknown>)['!pageSetup'] = { orientation: 'landscape', paperSize: 9, fitToWidth: 1, fitToHeight: 0 }
  ;(ws as Record<string, unknown>)['!sheetPr'] = { pageSetUpPr: { fitToPage: true } }

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Sales Order Summary')
  XLSX.writeFile(wb, `Sales_Order_Summary_${todayIso()}.xlsx`)
}
