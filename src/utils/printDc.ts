import logoSrc from '../assets/apple-uniformm-logo.png'
import { countsPieces, totalPieces, type CuttingOrder } from '../api/cutting'
import type { StitchingDc } from '../api/stitchingDc'
import type { IroningDc } from '../api/ironingDc'
import { processTypeBySlug, PROCESS_TYPES, type ProcessDc } from '../api/processDc'
import type { CheckingDc } from '../api/checkingDc'
import type { UnitDc, AccessoryDc } from '../api/unitDc'
import type { StageGrn } from '../api/stageGrn'
import { fabricsApi } from '../api/fabrics'
import { schoolOrdersApi, type SchoolOrderItemResponse } from '../api/schoolOrders'
import { shortUnit, sharedUnitSuffix } from './units'
import { downloadAsImage } from './downloadAsImage'

/** Documents with more table rows than this switch to the compact print layout */
const DENSE_ROWS = 40

const COMPANY_TAGLINE = 'Manufacturer of SCHOOL, COLLEGE, SPORTS &amp; INDUSTRIAL UNIFORMS.'
const COMPANY_ADDRESS = '3/190, Mettupalayam road, Negamam, Sathyamangalam'

async function getLogoDataUrl(): Promise<string> {
  return new Promise(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width  = img.naturalWidth  || img.width
        canvas.height = img.naturalHeight || img.height
        const ctx = canvas.getContext('2d')
        ctx?.drawImage(img, 0, 0)
        resolve(canvas.toDataURL('image/png'))
      } catch { resolve(logoSrc as string) }
    }
    img.onerror = () => resolve('')
    img.src = logoSrc as string
  })
}

