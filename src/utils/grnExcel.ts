import * as XLSX from 'xlsx-js-style'
import type { GrnDetail, GrnBill } from '../api/grn'
import type { JobOrderGrnDetail, JobOrderGrnBill } from '../api/jobOrderGrns'
import type { StageGrn } from '../api/stageGrn'

type Cell = { v: string | number; t: 's' | 'n'; s?: object; z?: string }

const HEADER_STYLE = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '1E3A5F' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } }
const TOTAL_STYLE = { font: { bold: true }, fill: { fgColor: { rgb: 'E2E8F0' } } }
const SUB_STYLE = { font: { bold: true }, fill: { fgColor: { rgb: 'F1F5F9' } } }
const LABEL_STYLE = { font: { bold: true } }
const TITLE_STYLE = { font: { bold: true, sz: 16 } }

const str = (v: unknown, s?: object): Cell => ({ v: v == null ? '' : String(v), t: 's', s })
const num = (v: unknown, s?: object, z = '#,##0.00'): Cell => ({ v: Number(v) || 0, t: 'n', s, z })
const int = (v: unknown, s?: object): Cell => num(v, s, '#,##0')
const head = (labels: string[]): Cell[] => labels.map(l => str(l, HEADER_STYLE))
const blankRow = (n: number): Cell[] => Array.from({ length: n }, () => str(''))

/** Excel default is 11pt; headings and data are +3pt. */
const FONT_SIZE = 14

function sheetFrom(aoa: Cell[][], widths: number[]): XLSX.WorkSheet {
  const sized = aoa.map(row => row.map(c => {
    const s = (c.s ?? {}) as { font?: object }
    const font = { sz: FONT_SIZE, ...(s.font ?? {}) }
    return { ...c, s: { ...s, font } }
  }))
  const sheet = XLSX.utils.aoa_to_sheet(sized as unknown as unknown[][])
  // Larger text needs wider columns.
  sheet['!cols'] = widths.map(wch => ({ wch: Math.ceil(wch * FONT_SIZE / 11) }))
  return sheet
}

function save(sheets: [string, XLSX.WorkSheet][], fileName: string) {
  const wb = XLSX.utils.book_new()
  sheets.forEach(([name, ws]) => XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31)))
  XLSX.writeFile(wb, fileName)
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '_')
export const grnListFileName = (prefix: string) => `${prefix}_${new Date().toISOString().slice(0, 10)}.xlsx`

const kv = (pairs: [string, unknown][]): Cell[][] => pairs.map(([k, v]) => [str(k, LABEL_STYLE), typeof v === 'number' ? num(v) : str(v ?? '')])

function billPairs(b?: GrnBill | JobOrderGrnBill): [string, unknown][] {
  if (!b) return [['Bill', 'No bill entered']]
  return [
    ['Bill No', b.billNo], ['Bill Date', b.billDate], ['Particulars', b.particulars ?? ''],
    ['Bill Qty', Number(b.qty)], ['Price', Number(b.price)], ['Amount', Number(b.amount)],
    ['Others (Ins/Packaging)', Number(b.otherCharges)], ['Taxable', Number(b.taxable)],
    ['GST', Number(b.gst)], ['R.Off', Number(b.roundOff)],
  ]
}

/* ───────────── Fabric / Accessory GRN ───────────── */

const ROLL_HEAD = ['GRN No', 'Received Date', 'Purchase Party', 'PO No', 'Fabric Code', 'Fabric Name', 'Colour', 'Roll No', 'Mtr', 'Rate', 'Roll Value', 'Status']
const ROLL_WIDTHS = [16, 13, 26, 16, 14, 26, 14, 9, 12, 11, 14, 12]
const ACC_HEAD = ['GRN No', 'Received Date', 'Purchase Party', 'PO No', 'Item Code', 'Item Name', 'Type', 'Colour', 'Qty', 'UOM', 'Rate', 'Value', 'Notes']
const ACC_WIDTHS = [16, 13, 26, 16, 14, 26, 14, 14, 11, 9, 11, 14, 28]

const poLabel = (g: GrnDetail) => g.isSample ? 'SAMPLE (No PO)' : g.poNumber
const rollStatus = (r: { status?: string }) => (r.status === 'PENDING' ? 'Pending' : r.status === 'IN_USE' ? 'In Use' : r.status === 'WITH_PARTY' ? 'With party' : r.status === 'CONSUMED' ? 'Consumed' : 'Available')
const itemCode = (i: GrnDetail['items'][number]) => i.itemCode ?? i.fabricCode
const itemName = (i: GrnDetail['items'][number]) => i.itemName ?? i.fabricName

