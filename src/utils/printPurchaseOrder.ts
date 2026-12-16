import type { PoDetail } from '../api/purchaseOrders'
import { LETTERHEAD_CSS, buildLetterhead, getLogoDataUrl, fmtDate, dash, openPrintWindow } from './printLayout'
import { shortUnit, sharedUnitSuffix } from './units'
import { downloadAsImage } from './downloadAsImage'

// ── Signature row builder ────────────────────────────────────────────────────
const SIG_ROLES = [
  { role: 'PREPARED_BY',   label: 'Prepared by'   },
  { role: 'CHECKED_BY',    label: 'Checked by'    },
  { role: 'AUTHORISED_BY', label: 'Authorised by' },
]

function fmtSigDate(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function buildSigRow(po: PoDetail): string {
  const sigs = po.signatures ?? []
  const sigMap = Object.fromEntries(sigs.map(s => [s.role, s]))

  const boxes = SIG_ROLES.map(({ role, label }) => {
    const sig = sigMap[role]
    return `
    <div class="sig">
      <div class="sig-role">${label}</div>
      ${sig
        ? `<img class="sig-img" src="${sig.signatureImage}" alt="signature" />
           <div class="sig-rule"></div>
           <div class="sig-name">${sig.signerName}</div>
           <div class="sig-date">${fmtSigDate(sig.signedAt)}</div>`
        : `<div class="sig-space"></div>
           <div class="sig-rule"></div>
           <div class="sig-lbl">Signature &amp; Date</div>`}
    </div>`
  }).join('')

  return `<div class="sig-row">${boxes}</div>`
}

/** Generate a complete, self-contained A4 HTML document for the PO */
function buildPoHtml(po: PoDetail, logoDataUrl: string): string {
  const isAcc = po.poKind === 'ACCESSORY'
  const nItems = Math.max(po.items.length, 1)
  // Row density: the more lines, the tighter the rows, so terms + signatures always stay on the sheet
  const accRowH = nItems <= 2 ? 44 : nItems <= 6 ? 34 : nItems <= 12 ? 28 : 24
  const accPadV = nItems <= 6 ? 6 : nItems <= 12 ? 4 : 2
  const accFont = nItems <= 8 ? 13 : nItems <= 12 ? 12 : 11
  const dense = nItems > 8
  const totalOrdered = po.items.reduce((s, i) => s + i.orderedQuantity, 0)

  const fmtN = (n: number) => n.toLocaleString('en-IN')

  const totalQtyText = `${fmtN(totalOrdered)}${sharedUnitSuffix(po.items.map(i => i.unitOfMeasure))}`

  const itemRows = isAcc
    ? po.items.map((item, idx) => `
    <tr class="item-row">
      <td style="text-align:center">${idx + 1}</td>
      <td>${dash(item.accessoryType)}</td>
      <td>
        <strong>${item.accessoryName ?? ''}</strong>
        <div class="sku">${dash(item.accessoryCode)}</div>
      </td>
      <td style="text-align:center">${dash(item.unitOfMeasure)}</td>
      <td style="text-align:right">${fmtN(item.orderedQuantity)} ${shortUnit(item.unitOfMeasure)}</td>
      <td style="text-align:right">₹${item.unitPrice.toFixed(2)}</td>
    </tr>
  `).join('')
    : po.items.map((item, idx) => `
    <tr class="item-row">
      <td style="text-align:center">${idx + 1}</td>
      <td>${dash(item.fabricType)}</td>
      <td><strong>${item.fabricName ?? ''}</strong></td>
      <td>${dash(item.colourName)}</td>
      <td style="text-align:center">${item.widthInches != null ? item.widthInches : '—'}</td>
      <td style="text-align:center">${item.weightGsm != null ? item.weightGsm : '—'}</td>
      <td style="text-align:right">${fmtN(item.orderedQuantity)} ${shortUnit(item.unitOfMeasure)}</td>
      <td style="text-align:right">₹${item.unitPrice.toFixed(2)}</td>
    </tr>
  `).join('')

  const itemsTable = isAcc
    ? `<table class="items-tbl acc-items">
    <colgroup>
      <col><col><col><col><col><col>
    </colgroup>
    <thead>
      <tr>
        <th>Sr. No.</th>
        <th>Accessory Type</th>
        <th>Accessory Name / Code</th>
        <th>UOM</th>
        <th>Quantity</th>
        <th>Unit Price (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${itemRows}
      <tr class="total-row">
        <td colspan="4" style="text-align:right">Total Quantity</td>
        <td style="text-align:right">${totalQtyText}</td>
        <td></td>
      </tr>
    </tbody>
  </table>`
    : `<table class="items-tbl">
    <thead>
      <tr>
        <th style="width:40px">Sr. No.</th>
        <th>Item Description</th>
        <th>Fabric Name</th>
        <th>Colour / Shade</th>
        <th style="width:78px">Width (inch)</th>
        <th style="width:56px">GSM</th>
        <th>Quantity</th>
        <th>Unit Price (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${itemRows}
      <tr class="total-row">
        <td colspan="6" style="text-align:right">Total Quantity</td>
        <td style="text-align:right">${totalQtyText}</td>
        <td></td>
      </tr>
    </tbody>
  </table>`

  const termsHtml = isAcc
    ? ''
    : `<div class="col">
        <ol>
          <li>Shade and quality of fabric must be approved before starting bulk production.</li>
          <li>Goods are subject to inspection at our premises upon receipt.</li>
          <li>Delivery must be completed on or before the required delivery date.</li>
        </ol>
      </div>
      <div class="col">
        <ol start="4">
          <li>Defective or rejected material must be replaced at the supplier’s cost.</li>
          <li>Invoice and delivery challan must quote this P.O. number.</li>
        </ol>
      </div>`

  const deliveryDate = po.expectedDeliveryDate
    ? `On or before ${fmtDate(po.expectedDeliveryDate)}`
    : '—'

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title></title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      font-size: 12.5px;
      color: #111;
      background: #fff;
      padding: 8mm;
    }
    table { border-collapse: collapse; width: 100%; }
    td, th { vertical-align: middle; }

    .sheet {
      min-height: 281mm;
      display: flex;
      flex-direction: column;
    }

${LETTERHEAD_CSS}
    .items-tbl { margin-bottom: 8px; font-size: 12.5px; flex-shrink: 0; }
    .items-tbl th {
      border: 1px solid #999; padding: 6px 6px; font-weight: 700;
      background: #c8e6c9; text-align: left; font-size: 11.5px;
    }
    .items-tbl td { border: 1px solid #bbb; padding: 6px 6px; font-weight: 600; }
    .item-row td { height: 30px; padding: 5px 8px; font-size: 13px; }
    .sku { font-size: 11px; color: #555; margin-top: 2px; }
    .total-row td { font-weight: 700; background: #f5f5f5; padding: 7px 8px; font-size: 12.5px; }

    .acc-sheet .acc-items { table-layout: fixed; width: 100%; }
    .acc-sheet .acc-items col { width: 14.2857%; }
    .acc-sheet .acc-items th,
    .acc-sheet .acc-items td {
      width: 14.2857%;
      padding: 6px 8px;
      word-wrap: break-word;
      overflow-wrap: anywhere;
    }
    .acc-sheet .acc-items th { text-align: center; }
    .acc-sheet .acc-items .item-row td { height: ${accRowH}px; padding: ${accPadV}px 8px; font-size: ${accFont}px; line-height: 1.2; }
    .acc-sheet .acc-items .sku { margin-top: ${dense ? 1 : 4}px; font-size: ${dense ? 9.5 : 11}px; }
    .acc-sheet .acc-items th { padding: ${dense ? 4 : 6}px 8px; }
    .acc-sheet .info-tbl td { padding: ${dense ? 4 : 6}px 12px; ${dense ? 'font-size: 11.5px;' : ''} }
    .acc-sheet .sig-space { height: ${dense ? 36 : 44}px; }
    .acc-sheet .sig-img { height: ${dense ? 36 : 44}px; }
    .acc-sheet .meta-line { padding: ${dense ? 2 : 3}px 0; }

    .info-tbl { margin-bottom: 8px; font-size: 12.5px; flex-shrink: 0; }
    .info-tbl td { border: 1px solid #bbb; padding: 6px 10px; font-weight: 600; }
    .info-lbl { font-weight: 700; background: #f5f5f5; width: 210px; }

    .swatch {
      border: 2px dashed #888;
      flex: 0 0 160px;
      height: 160px;
      margin-top: 14px;
      margin-bottom: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #777;
      font-size: 12.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
    }

    .terms-box {
      position: relative;
      border: 1px solid #7eb6d9;
      padding: 16px 10px 10px;
      margin-top: 12px;
      flex-shrink: 0;
      color: #163a66;
    }
    .terms-tab {
      position: absolute;
      top: -11px;
      left: 0;
      background: #1b7a3d;
      color: #fff;
      font-size: 12px;
      font-weight: 800;
      padding: 3px 22px 3px 12px;
      clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 100%, 0 100%);
    }
    .terms-cols {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0;
    }
    .terms-cols .col { padding: 4px 12px 0; }
    .terms-cols .col + .col { border-left: 1px solid #7eb6d9; }
    .terms-cols ol {
      margin: 0;
      padding-left: 18px;
      font-size: 11.5px;
      line-height: 1.45;
    }
    .terms-cols li { margin-bottom: 4px; }

    .info-tbl, .swatch, .terms-box { break-inside: avoid; page-break-inside: avoid; }
    .sig-row {
      display: flex;
      border: 1px solid #7eb6d9;
      flex-shrink: 0;
      margin-top: auto;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .sig {
      flex: 1;
      padding: 8px 12px 10px;
      font-size: 12px;
      color: #163a66;
    }
    .sig + .sig { border-left: 1px solid #7eb6d9; }
    .sig-role { font-weight: 800; font-size: 12px; color: #1b5e20; margin-bottom: 4px; }
    .sig-img { height: 52px; max-width: 100%; object-fit: contain; display: block; margin: 2px 0 4px; }
    .sig-space { height: 44px; }
    .sig-rule { border-top: 1.5px solid #2a6aa3; margin-top: 4px; }
    .sig-name { padding-top: 4px; font-size: 12px; font-weight: 700; line-height: 1.3; }
    .sig-date { font-size: 10.5px; color: #64748b; margin-top: 1px; }
    .sig-lbl  { padding-top: 4px; font-size: 11.5px; color: #475569; line-height: 1.35; }

    @media print {
      @page { size: A4 portrait; margin: 8mm; }
      body { padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="sheet${isAcc ? ' acc-sheet' : ''}">
  ${buildLetterhead(logoDataUrl)}

  <div class="title-row"><span class="t-pill">${isAcc ? 'ACCESSORIES PURCHASE ORDER' : 'FABRIC PURCHASE ORDER'}</span></div>

  <div class="meta-wrap">
    <div class="meta-box">
      <div class="meta-line"><span class="meta-lbl">P.O. No :</span><span class="meta-val mono">${po.poNumber}</span></div>
      <div class="meta-line"><span class="meta-lbl">P.O. Date :</span><span class="meta-val">${fmtDate(po.poDate)}</span></div>
    </div>
    <div class="meta-box">
      <div class="meta-line"><span class="meta-lbl">Supplier / Vendor Name :</span><span class="meta-val">${dash(po.purchasePartyName)}</span></div>
      <div class="meta-line"><span class="meta-lbl">Supplier Location :</span><span class="meta-val">${dash(po.purchasePartyAddress)}</span></div>
      <div class="meta-line"><span class="meta-lbl">Supplier GST Number :</span><span class="meta-val">${dash(po.gstNumber)}</span></div>
    </div>
  </div>

  ${itemsTable}

  <table class="info-tbl">
    <tbody>
      <tr>
        <td class="info-lbl">Required Delivery Date</td>
        <td>${deliveryDate}</td>
      </tr>
      <tr>
        <td class="info-lbl">Shipping / Transport Details</td>
        <td>${dash(po.transportDetails || po.shippingAddress)}</td>
      </tr>
      ${isAcc ? '' : `<tr>
        <td class="info-lbl">Special Instructions</td>
        <td>${dash(po.notes)}</td>
      </tr>`}
    </tbody>
  </table>

  ${isAcc ? '' : '<div class="swatch">FABRIC SAMPLE / SWATCH — Attach fabric swatch here</div>'}

  ${isAcc ? '' : `<div class="terms-box">
    <div class="terms-tab">Terms &amp; Conditions</div>
    <div class="terms-cols">
      ${termsHtml}
    </div>
  </div>`}

  ${buildSigRow(po)}
  </div>

  <script>
    window.onload = function () {
      document.title = '${po.poNumber} PO';
      setTimeout(function () { window.print(); }, 300);
    };
    window.onafterprint = function () { window.close(); };
  </script>
</body>
</html>`
}

/**
 * Opens a self-contained print window for the given PO.
 * Works in both browser and Electron without any dependency on the app's CSS or DOM.
 */
export async function printPurchaseOrder(po: PoDetail): Promise<void> {
  const logoDataUrl = await getLogoDataUrl()
  const html = buildPoHtml(po, logoDataUrl)

  openPrintWindow(html)
}

export async function downloadPoAsImage(po: PoDetail): Promise<void> {
  const logo = await getLogoDataUrl()
  const html = buildPoHtml(po, logo)
  await downloadAsImage(po.poNumber, html)
}