function esc(v?: string | number | null): string {
  return String(v ?? '—')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function fmtDate(iso?: string): string {
  if (!iso) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

// ─── shared HTML skeleton ────────────────────────────────────────────────────

function buildHtml(opts: {
  title: string
  dcType: string
  dcNumber: string
  logoDataUrl: string
  summaryFields: { label: string; value: string }[]
  statsHtml: string
  bodyHtml: string
}): string {
  const { title, dcType, dcNumber, logoDataUrl, summaryFields, statsHtml, bodyHtml } = opts
  // Long documents get a compact layout so they stay as short as possible
  const dense = (bodyHtml.match(/<tr>/g) ?? []).length > DENSE_ROWS
  const logoHtml = logoDataUrl
    ? `<img src="${logoDataUrl}" class="logo" alt="Apple Uniformm">`
    : ''

  const summaryRows = summaryFields
    .map(f => `<div class="field"><div class="field-lbl">${f.label}</div><div class="field-val">${f.value}</div></div>`)
    .join('')

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${title}</title>
<style>
  @page { size: A5 portrait; margin: 7mm 6mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 13px; color: #111; background: #fff; padding: 7mm 6mm; }
  @media print { body { padding: 0; } }

  /* ── header ── */
  .hdr { text-align: center; padding-bottom: 6px; border-bottom: 2px solid #1b7a3d; margin-bottom: 10px; }
  .logo { height: 60px; width: auto; }
  .tagline { font-size: 11.5px; font-weight: 700; color: #1b5e20; margin-top: 3px; }
  .address { font-size: 11.5px; color: #444; margin-top: 2px; }

  /* ── DC type banner ── */
  .dc-banner {
    display: flex; justify-content: space-between; align-items: center;
    background: #1b7a3d; color: #fff; padding: 6px 10px;
    border-radius: 4px; margin-bottom: 8px;
  }
  .dc-type { font-size: 15px; font-weight: 800; letter-spacing: 0.08em; }
  .dc-number { font-size: 18px; font-weight: 800; font-family: monospace; letter-spacing: 0.05em; }

  /* ── summary grid ── */
  .summary { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; padding: 8px 0; border-bottom: 1px solid #ddd; margin-bottom: 10px; }
  .field-lbl { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #666; margin-bottom: 2px; }
  .field-val { font-size: 14px; font-weight: 600; color: #111; }

  /* ── stats strip ── */
  .stats { display: flex; gap: 0; border: 1px solid #ddd; border-radius: 4px; overflow: hidden; margin-bottom: 12px; }
  .stat { flex: 1; text-align: center; padding: 6px 4px; border-right: 1px solid #ddd; }
  .stat:last-child { border-right: none; }
  .stat-lbl { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #666; margin-bottom: 3px; }
  .stat-val { font-size: 19px; font-weight: 800; color: #1b5e20; }

  /* ── table ── */
  .section-title { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #1b5e20; margin: 12px 0 5px; padding-bottom: 3px; border-bottom: 2px solid #1b7a3d; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { background: #2d6a4f; color: #fff; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.02em; padding: 5px 5px; text-align: left; border: 1px solid #1b5235; }
  td { padding: 5px 5px; border: 1px solid #ddd; vertical-align: middle; }
  tbody tr:nth-child(even) { background: #f7f9f7; }
  .num { text-align: right; }
  .ctr { text-align: center; }
  tfoot td { background: #e8f5e9; font-weight: 700; border-top: 2px solid #1b7a3d; }

  /* ── pagination: rows flow to page 2+, header repeats, totals shown once ── */
  thead { display: table-header-group; }
  tfoot { display: table-row-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  .section-title { break-after: avoid; page-break-after: avoid; }
  .hdr, .dc-banner, .summary, .stats { break-inside: avoid; }
  .footer { break-inside: avoid; page-break-inside: avoid; }

  /* ── dense layout for long documents (> DENSE_ROWS rows) ── */
  body.dense { font-size: 12px; }
  body.dense .logo { height: 46px; }
  body.dense .hdr { padding-bottom: 4px; margin-bottom: 6px; }
  body.dense .summary { padding: 6px 0; gap: 6px 20px; margin-bottom: 6px; }
  body.dense .stats { margin-bottom: 6px; }
  body.dense .stat { padding: 4px; }
  body.dense .stat-val { font-size: 16px; }
  body.dense table { font-size: 12px; }
  body.dense th, body.dense td { padding: 3px 4px; }
  body.dense .footer { margin-top: 28px; }
  body.dense .sign-space { height: 36px; }

  /* ── footer ── */
  .footer { margin-top: 40px; display: flex; justify-content: flex-end; }
  .sign-block { text-align: center; border: 1px solid #94a3b8; border-radius: 6px; padding: 8px 24px 6px; min-width: 190px; }
  .sign-title { font-size: 12.5px; font-weight: 700; color: #1b5e20; margin-bottom: 4px; }
  .sign-space { height: 44px; }
  .sign-line { border-top: 1px solid #333; padding-top: 4px; font-size: 11.5px; color: #555; }

  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body${dense ? ' class="dense"' : ''}>
  <div class="hdr">
    ${logoHtml}
    <div class="tagline">${COMPANY_TAGLINE}</div>
    <div class="address">${COMPANY_ADDRESS}</div>
  </div>

  <div class="dc-banner">
    <span class="dc-type">${dcType}</span>
    <span class="dc-number">${dcNumber}</span>
  </div>

  <div class="summary">${summaryRows}</div>
  <div class="stats">${statsHtml}</div>

  ${bodyHtml}

  <div class="footer">
    <div class="sign-block">
      <div class="sign-title">Authorised by</div>
      <div class="sign-space"></div>
      <div class="sign-line">Signature &amp; Date</div>
    </div>
  </div>

  <script>
    window.onload = function () {
      document.title = '${title}';
      setTimeout(function () { window.print(); }, 300);
    };
    window.onafterprint = function () { window.close(); };
  </script>
</body>
</html>`
}

function openPrint(html: string): void {
  const blob = new Blob([html], { type: 'text/html' })
  const url  = URL.createObjectURL(blob)
  const w = window.open(url, '_blank', 'width=620,height=880')
  if (!w) {
    const a = document.createElement('a')
    a.href = url; a.target = '_blank'; a.click()
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

function statHtml(label: string, value: string, bigLabel = false): string {
  const lblStyle = bigLabel ? ' style="font-size:14px;font-weight:800;color:#111;letter-spacing:0.04em"' : ''
  return `<div class="stat"><div class="stat-lbl"${lblStyle}>${label}</div><div class="stat-val">${value}</div></div>`
}

// ─── Cutting DC ──────────────────────────────────────────────────────────────

async function buildCuttingDcHtml(doc: CuttingOrder): Promise<string> {
  const logo = await getLogoDataUrl()
  const fabrics = await fabricsApi.list().catch(() => [])
  const unitOf = (fabricId: string) => fabrics.find(f => f.id === fabricId)?.unitOfMeasure ?? 'METER'
  const fabricSuffix = sharedUnitSuffix(doc.items.map(i => unitOf(i.fabricId)))
  // coat: lining / fusing / foam lines repeat the plain line's pieces — count pieces once
  const totalQty    = totalPieces(doc.items)
  let pieceNo = 0
  const lineNos     = doc.items.map(i => (countsPieces(i) ? ++pieceNo : pieceNo))
  const roleLabel: Record<string, string> = { PLAIN: 'Plain', LINING: 'Lining', FUSING: 'Fusing', FOAM: 'Foam' }
  const totalFabric = doc.items.reduce((s, i) => s + i.fabricConsumed, 0)

  // ── Roll issue plan (what stock must hand over) ──────────────────────────
  // DRAFT: roll.quantityMeters = current length; allocation simulates the confirm logic
  //        (highest roll number first, running balance shared across lines).
  // CONFIRMED: roll.consumedQuantity = metres taken by this line; quantityMeters = balance now.
  const confirmed = doc.status === 'CONFIRMED'
  type RollRow = { fabric: string; unit: string; rollNo: number; lines: number[]; length: number; issue: number; balance: number; est: boolean }
  const rollMap = new Map<string, RollRow>()
  const running: Record<string, number> = {}
  doc.items.forEach((it, idx) => {
    const unit = shortUnit(unitOf(it.fabricId))
    if (confirmed) {
      it.rolls.forEach(r => {
        const used = Number(r.consumedQuantity ?? 0)
        const row = rollMap.get(r.id) ?? { fabric: it.fabricName, unit, rollNo: r.rollNumber, lines: [], length: 0, issue: 0, balance: Number(r.quantityMeters), est: false }
        if (used > 0) { row.issue += used; row.lines.push(lineNos[idx]) }
        row.est = row.est || !!r.consumedEstimated
        rollMap.set(r.id, row)
      })
      return
    }
    let need = Number(it.fabricConsumed)
    ;[...it.rolls].sort((a, b) => b.rollNumber - a.rollNumber).forEach(r => {
      if (running[r.id] === undefined) running[r.id] = Number(r.quantityMeters)
      const row = rollMap.get(r.id) ?? { fabric: it.fabricName, unit, rollNo: r.rollNumber, lines: [], length: Number(r.quantityMeters), issue: 0, balance: 0, est: false }
      const take = Math.max(0, Math.min(need, running[r.id]))
      if (take > 0) { row.issue += take; row.lines.push(lineNos[idx]); running[r.id] -= take; need -= take }
      row.balance = running[r.id]
      rollMap.set(r.id, row)
    })
  })
  const rollRows = [...rollMap.values()].sort((a, b) => a.fabric.localeCompare(b.fabric) || a.rollNo - b.rollNo)
  const totalIssue   = rollRows.reduce((s, r) => s + r.issue, 0)
  const totalBalance = rollRows.reduce((s, r) => s + r.balance, 0)
  const rollUnit     = rollRows.length ? rollRows[0].unit : ''
  const rollHtml = rollRows.length === 0 ? '' : `
    <div class="section-title" style="margin-top:18px">Roll Issue Details${confirmed ? '' : ' (to be issued by stock)'}</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Fabric</th><th class="ctr">Roll No</th>
        ${confirmed ? '' : '<th class="num">Roll length</th>'}
        <th class="num">${confirmed ? 'Issued / cut' : 'Issue (cut)'}</th>
        <th class="num">${confirmed ? 'Balance now' : 'Balance after cut'}</th>
        <th class="ctr">Used in line(s)</th>
      </tr></thead>
      <tbody>
        ${rollRows.map((r, i) => `<tr>
          <td class="ctr">${i + 1}</td>
          <td>${esc(r.fabric)}</td>
          <td class="ctr" style="font-weight:700">#${r.rollNo}</td>
          ${confirmed ? '' : `<td class="num">${r.length.toFixed(2)} ${r.unit}</td>`}
          <td class="num" style="font-weight:700">${r.issue.toFixed(2)} ${r.unit}${r.est ? ' (est.)' : ''}</td>
          <td class="num">${r.balance.toFixed(2)} ${r.unit}${r.balance <= 0.001 ? ' — finished' : ''}</td>
          <td class="ctr">${r.lines.join(', ') || '—'}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td colspan="${confirmed ? 3 : 4}" class="num">TOTAL — ${rollRows.length} roll${rollRows.length !== 1 ? 's' : ''}</td>
        <td class="num">${totalIssue.toFixed(2)} ${rollUnit}</td>
        <td class="num">${totalBalance.toFixed(2)} ${rollUnit}</td>
        <td></td>
      </tr></tfoot>
    </table>`

  const bodyHtml = `
    <div class="section-title">Cutting Lines</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Style</th><th>Fabric</th><th>Colour</th>
        <th class="ctr">Gender</th><th class="ctr">Std</th>
        <th class="num">Qty (pcs)</th><th class="num">Fabric used</th>
      </tr></thead>
      <tbody>
        ${doc.items.map((it, i) => `<tr>
          <td class="ctr">${lineNos[i]}</td>
          <td style="font-weight:600">${esc(it.styleName)}${it.fabricRole ? ` <span style="font-weight:400">(${roleLabel[it.fabricRole] ?? esc(it.fabricRole)})</span>` : ''}</td>
          <td>${esc(it.fabricName)}</td>
          <td>${esc(it.colourName)}</td>
          <td class="ctr">${esc(it.gender)}</td>
          <td class="ctr">${esc(it.standard)}</td>
          <td class="num" style="font-weight:700">${countsPieces(it) ? it.quantity.toLocaleString('en-IN') : '<span style="font-weight:400">″</span>'}</td>
          <td class="num" style="font-weight:700">${Number(it.fabricConsumed).toFixed(2)} ${shortUnit(unitOf(it.fabricId))}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td colspan="6" class="num">TOTAL</td>
        <td class="num">${totalQty.toLocaleString('en-IN')} pcs</td>
        <td class="num">${totalFabric.toFixed(2)}${fabricSuffix}</td>
      </tr></tfoot>
    </table>${rollHtml}`

  const title = `${doc.cuttingNumber} DC`
  return buildHtml({
    title, dcType: 'CUTTING DC', dcNumber: doc.cuttingNumber, logoDataUrl: logo,
    summaryFields: [
      { label: 'Cutting Number', value: esc(doc.cuttingNumber) },
      { label: 'Cutting Date',   value: fmtDate(doc.cuttingDate) },
      { label: 'School',         value: esc(doc.schoolName) },
      { label: 'Status',         value: esc(doc.status) },
      { label: 'Sales Order',    value: esc(doc.schoolOrderNumber || (doc.notes === 'SAMPLES' || !doc.schoolOrderId ? 'SAMPLES' : undefined)) },
      { label: 'Received By',    value: esc(doc.sentToPersonName) },
    ],
    statsHtml: statHtml('Fabric Lines', String(doc.items.length)) + statHtml('Total Pieces', totalQty.toLocaleString('en-IN')) + statHtml('Fabric Consumed', `${totalFabric.toFixed(2)}${fabricSuffix}`),
    bodyHtml,
  })
}

export async function printCuttingDc(doc: CuttingOrder): Promise<void> {
  openPrint(await buildCuttingDcHtml(doc))
}

export async function downloadCuttingDcAsImage(doc: CuttingOrder): Promise<void> {
  await downloadAsImage(doc.cuttingNumber, await buildCuttingDcHtml(doc))
}

// ─── Unit DC ─────────────────────────────────────────────────────────────────

async function buildUnitDcHtml(doc: UnitDc): Promise<string> {
  const logo = await getLogoDataUrl()
  const totalQty = doc.items.reduce((s, i) => s + i.quantity, 0)

  const bodyHtml = `
    <div class="section-title">Garment Lines</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Style</th><th class="ctr">Gender</th><th class="ctr">Standard</th>
        <th class="num">Quantity</th>
      </tr></thead>
      <tbody>
        ${doc.items.map((it, i) => `<tr>
          <td class="ctr">${i + 1}</td>
          <td style="font-weight:600">${esc(it.styleName)}</td>
          <td class="ctr">${esc(it.gender)}</td>
          <td class="ctr">${esc(it.standard)}</td>
          <td class="num" style="font-weight:700">${it.quantity.toLocaleString('en-IN')}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td colspan="4" class="num">TOTAL</td>
        <td class="num">${totalQty.toLocaleString('en-IN')} pcs</td>
      </tr></tfoot>
    </table>`

  const title = `${doc.dcNumber} DC`
  return buildHtml({
    title, dcType: 'UNIT DC', dcNumber: doc.dcNumber, logoDataUrl: logo,
    summaryFields: [
      { label: 'DC Number',      value: esc(doc.dcNumber) },
      { label: 'Delivery Date',  value: fmtDate(doc.deliveryDate) },
      { label: 'Stitching Unit', value: esc(doc.stitchingUnitName) },
      { label: 'School',         value: esc(doc.schoolName) },
      { label: 'Cutting #',      value: esc(doc.cuttingNumber) },
      { label: 'Status',         value: esc(doc.status) },
      { label: 'Received By',    value: esc(doc.sentToPersonName) },
    ],
    statsHtml: statHtml('Lines', String(doc.items.length)) + statHtml('Total Pieces', totalQty.toLocaleString('en-IN')),
    bodyHtml,
  })
}

export async function printUnitDc(doc: UnitDc): Promise<void> {
  openPrint(await buildUnitDcHtml(doc))
}

export async function downloadUnitDcAsImage(doc: UnitDc): Promise<void> {
  await downloadAsImage(doc.dcNumber, await buildUnitDcHtml(doc))
}

// ─── Accessory DC ────────────────────────────────────────────────────────────

/** Sales order lines (style / std / size / qty) shown under the accessory lines. Best effort: print still works if it fails. */
async function salesOrderLinesHtml(orderId?: string): Promise<string> {
  if (!orderId) return ''
  let items: SchoolOrderItemResponse[] = []
  try { items = (await schoolOrdersApi.getById(orderId)).items ?? [] } catch { return '' }
  if (items.length === 0) return ''
  // One line per style (and gender / std): the size-wise lines are added together.
  const grouped = new Map<string, { styleName: string; gender: string; standard: string; quantity: number }>()
  items.forEach(it => {
    const key = [it.styleName, it.gender, it.standard].join('|')
    const line = grouped.get(key)
    if (line) line.quantity += Number(it.quantity)
    else grouped.set(key, { styleName: it.styleName, gender: it.gender, standard: it.standard, quantity: Number(it.quantity) })
  })
  const lines = [...grouped.values()]
  const total = lines.reduce((sum, l) => sum + l.quantity, 0)
  return `
    <div class="section-title">Sales Order Details</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Style</th>
        <th>Gender</th>
        <th class="ctr">Std</th>
        <th class="num">Qty</th>
      </tr></thead>
      <tbody>
        ${lines.map((it, i) => `<tr>
          <td class="ctr">${i + 1}</td>
          <td style="font-weight:600">${esc(it.styleName)}</td>
          <td>${esc(it.gender)}</td>
          <td class="ctr">${esc(it.standard) || '—'}</td>
          <td class="num" style="font-weight:700">${it.quantity.toLocaleString('en-IN')}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td colspan="4" class="num">TOTAL</td>
        <td class="num">${total.toLocaleString('en-IN')}</td>
      </tr></tfoot>
    </table>`
}

async function buildAccessoryDcHtml(doc: AccessoryDc): Promise<string> {
  const logo = await getLogoDataUrl()
  const orderLinesHtml = await salesOrderLinesHtml(doc.schoolOrderId)
  const totalQty = doc.items.reduce((s, i) => s + Number(i.quantity), 0)
  const totalSuffix = sharedUnitSuffix(doc.items.map(i => i.unitOfMeasure))

  const bodyHtml = `
    <style>.acc-dc tbody td { font-size: 14px; } body.dense .acc-dc tbody td { font-size: 13px; }</style>
    <div class="acc-dc">${orderLinesHtml}
    <div class="section-title"${orderLinesHtml ? ' style="margin-top:14px"' : ''}>Accessory Lines</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Accessory</th>
        <th class="num">Quantity</th>
        <th class="ctr">UOM</th>
      </tr></thead>
      <tbody>
        ${doc.items.map((it, i) => `<tr>
          <td class="ctr">${i + 1}</td>
          <td style="font-weight:600">${esc(it.accessoryName)}</td>
          <td class="num" style="font-weight:700">${Number(it.quantity).toLocaleString('en-IN')} ${shortUnit(it.unitOfMeasure)}</td>
          <td class="ctr">${esc(it.unitOfMeasure)}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td colspan="2" class="num">TOTAL</td>
        <td class="num">${totalQty.toLocaleString('en-IN')}${totalSuffix}</td>
        <td></td>
      </tr></tfoot>
    </table></div>`

  const title = `${doc.dcNumber} DC`
  return buildHtml({
    title, dcType: 'ACCESSORY DC', dcNumber: doc.dcNumber, logoDataUrl: logo,
    summaryFields: [
      { label: 'DC Number',      value: esc(doc.dcNumber) },
      { label: 'Delivery Date',  value: fmtDate(doc.deliveryDate) },
      { label: 'Stitching Unit', value: esc(doc.stitchingUnitName) },
      { label: 'School',         value: esc(doc.schoolName) },
      { label: 'Sales Order',    value: esc(doc.schoolOrderNumber) },
      { label: 'Status',         value: esc(doc.status) },
      { label: 'Received By',    value: esc(doc.sentToPersonName) },
    ],
    statsHtml: statHtml('No. of Items', String(doc.items.length), true) + statHtml('Total Qty', `${totalQty.toLocaleString('en-IN')}${totalSuffix}`, true),
    bodyHtml,
  })
}

export async function printAccessoryDc(doc: AccessoryDc): Promise<void> {
  openPrint(await buildAccessoryDcHtml(doc))
}

export async function downloadAccessoryDcAsImage(doc: AccessoryDc): Promise<void> {
  await downloadAsImage(doc.dcNumber, await buildAccessoryDcHtml(doc))
}

// ─── Stitching (KajaButton) DC ───────────────────────────────────────────────

async function buildStitchingDcHtml(doc: StitchingDc): Promise<string> {
  const logo = await getLogoDataUrl()
  const totalQty  = doc.items.reduce((s, i) => s + i.quantity, 0)
  const totalKaja = doc.kajaConsumption.reduce((s, k) => s + Number(k.quantity), 0)
  const kajaSuffix = sharedUnitSuffix(doc.kajaConsumption.map(k => k.unitOfMeasure))

  const kajaHtml = doc.kajaConsumption.length > 0 ? `
    <div class="section-title">Kaja / Hook &amp; Eye Consumption</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Accessory</th>
        <th class="num">Quantity</th>
        <th class="ctr">UOM</th>
      </tr></thead>
      <tbody>
        ${doc.kajaConsumption.map((k, i) => `<tr>
          <td class="ctr">${i + 1}</td>
          <td style="font-weight:600">${esc(k.accessoryName)}</td>
          <td class="num" style="font-weight:700">${Number(k.quantity).toLocaleString('en-IN')} ${shortUnit(k.unitOfMeasure)}</td>
          <td class="ctr">${esc(k.unitOfMeasure)}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td colspan="2" class="num">TOTAL</td>
        <td class="num">${totalKaja.toLocaleString('en-IN')}${kajaSuffix}</td>
        <td></td>
      </tr></tfoot>
    </table>` : ''

  const bodyHtml = `
    <div class="section-title">Garment Lines</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Style</th><th class="ctr">Gender</th><th class="ctr">Standard</th>
        <th class="num">Quantity</th>
      </tr></thead>
      <tbody>
        ${doc.items.map((it, i) => `<tr>
          <td class="ctr">${i + 1}</td>
          <td style="font-weight:600">${esc(it.styleName)}</td>
          <td class="ctr">${esc(it.gender)}</td>
          <td class="ctr">${esc(it.standard)}</td>
          <td class="num" style="font-weight:700">${it.quantity.toLocaleString('en-IN')}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td colspan="4" class="num">TOTAL</td>
        <td class="num">${totalQty.toLocaleString('en-IN')} pcs</td>
      </tr></tfoot>
    </table>
    ${kajaHtml}`

  const title = `${doc.dcNumber} DC`
  return buildHtml({
    title, dcType: 'STITCHING DC', dcNumber: doc.dcNumber, logoDataUrl: logo,
    summaryFields: [
      { label: 'DC Number',      value: esc(doc.dcNumber) },
      { label: 'Delivery Date',  value: fmtDate(doc.deliveryDate) },
      { label: 'Stitching Unit', value: esc(doc.stitchingUnitName) },
      { label: 'Cutting Order',  value: esc(doc.cuttingOrderNumber) },
      { label: 'School',         value: esc(doc.schoolName) },
      { label: 'Status',         value: esc(doc.status) },
      { label: 'Sales Order',    value: esc(doc.schoolOrderNumber) },
      { label: 'Received By',    value: esc(doc.sentToPersonName) },
    ],
    statsHtml: statHtml('Garment Lines', String(doc.items.length)) + statHtml('Total Pieces', totalQty.toLocaleString('en-IN')) + statHtml('Kaja Lines', String(doc.kajaConsumption.length)),
    bodyHtml,
  })
}

export async function printStitchingDc(doc: StitchingDc): Promise<void> {
  openPrint(await buildStitchingDcHtml(doc))
}

export async function downloadStitchingDcAsImage(doc: StitchingDc): Promise<void> {
  await downloadAsImage(doc.dcNumber, await buildStitchingDcHtml(doc))
}

// ─── Ironing DC ──────────────────────────────────────────────────────────────

async function buildIroningDcHtml(doc: IroningDc): Promise<string> {
  const logo = await getLogoDataUrl()
  const totalQty = doc.items.reduce((s, i) => s + i.quantity, 0)

  const bodyHtml = `
    <div class="section-title">Garment Lines</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Style</th><th class="ctr">Gender</th><th class="ctr">Standard</th>
        <th class="num">Quantity</th>
      </tr></thead>
      <tbody>
        ${doc.items.map((it, i) => `<tr>
          <td class="ctr">${i + 1}</td>
          <td style="font-weight:600">${esc(it.styleName)}</td>
          <td class="ctr">${esc(it.gender)}</td>
          <td class="ctr">${esc(it.standard)}</td>
          <td class="num" style="font-weight:700">${it.quantity.toLocaleString('en-IN')}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td colspan="4" class="num">TOTAL</td>
        <td class="num">${totalQty.toLocaleString('en-IN')} pcs</td>
      </tr></tfoot>
    </table>`

  const title = `${doc.dcNumber} DC`
  return buildHtml({
    title, dcType: 'IRONING DC', dcNumber: doc.dcNumber, logoDataUrl: logo,
    summaryFields: [
      { label: 'DC Number',      value: esc(doc.dcNumber) },
      { label: 'Ironing Date',   value: fmtDate(doc.deliveryDate) },
      { label: 'Stitching Unit', value: esc(doc.stitchingUnitName) },
      { label: 'School',         value: esc(doc.schoolName) },
      { label: 'Sales Order',    value: esc(doc.schoolOrderNumber) },
      { label: 'Status',         value: esc(doc.status) },
      { label: 'Received By',    value: esc(doc.sentToPersonName) },
    ],
    statsHtml: statHtml('Lines', String(doc.items.length)) + statHtml('Total Pieces', totalQty.toLocaleString('en-IN')),
    bodyHtml,
  })
}

export async function printIroningDc(doc: IroningDc): Promise<void> {
  openPrint(await buildIroningDcHtml(doc))
}

export async function downloadIroningDcAsImage(doc: IroningDc): Promise<void> {
  await downloadAsImage(doc.dcNumber, await buildIroningDcHtml(doc))
}

// ─── Process DC (Power Table / Fusing / Patti Ironing) ───────────────────────

async function buildProcessDcHtml(doc: ProcessDc): Promise<string> {
  const logo = await getLogoDataUrl()
  const totalQty = doc.items.reduce((s, i) => s + i.quantity, 0)
  const label = (PROCESS_TYPES.find(p => p.type === doc.processType) ?? processTypeBySlug('power-table'))!.label

  const bodyHtml = `
    <div class="section-title">Garment Lines</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Style</th><th class="ctr">Gender</th><th class="ctr">Standard</th>
        <th class="num">Quantity</th>
      </tr></thead>
      <tbody>
        ${doc.items.map((it, i) => `<tr>
          <td class="ctr">${i + 1}</td>
          <td style="font-weight:600">${esc(it.styleName)}</td>
          <td class="ctr">${esc(it.gender)}</td>
          <td class="ctr">${esc(it.standard)}</td>
          <td class="num" style="font-weight:700">${it.quantity.toLocaleString('en-IN')}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td colspan="4" class="num">TOTAL</td>
        <td class="num">${totalQty.toLocaleString('en-IN')} pcs</td>
      </tr></tfoot>
    </table>`

  return buildHtml({
    title: `${doc.dcNumber} DC`, dcType: `${label.toUpperCase()} DC`, dcNumber: doc.dcNumber, logoDataUrl: logo,
    summaryFields: [
      { label: 'DC Number',   value: esc(doc.dcNumber) },
      { label: 'Date',        value: fmtDate(doc.deliveryDate) },
      { label: 'School',      value: esc(doc.schoolName) },
      { label: 'Sales Order', value: esc(doc.schoolOrderNumber) },
      { label: 'Status',      value: esc(doc.status) },
      { label: 'Received By', value: esc(doc.sentToPersonName) },
    ],
    statsHtml: statHtml('Lines', String(doc.items.length)) + statHtml('Total Pieces', totalQty.toLocaleString('en-IN')),
    bodyHtml,
  })
}

export async function printProcessDc(doc: ProcessDc): Promise<void> {
  openPrint(await buildProcessDcHtml(doc))
}

export async function downloadProcessDcAsImage(doc: ProcessDc): Promise<void> {
  await downloadAsImage(doc.dcNumber, await buildProcessDcHtml(doc))
}

// ─── Checking DC ─────────────────────────────────────────────────────────────

async function buildCheckingDcHtml(doc: CheckingDc): Promise<string> {
  const logo = await getLogoDataUrl()
  const totalQty = doc.items.reduce((s, i) => s + i.quantity, 0)

  const bodyHtml = `
    <div class="section-title">Garment Lines</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Style</th><th class="ctr">Gender</th><th class="ctr">Standard</th>
        <th class="num">Quantity</th>
      </tr></thead>
      <tbody>
        ${doc.items.map((it, i) => `<tr>
          <td class="ctr">${i + 1}</td>
          <td style="font-weight:600">${esc(it.styleName)}</td>
          <td class="ctr">${esc(it.gender)}</td>
          <td class="ctr">${esc(it.standard)}</td>
          <td class="num" style="font-weight:700">${it.quantity.toLocaleString('en-IN')}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td colspan="4" class="num">TOTAL</td>
        <td class="num">${totalQty.toLocaleString('en-IN')} pcs</td>
      </tr></tfoot>
    </table>`

  const title = `${doc.dcNumber} DC`
  return buildHtml({
    title, dcType: 'CHECKING DC', dcNumber: doc.dcNumber, logoDataUrl: logo,
    summaryFields: [
      { label: 'DC Number',      value: esc(doc.dcNumber) },
      { label: 'Check Date',     value: fmtDate(doc.checkDate) },
      { label: 'Stitching Unit', value: esc(doc.stitchingUnitName) },
      { label: 'School',         value: esc(doc.schoolName) },
      { label: 'Sales Order',    value: esc(doc.schoolOrderNumber) },
      { label: 'Status',         value: esc(doc.status) },
      { label: 'Received By',    value: esc(doc.sentToPersonName) },
    ],
    statsHtml: statHtml('Lines', String(doc.items.length)) + statHtml('Total Pieces', totalQty.toLocaleString('en-IN')),
    bodyHtml,
  })
}

export async function printCheckingDc(doc: CheckingDc): Promise<void> {
  openPrint(await buildCheckingDcHtml(doc))
}

export async function downloadCheckingDcAsImage(doc: CheckingDc): Promise<void> {
  await downloadAsImage(doc.dcNumber, await buildCheckingDcHtml(doc))
}

// ─── Stage GRN ───────────────────────────────────────────────────────────────

async function buildStageGrnHtml(doc: StageGrn): Promise<string> {
  const logo = await getLogoDataUrl()
  const fmt = (n: number) => n.toLocaleString('en-IN')

  const itemRows = doc.items.map((it, i) => `<tr>
    <td class="ctr">${i + 1}</td>
    <td style="font-weight:600">${esc(it.styleName)}</td>
    <td class="ctr">${esc(it.gender)}</td>
    <td class="ctr">${esc(it.standard)}</td>
    <td class="num">${fmt(it.sentQty)}</td>
    <td class="num" style="font-weight:700">${fmt(it.receivedQty)}</td>
    <td class="num">${fmt(it.rejectedQty)}</td>
    <td class="num" style="font-weight:700">${fmt(it.pendingQty)}</td>
  </tr>`).join('')

  const receiptRows = doc.items.flatMap(it => it.receipts.map(r => ({ it, r })))
    .sort((a, b) => a.r.receivedDate.localeCompare(b.r.receivedDate))
    .map(({ it, r }, i) => `<tr>
      <td class="ctr">${i + 1}</td>
      <td class="ctr">${fmtDate(r.receivedDate)}</td>
      <td>${esc(`${it.styleName} · ${it.gender} · ${it.standard}`)}</td>
      <td class="num">${fmt(r.receivedQty)}</td>
      <td class="num">${fmt(r.rejectedQty)}</td>
      <td>${esc(r.notes ?? '')}</td>
    </tr>`).join('')

  const bodyHtml = `
    <div class="section-title">Items</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Style</th><th class="ctr">Gender</th><th class="ctr">Standard</th>
        <th class="num">Sent</th><th class="num">Received</th><th class="num">Rejected</th><th class="num">Pending</th>
      </tr></thead>
      <tbody>${itemRows}</tbody>
      <tfoot><tr>
        <td colspan="4" class="num">TOTAL</td>
        <td class="num">${fmt(doc.totalSent)}</td>
        <td class="num">${fmt(doc.totalReceived)}</td>
        <td class="num">${fmt(doc.totalRejected)}</td>
        <td class="num">${fmt(doc.totalPending)}</td>
      </tr></tfoot>
    </table>
    <div class="section-title" style="margin-top:18px">Receipt History</div>
    ${receiptRows ? `<table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th><th class="ctr">Date</th><th>Item</th>
        <th class="num">Received</th><th class="num">Rejected</th><th>Notes</th>
      </tr></thead>
      <tbody>${receiptRows}</tbody>
    </table>` : '<div style="font-size:12.5px;color:#666">No receipts recorded yet.</div>'}`

  return buildHtml({
    title: `${doc.grnNumber} GRN`, dcType: 'STAGE GRN', dcNumber: doc.grnNumber, logoDataUrl: logo,
    summaryFields: [
      { label: 'GRN Number',  value: esc(doc.grnNumber) },
      { label: 'GRN Date',    value: fmtDate(doc.receivedDate) },
      { label: 'Source',      value: esc(`${doc.sourceLabel || doc.sourceType} ${doc.sourceDcNumber ?? ''}`.trim()) },
      { label: 'School',      value: esc(doc.schoolName) },
      { label: 'Sales Order', value: esc(doc.schoolOrderNumber) },
      { label: 'Status',      value: esc(doc.status) },
    ],
    statsHtml: statHtml('Sent', fmt(doc.totalSent)) + statHtml('Received', fmt(doc.totalReceived)) +
               statHtml('Rejected', fmt(doc.totalRejected)) + statHtml('Pending', fmt(doc.totalPending)),
    bodyHtml,
  })
}

export async function printStageGrn(doc: StageGrn): Promise<void> {
  openPrint(await buildStageGrnHtml(doc))
}

export async function downloadStageGrnAsImage(doc: StageGrn): Promise<void> {
  await downloadAsImage(doc.grnNumber, await buildStageGrnHtml(doc))
}

// ─── Dispatch DC ─────────────────────────────────────────────────────────────

interface DispatchDocForPrint {
  dispatchNumber: string
  schoolName: string
  dispatchDate: string
  deliveryMode: string
  vehicleNumber?: string
  driverName?: string
  lrNumber?: string
  parcelService?: string
  bundleCount?: number
  deliveryAddress?: string
  status: string
  items: { styleName: string; schoolOrderNumber?: string; gender: string; standard: string; quantity: number }[]
}

async function buildDispatchDcHtml(doc: DispatchDocForPrint): Promise<string> {
  const logo = await getLogoDataUrl()
  const totalQty = doc.items.reduce((s, i) => s + i.quantity, 0)

  const isParcel = doc.deliveryMode === 'PARCEL'
  const deliveryLine = isParcel
    ? `LR No: ${esc(doc.lrNumber)} · Service: ${esc(doc.parcelService)}`
    : `Vehicle: ${esc(doc.vehicleNumber)} · Driver: ${esc(doc.driverName)}`

  const summaryFields: { label: string; value: string }[] = [
    { label: 'Dispatch No',    value: esc(doc.dispatchNumber) },
    { label: 'Dispatch Date',  value: fmtDate(doc.dispatchDate) },
    { label: 'School',         value: esc(doc.schoolName) },
    { label: 'Delivery Mode',  value: isParcel ? 'Parcel / Courier' : 'Direct Delivery' },
    { label: isParcel ? 'Parcel Details' : 'Vehicle / Driver', value: deliveryLine },
    { label: 'Status',         value: esc(doc.status) },
  ]
  if (doc.bundleCount != null) summaryFields.push({ label: 'No. of Bundles', value: String(doc.bundleCount) })
  if (doc.deliveryAddress) summaryFields.push({ label: 'Delivery Address', value: esc(doc.deliveryAddress) })

  const itemRows = doc.items.map((item, i) => `
    <tr>
      <td class="ctr">${i + 1}</td>
      <td>${esc(item.styleName)}</td>
      <td class="ctr">${esc(item.schoolOrderNumber ?? '—')}</td>
      <td class="ctr">${esc(item.gender)}</td>
      <td class="ctr">${esc(item.standard)}</td>
      <td class="num">${item.quantity.toLocaleString()}</td>
    </tr>`).join('')

  const bodyHtml = `
    <div class="section-title">Dispatch Items</div>
    <table>
      <thead><tr>
        <th class="ctr" style="width:32px">#</th>
        <th>Style</th><th class="ctr">School Order</th><th class="ctr">Gender</th>
        <th class="ctr">Standard</th><th class="num">Qty</th>
      </tr></thead>
      <tbody>${itemRows}</tbody>
      <tfoot><tr>
        <td colspan="5" class="num">TOTAL PIECES</td>
        <td class="num">${totalQty.toLocaleString()}</td>
      </tr></tfoot>
    </table>`

  return buildHtml({
    title: `${doc.dispatchNumber} Dispatch DC`,
    dcType: 'DISPATCH DC',
    dcNumber: doc.dispatchNumber,
    logoDataUrl: logo,
    summaryFields,
    statsHtml: statHtml('Total Pieces', String(totalQty)) +
               (doc.bundleCount != null ? statHtml('Bundles', String(doc.bundleCount)) : ''),
    bodyHtml,
  })
}

export async function printDispatchDc(doc: DispatchDocForPrint): Promise<void> {
  openPrint(await buildDispatchDcHtml(doc))
}

export async function downloadDispatchDcAsImage(doc: DispatchDocForPrint): Promise<void> {
  await downloadAsImage(doc.dispatchNumber, await buildDispatchDcHtml(doc))
}

// ─── Packing DC ──────────────────────────────────────────────────────────────

interface PackingDocForPrint {
  packingNumber: string
  schoolName: string
  packingDate: string
  status: string
  schoolOrderNumber?: string
  orderListLabel?: string
  manualOrderRef?: string
  items: { styleName: string; gender: string; standard: string; orderedQuantity?: number; quantity: number; balanceQuantity?: number }[]
}

async function buildPackingDcHtml(doc: PackingDocForPrint): Promise<string> {
  const logo = await getLogoDataUrl()
  const totalPacked = doc.items.reduce((s, i) => s + i.quantity, 0)
  const hasOrderData = doc.items.some(i => i.orderedQuantity != null)

  const summaryFields: { label: string; value: string }[] = [
    { label: 'Packing No',   value: esc(doc.packingNumber) },
    { label: 'Packing Date', value: fmtDate(doc.packingDate) },
    { label: 'School',       value: esc(doc.schoolName) },
    { label: 'Status',       value: doc.status === 'OPEN_FOR_PACKING' ? 'Open for Packing' : esc(doc.status) },
  ]
  if (doc.schoolOrderNumber) summaryFields.push({ label: 'School Order', value: esc(doc.schoolOrderNumber) })
  if (doc.orderListLabel)    summaryFields.push({ label: 'Order List',   value: esc(doc.orderListLabel) })
  if (doc.manualOrderRef)    summaryFields.push({ label: 'Manual Ref',   value: esc(doc.manualOrderRef) })

  const itemRows = doc.items.map((item, i) => `
    <tr>
      <td class="ctr">${i + 1}</td>
      <td>${esc(item.styleName)}</td>
      <td class="ctr">${esc(item.gender)}</td>
      <td class="ctr">${esc(item.standard)}</td>
      ${hasOrderData ? `<td class="num">${item.orderedQuantity ?? '—'}</td>` : ''}
      <td class="num">${item.quantity.toLocaleString()}</td>
      ${hasOrderData ? `<td class="num">${item.balanceQuantity ?? '—'}</td>` : ''}
    </tr>`).join('')

  const headerCols = hasOrderData
    ? '<th class="ctr" style="width:32px">#</th><th>Style</th><th class="ctr">Gender</th><th class="ctr">Standard</th><th class="num">Ordered</th><th class="num">Packed</th><th class="num">Balance</th>'
    : '<th class="ctr" style="width:32px">#</th><th>Style</th><th class="ctr">Gender</th><th class="ctr">Standard</th><th class="num">Packed</th>'
  const footerColspan = hasOrderData ? 4 : 3

  const bodyHtml = `
    <div class="section-title">Packing Items</div>
    <table>
      <thead><tr>${headerCols}</tr></thead>
      <tbody>${itemRows}</tbody>
      <tfoot><tr>
        <td colspan="${footerColspan}" class="num">TOTAL PACKED</td>
        ${hasOrderData ? `<td class="num">${doc.items.reduce((s, i) => s + (i.orderedQuantity ?? 0), 0).toLocaleString()}</td>` : ''}
        <td class="num">${totalPacked.toLocaleString()}</td>
        ${hasOrderData ? `<td class="num">${doc.items.reduce((s, i) => s + (i.balanceQuantity ?? 0), 0).toLocaleString()}</td>` : ''}
      </tr></tfoot>
    </table>`

  return buildHtml({
    title: `${doc.packingNumber} Packing DC`,
    dcType: 'PACKING DC',
    dcNumber: doc.packingNumber,
    logoDataUrl: logo,
    summaryFields,
    statsHtml: statHtml('Packed', String(totalPacked)) +
               (hasOrderData ? statHtml('Balance', String(doc.items.reduce((s, i) => s + (i.balanceQuantity ?? 0), 0))) : ''),
    bodyHtml,
  })
}

export async function printPackingDc(doc: PackingDocForPrint): Promise<void> {
  openPrint(await buildPackingDcHtml(doc))
}

export async function downloadPackingDcAsImage(doc: PackingDocForPrint): Promise<void> {
  await downloadAsImage(doc.packingNumber, await buildPackingDcHtml(doc))
}