function rollRows(g: GrnDetail): { rows: Cell[][]; rolls: number; mtr: number; value: number } {
  const rows: Cell[][] = []
  let rolls = 0, mtr = 0, value = 0
  for (const item of g.items) {
    let sRolls = 0, sMtr = 0, sVal = 0
    for (const r of item.rolls ?? []) {
      const q = Number(r.quantityMeters), p = Number(r.unitPrice)
      rows.push([
        str(g.grnNumber), str(g.receivedDate), str(g.purchasePartyName ?? ''), str(poLabel(g)),
        str(itemCode(item)), str(itemName(item)), str(item.colourName ?? ''),
        int(r.rollNumber), num(q), num(p), num(q * p), str(rollStatus(r)),
      ])
      sRolls++; sMtr += q; sVal += q * p
    }
    if (sRolls > 0) {
      rows.push([
        str(`${itemCode(item)} subtotal`, SUB_STYLE), ...blankRow(6).map(() => str('', SUB_STYLE)),
        int(sRolls, SUB_STYLE), num(sMtr, SUB_STYLE), str('', SUB_STYLE), num(sVal, SUB_STYLE), str('rolls / Mtr', SUB_STYLE),
      ])
    }
    rolls += sRolls; mtr += sMtr; value += sVal
  }
  return { rows, rolls, mtr, value }
}

function accessoryRows(g: GrnDetail): { rows: Cell[][]; qty: number } {
  let qty = 0
  const rows = g.items.map(i => {
    const q = Number(i.receivedQuantity); qty += q
    return [
      str(g.grnNumber), str(g.receivedDate), str(g.purchasePartyName ?? ''), str(poLabel(g)),
      str(itemCode(i)), str(itemName(i)), str(i.accessoryType ?? ''), str(i.colourName ?? ''),
      num(q), str(i.unitOfMeasure ?? ''), num(i.unitPrice), num(q * Number(i.unitPrice)), str(i.notes ?? ''),
    ]
  })
  return { rows, qty }
}

function rollTotalRow(rolls: number, mtr: number, value: number): Cell[] {
  const r: Cell[] = Array.from({ length: ROLL_HEAD.length }, () => str('', TOTAL_STYLE))
  r[0] = str('TOTAL', TOTAL_STYLE); r[7] = int(rolls, TOTAL_STYLE); r[8] = num(mtr, TOTAL_STYLE); r[10] = num(value, TOTAL_STYLE)
  return r
}

export function exportGrnDetail(g: GrnDetail) {
  const isAcc = g.grnKind === 'ACCESSORY'
  const summary: Cell[][] = [
    [str(`GRN ${g.grnNumber}`, TITLE_STYLE)], [],
    ...kv([
      ['GRN Number', g.grnNumber], ['PO Number', poLabel(g)], ['Purchase Party', g.purchasePartyName ?? ''],
      ['Received Date', g.receivedDate], ['Status', g.status],
      ['Kind', isAcc ? 'Accessory' : 'Fabric'], ['Notes', g.notes ?? ''],
    ]), [],
    ...kv(billPairs(g.bill)),
  ]
  const sheets: [string, XLSX.WorkSheet][] = [['Summary', sheetFrom(summary, [24, 40])]]
  if (isAcc) {
    const { rows, qty } = accessoryRows(g)
    const total: Cell[] = Array.from({ length: ACC_HEAD.length }, () => str('', TOTAL_STYLE))
    total[0] = str('TOTAL', TOTAL_STYLE); total[8] = num(qty, TOTAL_STYLE)
    sheets.push(['Items', sheetFrom([head(ACC_HEAD), ...rows, total], ACC_WIDTHS)])
  } else {
    const { rows, rolls, mtr, value } = rollRows(g)
    // Detail download: drop Colour (6), Rate (9), Roll Value (10) and Status (11).
    const keep = (_: unknown, i: number) => ![6, 9, 10, 11].includes(i)
    sheets.push(['Rolls', sheetFrom(
      [head(ROLL_HEAD), ...rows, rollTotalRow(rolls, mtr, value)].map(r => r.filter(keep)),
      ROLL_WIDTHS.filter(keep),
    )])
  }
  save(sheets, `GRN_${safe(g.grnNumber)}.xlsx`)
}

