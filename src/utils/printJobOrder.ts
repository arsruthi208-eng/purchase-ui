import type { JobOrderDetail } from '../api/jobOrders'
import { downloadAsImage } from './downloadAsImage'
import {
  buildDocumentHtml, buildSignatureRow, dash, esc, fmtDate, getLogoDataUrl, inr, openPrintWindow,
} from './printLayout'
import { shortUnit } from './units'

const fmtN = (n: number) => Number(n).toLocaleString('en-IN')

function buildJobOrderHtml(jo: JobOrderDetail, logoDataUrl: string): string {
  const rows = jo.items.map((item, idx) => `
    <tr class="item-row">
      <td style="text-align:center">${idx + 1}</td>
      <td>${esc(item.description)}</td>
      <td style="text-align:right">${fmtN(item.orderedQuantity)} ${esc(shortUnit(item.unitOfMeasure))}</td>
      <td style="text-align:right">${inr(item.unitPrice)}</td>
      <td style="text-align:right">${inr(item.amount)}</td>
    </tr>`).join('')

  const bodyHtml = `
  <div class="meta-wrap">
    <div class="meta-box">
      <div class="meta-line"><span class="meta-lbl">Job Order No :</span><span class="meta-val mono">${esc(jo.joNumber)}</span></div>
      <div class="meta-line"><span class="meta-lbl">Date :</span><span class="meta-val">${fmtDate(jo.joDate)}</span></div>
      <div class="meta-line"><span class="meta-lbl">Job Type :</span><span class="meta-val">${esc(jo.jobTypeName)}</span></div>
    </div>
    <div class="meta-box">
      <div class="meta-line"><span class="meta-lbl">Party Name :</span><span class="meta-val">${esc(dash(jo.purchasePartyName))}</span></div>
      <div class="meta-line"><span class="meta-lbl">Required By :</span><span class="meta-val">${jo.expectedDeliveryDate ? fmtDate(jo.expectedDeliveryDate) : '—'}</span></div>
    </div>
  </div>

  <table class="items-tbl">
    <thead>
      <tr>
        <th style="width:44px">Sr. No.</th>
        <th>Job Description</th>
        <th style="width:110px;text-align:right">Quantity</th>
        <th style="width:110px;text-align:right">Unit Price (₹)</th>
        <th style="width:120px;text-align:right">Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
    <tfoot>
      <tr class="total-row">
        <td colspan="2" style="text-align:right">Total Quantity</td>
        <td style="text-align:right">${fmtN(jo.totalQuantity)}</td>
        <td></td><td></td>
      </tr>
      <tr class="grand-row">
        <td colspan="4" style="text-align:right">Grand Total</td>
        <td style="text-align:right">${inr(jo.grandTotal)}</td>
      </tr>
    </tfoot>
  </table>

  <table class="info-tbl">
    <tbody>
      <tr><td class="info-lbl">Delivery Address</td><td>${esc(dash(jo.deliveryAddress))}</td></tr>
      <tr><td class="info-lbl">Special Instructions</td><td>${esc(dash(jo.notes))}</td></tr>
    </tbody>
  </table>

  ${buildSignatureRow(['Prepared by', 'Checked by', 'Authorised by'])}`

  return buildDocumentHtml({
    logoDataUrl, pageTitle: `${jo.joNumber} Job Order`, pill: `JOB ORDER - ${jo.jobTypeName.toUpperCase()}`, bodyHtml,
  })
}

export async function printJobOrder(jo: JobOrderDetail): Promise<void> {
  openPrintWindow(buildJobOrderHtml(jo, await getLogoDataUrl()))
}

export async function downloadJobOrderAsImage(jo: JobOrderDetail): Promise<void> {
  await downloadAsImage(jo.joNumber, buildJobOrderHtml(jo, await getLogoDataUrl()))
}
