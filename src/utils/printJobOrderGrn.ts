import type { JobOrderGrnDetail } from '../api/jobOrderGrns'
import { downloadAsImage } from './downloadAsImage'
import {
  buildDocumentHtml, buildSignatureRow, dash, esc, fmtDate, getLogoDataUrl, inr, openPrintWindow,
} from './printLayout'
import { shortUnit } from './units'

const fmtN = (n: number) => Number(n).toLocaleString('en-IN')

/** Fusing GRN: the new fabric received as free metres (no roll numbers). */
function buildFusedItemsHtml(grn: JobOrderGrnDetail): string {
  const entries = (grn.outputMeters ?? []).map(m => fmtN(m)).join(' + ')
  const rate = grn.outputRate ?? 0
  return `
  <table class="items-tbl">
    <thead>
      <tr>
        <th>Fabric Received</th>
        <th style="width:90px;text-align:right">Metres</th>
        <th style="width:100px;text-align:right">Job Rate (₹/m)</th>
        <th style="width:110px;text-align:right">Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      <tr class="item-row">
        <td>${esc(`${grn.outputFabricCode ?? ''} ${grn.outputFabricName ?? ''}`.trim())}<br/><span style="font-size:11px">Metres: ${esc(entries)}</span></td>
        <td style="text-align:right">${fmtN(grn.totalQuantity)}</td>
        <td style="text-align:right">${inr(rate)}</td>
        <td style="text-align:right">${inr(grn.totalAmount)}</td>
      </tr>
    </tbody>
    <tfoot>
      <tr class="grand-row">
        <td colspan="3" style="text-align:right">Grand Total</td>
        <td style="text-align:right">${inr(grn.totalAmount)}</td>
      </tr>
    </tfoot>
  </table>`
}

function buildJobOrderGrnHtml(grn: JobOrderGrnDetail, logoDataUrl: string): string {
  const rows = grn.items.map((item, idx) => `
    <tr class="item-row">
      <td style="text-align:center">${idx + 1}</td>
      <td>${esc(item.description)}</td>
      <td style="text-align:right">${fmtN(item.orderedQuantity)} ${esc(shortUnit(item.unitOfMeasure))}</td>
      <td style="text-align:right">${fmtN(item.previouslyReceived)}</td>
      <td style="text-align:right">${fmtN(item.receivedQuantity)}</td>
      <td style="text-align:right">${inr(item.unitPrice)}</td>
      <td style="text-align:right">${inr(item.amount)}</td>
    </tr>`).join('')

  const bill = grn.bill
  const billHtml = bill ? `
  <table class="info-tbl">
    <tbody>
      <tr><td class="info-lbl">Bill No / Date</td><td>${esc(bill.billNo)} &nbsp;/&nbsp; ${fmtDate(bill.billDate)}</td></tr>
      <tr><td class="info-lbl">Taxable / GST</td><td>${inr(bill.taxable)} &nbsp;/&nbsp; ${inr(bill.gst)}</td></tr>
      <tr><td class="info-lbl">Bill Total</td><td><strong>${inr(bill.total)}</strong></td></tr>
    </tbody>
  </table>` : ''

  const bodyHtml = `
  <div class="meta-wrap">
    <div class="meta-box">
      <div class="meta-line"><span class="meta-lbl">GRN No :</span><span class="meta-val mono">${esc(grn.grnNumber)}</span></div>
      <div class="meta-line"><span class="meta-lbl">Received Date :</span><span class="meta-val">${fmtDate(grn.receivedDate)}</span></div>
      <div class="meta-line"><span class="meta-lbl">Job Order No :</span><span class="meta-val mono">${esc(grn.joNumber)}</span></div>
    </div>
    <div class="meta-box">
      <div class="meta-line"><span class="meta-lbl">Party Name :</span><span class="meta-val">${esc(dash(grn.purchasePartyName))}</span></div>
      <div class="meta-line"><span class="meta-lbl">Job Type :</span><span class="meta-val">${esc(grn.jobTypeName)}</span></div>
      <div class="meta-line"><span class="meta-lbl">Vehicle No :</span><span class="meta-val">${esc(dash(grn.vehicleNumber))}</span></div>
    </div>
  </div>

  ${grn.producesFabric ? buildFusedItemsHtml(grn) : `<table class="items-tbl">
    <thead>
      <tr>
        <th style="width:44px">Sr. No.</th>
        <th>Job Description</th>
        <th style="width:96px;text-align:right">Ordered</th>
        <th style="width:90px;text-align:right">Earlier Recd.</th>
        <th style="width:90px;text-align:right">Received</th>
        <th style="width:90px;text-align:right">Unit Price (₹)</th>
        <th style="width:110px;text-align:right">Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
    <tfoot>
      <tr class="total-row">
        <td colspan="4" style="text-align:right">Total Received</td>
        <td style="text-align:right">${fmtN(grn.totalQuantity)}</td>
        <td></td><td></td>
      </tr>
      <tr class="grand-row">
        <td colspan="6" style="text-align:right">Grand Total</td>
        <td style="text-align:right">${inr(grn.totalAmount)}</td>
      </tr>
    </tfoot>
  </table>`}

  ${billHtml}
  <table class="info-tbl">
    <tbody><tr><td class="info-lbl">Notes</td><td>${esc(dash(grn.notes))}</td></tr></tbody>
  </table>

  ${buildSignatureRow(['Received by', 'Checked by', 'Authorised by'])}`

  return buildDocumentHtml({
    logoDataUrl, pageTitle: `${grn.grnNumber} Job Order GRN`, pill: `JOB ORDER GRN - ${grn.jobTypeName.toUpperCase()}`, bodyHtml,
  })
}

export async function printJobOrderGrn(grn: JobOrderGrnDetail): Promise<void> {
  openPrintWindow(buildJobOrderGrnHtml(grn, await getLogoDataUrl()))
}

export async function downloadJobOrderGrnAsImage(grn: JobOrderGrnDetail): Promise<void> {
  await downloadAsImage(grn.grnNumber, buildJobOrderGrnHtml(grn, await getLogoDataUrl()))
}