export function exportGrnList(list: GrnDetail[], fileName = grnListFileName('GRN_List')) {
  const listHead = ['GRN No', 'Received Date', 'Purchase Party', 'PO No', 'Kind', 'Status', 'Items', 'Rolls', 'Total Qty / Mtr', 'Bill No', 'Bill Date']
  let tRolls = 0, tQty = 0
  const listRows: Cell[][] = list.map(g => {
    const isAcc = g.grnKind === 'ACCESSORY'
    const rolls = g.items.reduce((s, i) => s + (i.rolls?.length ?? 0), 0)
    const qty = isAcc
      ? g.items.reduce((s, i) => s + Number(i.receivedQuantity), 0)
      : g.items.reduce((s, i) => s + (i.rolls?.reduce((a, r) => a + Number(r.quantityMeters), 0) ?? Number(i.receivedQuantity)), 0)
    tRolls += rolls; tQty += qty
    return [
      str(g.grnNumber), str(g.receivedDate), str(g.purchasePartyName ?? ''), str(poLabel(g)), str(isAcc ? 'Accessory' : 'Fabric'),
      str(g.status), int(g.items.length), int(rolls), num(qty),
      str(g.bill?.billNo ?? ''), str(g.bill?.billDate ?? ''),
    ]
  })
  const lt: Cell[] = Array.from({ length: listHead.length }, () => str('', TOTAL_STYLE))
  lt[0] = str('TOTAL', TOTAL_STYLE); lt[6] = int(list.reduce((s, g) => s + g.items.length, 0), TOTAL_STYLE)
  lt[7] = int(tRolls, TOTAL_STYLE); lt[8] = num(tQty, TOTAL_STYLE)

  const sheets: [string, XLSX.WorkSheet][] = [
    ['GRN List', sheetFrom([head(listHead), ...listRows, lt], [16, 13, 26, 16, 11, 12, 8, 8, 15, 14, 13])],
  ]

  const fabric = list.filter(g => g.grnKind !== 'ACCESSORY')
  if (fabric.length) {
    const rows: Cell[][] = []
    let rolls = 0, mtr = 0, value = 0
    for (const g of fabric) {
      const r = rollRows(g); rows.push(...r.rows); rolls += r.rolls; mtr += r.mtr; value += r.value
    }
    sheets.push(['Roll Details', sheetFrom([head(ROLL_HEAD), ...rows, rollTotalRow(rolls, mtr, value)], ROLL_WIDTHS)])
  }
  const acc = list.filter(g => g.grnKind === 'ACCESSORY')
  if (acc.length) {
    const rows: Cell[][] = []
    let qty = 0
    for (const g of acc) { const r = accessoryRows(g); rows.push(...r.rows); qty += r.qty }
    const total: Cell[] = Array.from({ length: ACC_HEAD.length }, () => str('', TOTAL_STYLE))
    total[0] = str('TOTAL', TOTAL_STYLE); total[8] = num(qty, TOTAL_STYLE)
    sheets.push(['Accessories', sheetFrom([head(ACC_HEAD), ...rows, total], ACC_WIDTHS)])
  }
  save(sheets, fileName)
}

/* ───────────── Job Order GRN ───────────── */

const JO_ITEM_HEAD = ['GRN No', 'Received Date', 'Job Order', 'Job Type', 'Purchase Party', 'Description', 'UOM', 'Ordered', 'Previously Received', 'Balance', 'Received', 'Over Received', 'Rate', 'Amount', 'Notes']
const JO_ITEM_WIDTHS = [16, 13, 16, 18, 26, 30, 8, 11, 12, 11, 11, 10, 11, 14, 26]

/** Fusing GRN: a single row for the new fabric received (metres entries listed in the notes). */
function fusedRow(g: JobOrderGrnDetail): Cell[] {
  const entries = (g.outputMeters ?? []).join(' + ')
  return [
    str(g.grnNumber), str(g.receivedDate), str(g.joNumber), str(g.jobTypeName), str(g.purchasePartyName),
    str(`Fused fabric: ${g.outputFabricCode ?? ''} ${g.outputFabricName ?? ''}`.trim()), str('METER'),
    num(0), num(0), num(0), num(g.totalQuantity), str('No'), num(g.outputRate ?? 0), num(g.totalAmount),
    str(entries ? `Metres: ${entries}${g.jobComplete ? ' (job complete)' : ''}` : (g.notes ?? '')),
  ]
}

function joRows(g: JobOrderGrnDetail): Cell[][] {
  if (g.producesFabric) return [fusedRow(g)]
  return g.items.map(i => [
    str(g.grnNumber), str(g.receivedDate), str(g.joNumber), str(g.jobTypeName), str(g.purchasePartyName),
    str(i.description), str(i.unitOfMeasure), num(i.orderedQuantity), num(i.previouslyReceived), num(i.balanceQuantity),
    num(i.receivedQuantity), str(i.overReceived ? 'Yes' : 'No'), num(i.unitPrice), num(i.amount), str(i.notes ?? ''),
  ])
}

