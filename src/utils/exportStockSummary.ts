import * as XLSX from 'xlsx-js-style'
import type { Fabric } from '../api/fabrics'
import type { Accessory } from '../api/accessories'
import type { StockBalanceSummary } from '../api/stock'
import { shortUnit } from './units'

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

type Cell = { v: string | number; t?: string; s?: Style; z?: string }
const c = (v: string | number, s: Style, z?: string): Cell => ({ v, t: typeof v === 'number' ? 'n' : 's', s, ...(z ? { z } : {}) })

function todayIso(): string {
  const n = new Date()
  return `${String(n.getDate()).padStart(2, '0')}-${String(n.getMonth() + 1).padStart(2, '0')}-${n.getFullYear()}`
}
function fileDate(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

/** Excel number format that shows the unit next to the number, e.g. 120.50 "m". */
function qtyFormat(uom?: string | null): string {
  const u = shortUnit(uom)
  return u ? `#,##0.00 "${u}"` : '#,##0.00'
}

interface StockItem { name: string; qty: number; uom: string }

function buildSheet(title: string, heads: string[], widths: number[], body: Cell[][], footer: Cell[]): XLSX.WorkSheet {
  const colCount = heads.length
  const pad = (cell0: Cell, style: Style): Cell[] => [cell0, ...Array.from({ length: colCount - 1 }, () => c('', style))]
  const rows: Cell[][] = [
    pad(c('Apple Uniformm', S.company), S.company),
    pad(c(title, S.title), S.title),
    pad(c(`Stock as on ${todayIso()}`, S.meta), S.meta),
    [],
  ]
  const headerRow = rows.length
  rows.push(heads.map(h => c(h, S.head)))
  rows.push(...body)
  if (body.length === 0) rows.push(pad(c('No items', cell(false, {}, 'center')), cell(false)))
  rows.push(footer)

  const ws = XLSX.utils.aoa_to_sheet(rows as unknown as XLSX.CellObject[][])
  ws['!cols'] = widths.map(wch => ({ wch }))
  ws['!merges'] = [0, 1, 2].map(r => ({ s: { r, c: 0 }, e: { r, c: colCount - 1 } }))
  ws['!rows'] = rows.map((_, i) => (i === 0 ? { hpt: 28 } : i === 1 ? { hpt: 24 } : i === headerRow ? { hpt: 32 } : { hpt: 22 }))
  ws['!views'] = [{ state: 'frozen', ySplit: headerRow + 1, showGridLines: false }] as never
  ;(ws as Record<string, unknown>)['!pageSetup'] = { orientation: 'portrait', paperSize: 9, fitToWidth: 1, fitToHeight: 0 }
  ;(ws as Record<string, unknown>)['!sheetPr'] = { pageSetUpPr: { fitToPage: true } }
  return ws
}

function itemSheet(title: string, items: StockItem[]): XLSX.WorkSheet {
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name))
  const body = sorted.map((it, i) => {
    const z = i % 2 === 1
    return [
      c(i + 1, cell(z, {}, 'center')),
      c(it.name, cell(z)),
      c(it.qty, cell(z, {}, 'right'), qtyFormat(it.uom)),
    ]
  })
  const units = Array.from(new Set(sorted.map(i => i.uom)))
  const footer: Cell[] = [c('', S.foot), c(`TOTAL (${sorted.length} item${sorted.length === 1 ? '' : 's'})`, S.foot)]
  if (units.length === 1) {
    footer.push(c(sorted.reduce((a, i) => a + i.qty, 0), { ...S.foot, alignment: { horizontal: 'right', vertical: 'center' } }, qtyFormat(units[0])))
  } else {
    footer.push(c('', S.foot))   // mixed units: a single total would be meaningless
  }
  return buildSheet(title, ['S.No', 'Item Name', 'Current Stock'], [8, 46, 20], body, footer)
}

type FabricGroup = 'SHIRTING' | 'SUITING' | 'KNITS' | 'OTHER'
function fabricGroup(type: string): FabricGroup {
  const t = type.toUpperCase()
  if (t.includes('SHIRT')) return 'SHIRTING'
  if (t.includes('SUIT')) return 'SUITING'
  if (t.includes('KNIT')) return 'KNITS'
  return 'OTHER'
}

/**
 * Workbook: Summary, Shirting_Fabric, Suiting_Fabric, Accessories, Knits
 * (+ Other_Fabric only when fabrics of any other type exist, so nothing is dropped).
 */
export function exportStockSummary(
  fabrics: Fabric[],
  accessories: Accessory[],
  fabricBalances: StockBalanceSummary[],
  accessoryBalances: StockBalanceSummary[],
) {
  const fBal = new Map(fabricBalances.map(b => [b.referenceId, b.balance]))
  const aBal = new Map(accessoryBalances.map(b => [b.referenceId, b.balance]))

  const groups: Record<FabricGroup, StockItem[]> = { SHIRTING: [], SUITING: [], KNITS: [], OTHER: [] }
  fabrics.forEach(f => groups[fabricGroup(f.fabricType ?? '')].push({
    name: f.fabricName, qty: fBal.get(f.id) ?? 0, uom: f.unitOfMeasure,
  }))
  const acc: StockItem[] = accessories.map(a => ({
    name: a.accessoryName, qty: aBal.get(a.id) ?? 0, uom: a.unitOfMeasure,
  }))

  const cats: { sheet: string; label: string; items: StockItem[] }[] = [
    { sheet: 'Shirting_Fabric', label: 'Shirting Fabric', items: groups.SHIRTING },
    { sheet: 'Suiting_Fabric', label: 'Suiting Fabric', items: groups.SUITING },
    { sheet: 'Accessories', label: 'Accessories', items: acc },
    { sheet: 'Knits', label: 'Knits', items: groups.KNITS },
  ]
  if (groups.OTHER.length > 0) cats.push({ sheet: 'Other_Fabric', label: 'Other Fabric', items: groups.OTHER })

  // Summary: one row per category + unit
  const sumRows: Cell[][] = []
  let sn = 0
  cats.forEach(cat => {
    const byUnit = new Map<string, StockItem[]>()
    cat.items.forEach(i => byUnit.set(i.uom, [...(byUnit.get(i.uom) ?? []), i]))
    if (byUnit.size === 0) byUnit.set('', [])
    byUnit.forEach((list, uom) => {
      const z = sn % 2 === 1
      sn += 1
      sumRows.push([
        c(sn, cell(z, {}, 'center')),
        c(cat.label, cell(z, { font: f({ bold: true, color: { rgb: NAVY } }) })),
        c(list.length, cell(z, {}, 'center')),
        c(list.filter(i => i.qty > 0).length, cell(z, {}, 'center')),
        c(list.reduce((a, i) => a + i.qty, 0), cell(z, {}, 'right'), qtyFormat(uom)),
      ])
    })
  })
  const totalItems = cats.reduce((a, cat) => a + cat.items.length, 0)
  const summary = buildSheet(
    'STOCK SUMMARY',
    ['S.No', 'Category', 'Items', 'Items In Stock', 'Current Stock'],
    [8, 28, 12, 16, 22],
    sumRows,
    [c('', S.foot), c('TOTAL', S.foot), c(totalItems, { ...S.foot, alignment: { horizontal: 'center', vertical: 'center' } }), c('', S.foot), c('', S.foot)],
  )

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, summary, 'Summary')
  cats.forEach(cat => XLSX.utils.book_append_sheet(wb, itemSheet(cat.label.toUpperCase(), cat.items), cat.sheet))
  XLSX.writeFile(wb, `Stock_Summary_${fileDate()}.xlsx`)
}