function joTotal(list: JobOrderGrnDetail[]): Cell {
  return num(list.reduce((s, g) => s + (g.producesFabric ? Number(g.totalAmount) : g.items.reduce((a, i) => a + Number(i.amount), 0)), 0), TOTAL_STYLE)
}

function joTotalRow(list: JobOrderGrnDetail[]): Cell[] {
  const r: Cell[] = Array.from({ length: JO_ITEM_HEAD.length }, () => str('', TOTAL_STYLE))
  r[0] = str('TOTAL', TOTAL_STYLE)
  r[10] = num(list.reduce((s, g) => s + (g.producesFabric ? Number(g.totalQuantity) : g.items.reduce((a, i) => a + Number(i.receivedQuantity), 0)), 0), TOTAL_STYLE)
  r[13] = joTotal(list)
  return r
}

export function exportJobOrderGrnDetail(g: JobOrderGrnDetail) {
  const summary: Cell[][] = [
    [str(`Job Order GRN ${g.grnNumber}`, TITLE_STYLE)], [],
    ...kv([
      ['GRN Number', g.grnNumber], ['Job Order', g.joNumber], ['Job Type', g.jobTypeName], ['Purchase Party', g.purchasePartyName],
      ['Received Date', g.receivedDate], ['Status', g.status], ['Notes', g.notes ?? ''],
      ['Total Qty', Number(g.totalQuantity)], ['Total Amount', Number(g.totalAmount)],
    ]), [],
    ...kv(billPairs(g.bill)),
  ]
  save([
    ['Summary', sheetFrom(summary, [24, 40])],
    ['Items', sheetFrom([head(JO_ITEM_HEAD), ...joRows(g), joTotalRow([g])], JO_ITEM_WIDTHS)],
  ], `JobOrderGRN_${safe(g.grnNumber)}.xlsx`)
}

export function exportJobOrderGrnList(list: JobOrderGrnDetail[], fileName = grnListFileName('JobOrderGRN_List')) {
  const listHead = ['GRN No', 'Received Date', 'Job Order', 'Job Type', 'Purchase Party', 'Status', 'Items', 'Total Qty', 'Total Amount', 'Bill No', 'Bill Date']
  const rows: Cell[][] = list.map(g => [
    str(g.grnNumber), str(g.receivedDate), str(g.joNumber), str(g.jobTypeName), str(g.purchasePartyName), str(g.status),
    int(g.producesFabric ? (g.outputMeters?.length ?? 0) : g.items.length), num(g.totalQuantity), num(g.totalAmount),
    str(g.bill?.billNo ?? ''), str(g.bill?.billDate ?? ''),
  ])
  const t: Cell[] = Array.from({ length: listHead.length }, () => str('', TOTAL_STYLE))
  t[0] = str('TOTAL', TOTAL_STYLE)
  t[6] = int(list.reduce((s, g) => s + (g.producesFabric ? (g.outputMeters?.length ?? 0) : g.items.length), 0), TOTAL_STYLE)
  t[7] = num(list.reduce((s, g) => s + Number(g.totalQuantity), 0), TOTAL_STYLE)
  t[8] = num(list.reduce((s, g) => s + Number(g.totalAmount), 0), TOTAL_STYLE)
  save([
    ['GRN List', sheetFrom([head(listHead), ...rows, t], [16, 13, 16, 18, 26, 12, 8, 11, 14, 14, 13])],
    ['Items', sheetFrom([head(JO_ITEM_HEAD), ...list.flatMap(joRows), joTotalRow(list)], JO_ITEM_WIDTHS)],
  ], fileName)
}

/* ───────────── Stage GRN ───────────── */

const ST_ITEM_HEAD = ['GRN No', 'Source', 'Source DC', 'School', 'Style', 'Gender', 'Standard', 'Sent', 'Received', 'Rejected', 'Pending']
const ST_REC_HEAD = ['GRN No', 'Source DC', 'Style', 'Gender', 'Standard', 'Receipt Date', 'Received', 'Rejected', 'Notes']

function stageItemRows(g: StageGrn): Cell[][] {
  return g.items.map(i => [
    str(g.grnNumber), str(g.sourceLabel || g.sourceType), str(g.sourceDcNumber ?? ''), str(g.schoolName ?? ''),
    str(i.styleName), str(i.gender), str(i.standard), int(i.sentQty), int(i.receivedQty), int(i.rejectedQty), int(i.pendingQty),
  ])
}
function stageReceiptRows(g: StageGrn): Cell[][] {
  return g.items.flatMap(i => [...i.receipts].sort((a, b) => a.receivedDate.localeCompare(b.receivedDate)).map(r => [
    str(g.grnNumber), str(g.sourceDcNumber ?? ''), str(i.styleName), str(i.gender), str(i.standard),
    str(r.receivedDate), int(r.receivedQty), int(r.rejectedQty), str(r.notes ?? ''),
  ]))
}
function stageItemTotal(list: StageGrn[]): Cell[] {
  const r: Cell[] = Array.from({ length: ST_ITEM_HEAD.length }, () => str('', TOTAL_STYLE))
  r[0] = str('TOTAL', TOTAL_STYLE)
  r[7] = int(list.reduce((s, g) => s + g.totalSent, 0), TOTAL_STYLE)
  r[8] = int(list.reduce((s, g) => s + g.totalReceived, 0), TOTAL_STYLE)
  r[9] = int(list.reduce((s, g) => s + g.totalRejected, 0), TOTAL_STYLE)
  r[10] = int(list.reduce((s, g) => s + g.totalPending, 0), TOTAL_STYLE)
  return r
}

export function exportStageGrnDetail(g: StageGrn) {
  const summary: Cell[][] = [
    [str(`Stage GRN ${g.grnNumber}`, TITLE_STYLE)], [],
    ...kv([
      ['GRN Number', g.grnNumber], ['Source', g.sourceLabel || g.sourceType], ['Source DC', g.sourceDcNumber ?? ''],
      ['School', g.schoolName ?? ''], ['School Order', g.schoolOrderNumber ?? ''], ['Received Date', g.receivedDate],
      ['Status', g.status], ['Notes', g.notes ?? ''], ['Total Sent', g.totalSent], ['Total Received', g.totalReceived],
      ['Total Rejected', g.totalRejected], ['Total Pending', g.totalPending],
    ]),
  ]
  save([
    ['Summary', sheetFrom(summary, [24, 40])],
    ['Items', sheetFrom([head(ST_ITEM_HEAD), ...stageItemRows(g), stageItemTotal([g])], [16, 16, 16, 24, 22, 10, 12, 9, 10, 10, 10])],
    ['Receipts', sheetFrom([head(ST_REC_HEAD), ...stageReceiptRows(g)], [16, 16, 22, 10, 12, 13, 10, 10, 28])],
  ], `StageGRN_${safe(g.grnNumber)}.xlsx`)
}

export function exportStageGrnList(list: StageGrn[], fileName = grnListFileName('StageGRN_List')) {
  const listHead = ['GRN No', 'Source', 'Source DC', 'School', 'Received Date', 'Status', 'Sent', 'Received', 'Rejected', 'Pending']
  const rows: Cell[][] = list.map(g => [
    str(g.grnNumber), str(g.sourceLabel || g.sourceType), str(g.sourceDcNumber ?? ''), str(g.schoolName ?? ''),
    str(g.receivedDate), str(g.status), int(g.totalSent), int(g.totalReceived), int(g.totalRejected), int(g.totalPending),
  ])
  const t: Cell[] = Array.from({ length: listHead.length }, () => str('', TOTAL_STYLE))
  t[0] = str('TOTAL', TOTAL_STYLE)
  t[6] = int(list.reduce((s, g) => s + g.totalSent, 0), TOTAL_STYLE)
  t[7] = int(list.reduce((s, g) => s + g.totalReceived, 0), TOTAL_STYLE)
  t[8] = int(list.reduce((s, g) => s + g.totalRejected, 0), TOTAL_STYLE)
  t[9] = int(list.reduce((s, g) => s + g.totalPending, 0), TOTAL_STYLE)
  save([
    ['GRN List', sheetFrom([head(listHead), ...rows, t], [16, 16, 16, 24, 13, 10, 9, 10, 10, 10])],
    ['Items', sheetFrom([head(ST_ITEM_HEAD), ...list.flatMap(stageItemRows), stageItemTotal(list)], [16, 16, 16, 24, 22, 10, 12, 9, 10, 10, 10])],
    ['Receipts', sheetFrom([head(ST_REC_HEAD), ...list.flatMap(stageReceiptRows)], [16, 16, 22, 10, 12, 13, 10, 10, 28])],
  ], fileName)
}

/** Fetch details in small parallel batches (list endpoints do not carry rolls / items). */
export async function fetchAll<S, D>(summaries: S[], fetch: (s: S) => Promise<D>, batch = 8): Promise<D[]> {
  const out: D[] = []
  for (let i = 0; i < summaries.length; i += batch) {
    out.push(...await Promise.all(summaries.slice(i, i + batch).map(fetch)))
  }
  return out
}
