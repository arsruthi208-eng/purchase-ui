import logoSrc from '../assets/apple-uniformm-logo.png'

export const COMPANY_GST = '33AAGCA5247H1Z6'
export const COMPANY_ADDRESS = `
  3/190-A, Akkarai Negamam II Cross, Konamoolai (Po), Mettupalayam Road, Sathyamangalam,<br>
  Erode Dt., Pincode: 638 402<br>
`;
/** Convert the imported logo asset to a base64 data-URL so it works in isolated print windows */
export async function getLogoDataUrl(): Promise<string> {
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
      } catch {
        resolve(logoSrc as string)
      }
    }
    img.onerror = () => resolve('')
    img.src = logoSrc as string
  })
}

export function fmtDate(iso?: string): string {
  if (!iso) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (m) return `${m[3]}/${m[2]}/${m[1]}`
  return iso
}

export function dash(v?: string | number | null): string {
  if (v === null || v === undefined || v === '') return '—'
  return String(v)
}

/** CSS for the letterhead, title pill and meta box. */
export const LETTERHEAD_CSS = `
    .hdr {
      display: flex;
      align-items: center;
      gap: 14px;
      padding-bottom: 6px;
      flex-shrink: 0;
    }
    .brand { flex: 0 0 auto; }
    .brand-logo { height: 54px; width: auto; object-fit: contain; display: block; }
    .brand-name { font-size: 24px; font-weight: 800; color: #1b5e20; letter-spacing: -0.3px; }
    .brand-tag { font-size: 11px; font-weight: 600; color: #222; margin-top: 2px; }
    .vdiv { width: 1px; align-self: stretch; background: #bbb; flex-shrink: 0; }
    .contact { flex: 1; display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 500; line-height: 1.4; color: #222; }
    .contact .bold {
      font-weight: 700;
      font-size: 14px;
    }
    .c-row { display: flex; align-items: flex-start; gap: 8px; }
    .ico { width: 13px; height: 13px; flex-shrink: 0; margin-top: 1px; }
    .right-col { flex-shrink: 0; align-self: flex-start; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; font-size: 13px; font-weight: 700; color: #222; }
    .gst {
      flex-shrink: 0;
      border: 1px solid #a8d5b5;
      background: linear-gradient(90deg, #d0f0da 0, #eefff2 18%, #fff 40%);
      color: #1b5e20;
      font-weight: 800;
      font-size: 12.5px;
      padding: 7px 10px;
      border-radius: 8px;
      white-space: nowrap;
    }

    .title-row {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 6px 0 6px;
      flex-shrink: 0;
    }
    .title-row::before, .title-row::after {
      content: '';
      flex: 1;
      height: 2px;
      background: #1b7a3d;
    }
    .t-pill {
      background: #1b7a3d;
      color: #fff;
      font-weight: 800;
      letter-spacing: 0.06em;
      font-size: 14px;
      padding: 6px 20px;
      border-radius: 8px;
      white-space: nowrap;
    }

    .meta-wrap { display: flex; border: 1px solid #bdbdbd; margin-bottom: 8px; flex-shrink: 0; }
    .meta-box { flex: 1; padding: 7px 12px; }
    .meta-box:first-child { flex: 0 0 auto; }
    .meta-box:first-child .meta-lbl { min-width: 0; }
    .meta-box + .meta-box { flex: 1; }
    .meta-box + .meta-box { border-left: 1px solid #bdbdbd; }
    .meta-line { display: flex; gap: 8px; padding: 3px 0; font-size: 12.5px; }
    .meta-lbl { font-weight: 700; min-width: 168px; color: #222; }
    .meta-val { font-weight: 700; }
    .mono { font-family: ui-monospace, Menlo, monospace; }
`

/** Letterhead (logo, address, GST, contact) shared by every printed purchase document. */
export function buildLetterhead(logoDataUrl: string): string {
  const logoHtml = logoDataUrl
    ? `<img src="${logoDataUrl}" alt="Apple Uniformm" class="brand-logo">`
    : `<div class="brand-fallback">
         <div class="brand-name">Apple Uniformm</div>
         <div class="brand-tag">Manufacturers of School &amp; College Uniform</div>
       </div>`

  const icoPin = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1b7a3d" d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>`
  const icoMail = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1b7a3d" d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5L4 8V6l8 5 8-5z"/></svg>`
  const icoWeb = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1b7a3d" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-3.2a15.4 15.4 0 0 0-1.3-3.6A8.04 8.04 0 0 1 18.9 8zM12 4c.8 1.1 1.5 2.5 1.9 4H10.1C10.5 6.5 11.2 5.1 12 4zM4.3 14a8.1 8.1 0 0 1 0-4h3.6a16.6 16.6 0 0 0-.1 4H4.3zm.8 2h3.2c.3 1.3.7 2.5 1.3 3.6A8.04 8.04 0 0 1 5.1 16zM8.1 8H4.9A8.04 8.04 0 0 1 8.1 4.4 15.4 15.4 0 0 0 8.1 8zM12 20c-.8-1.1-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.9-1.9 4zm2.4-6H9.6a14.7 14.7 0 0 1 .1-4h6.6a14.7 14.7 0 0 1 .1 4zm.3 2c-.3 1.3-.7 2.5-1.3 3.6A8.04 8.04 0 0 0 18.9 16h-3.2zM15.9 8c.4-1.3.9-2.5 1.3-3.6A8.04 8.04 0 0 1 19.1 8h-3.2zM19.7 14h-3.6a16.6 16.6 0 0 0 .1-4h3.5a8.1 8.1 0 0 1 0 4z"/></svg>`

  return `
  <div class="hdr">
    <div class="brand">${logoHtml}</div>
    <div class="vdiv"></div>
    <div class="contact">
      <div class="c-row">${icoPin}<span class="bold">${COMPANY_ADDRESS}</span></div>
    </div>
    <div class="right-col">
      <div class="gst">GST No : ${COMPANY_GST}</div>
      <div class="c-row">${icoMail}<span class="bold">appleuniformm@gmail.com</span></div>
      <div class="c-row">${icoWeb}<span class="bold">www.appleuniformm.com</span></div>
    </div>
  </div>
`
}

/** Open a self-contained print window (falls back to a new tab when pop-ups are blocked). */
export function openPrintWindow(html: string): void {
  const printWindow = window.open('', '_blank', 'width=794,height=1123')
  if (!printWindow) {
    const blob = new Blob([html], { type: 'text/html' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href = url
    a.target = '_blank'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    return
  }
  printWindow.document.open()
  printWindow.document.write(html)
  printWindow.document.close()
}

/** Escape user-entered text before placing it in a print document. */
export function esc(v?: string | number | null): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export const inr = (n: number): string =>
  `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Table, info-box and signature styles shared by simple A4 documents (job orders and their GRNs). */
export const DOC_BODY_CSS = `
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 12.5px; color: #111; background: #fff; padding: 8mm; }
    table { border-collapse: collapse; width: 100%; }
    td, th { vertical-align: middle; }
    .sheet { min-height: 281mm; display: flex; flex-direction: column; }
    .items-tbl { margin-bottom: 8px; font-size: 12.5px; flex-shrink: 0; }
    .items-tbl th { border: 1px solid #999; padding: 6px 6px; font-weight: 700; background: #c8e6c9; text-align: left; font-size: 11.5px; }
    .items-tbl td { border: 1px solid #bbb; padding: 6px 8px; font-weight: 600; font-size: 13px; }
    .item-row td { height: 30px; }
    .total-row td { font-weight: 700; background: #f5f5f5; padding: 7px 8px; font-size: 12.5px; }
    .grand-row td { font-weight: 800; background: #e8f5e9; padding: 8px; font-size: 13.5px; color: #1b5e20; }
    .info-tbl { margin-bottom: 8px; font-size: 12.5px; flex-shrink: 0; }
    .info-tbl td { border: 1px solid #bbb; padding: 6px 10px; font-weight: 600; }
    .info-lbl { font-weight: 700; background: #f5f5f5; width: 210px; }
    .info-tbl, .items-tbl tr { break-inside: avoid; page-break-inside: avoid; }
    .sig-row { display: flex; border: 1px solid #7eb6d9; flex-shrink: 0; margin-top: auto; break-inside: avoid; page-break-inside: avoid; }
    .sig { flex: 1; padding: 8px 12px 10px; font-size: 12px; color: #163a66; }
    .sig + .sig { border-left: 1px solid #7eb6d9; }
    .sig-role { font-weight: 800; font-size: 12px; color: #1b5e20; margin-bottom: 4px; }
    .sig-space { height: 44px; }
    .sig-rule { border-top: 1.5px solid #2a6aa3; margin-top: 4px; }
    .sig-lbl { padding-top: 4px; font-size: 11.5px; color: #475569; line-height: 1.35; }
    @media print {
      @page { size: A4 portrait; margin: 8mm; }
      body { padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
`

/** Blank signature boxes for documents that are signed by hand. */
export function buildSignatureRow(labels: string[]): string {
  const boxes = labels.map(label => `
    <div class="sig">
      <div class="sig-role">${esc(label)}</div>
      <div class="sig-space"></div>
      <div class="sig-rule"></div>
      <div class="sig-lbl">Signature &amp; Date</div>
    </div>`).join('')
  return `<div class="sig-row">${boxes}</div>`
}

/** Wraps a document body in the full A4 shell: letterhead, styles, title pill and auto-print script. */
export function buildDocumentHtml(opts: { logoDataUrl: string; pageTitle: string; pill: string; bodyHtml: string }): string {
  const { logoDataUrl, pageTitle, pill, bodyHtml } = opts
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title></title>
  <style>${DOC_BODY_CSS}${LETTERHEAD_CSS}</style>
</head>
<body>
  <div class="sheet">
  ${buildLetterhead(logoDataUrl)}
  <div class="title-row"><span class="t-pill">${esc(pill)}</span></div>
  ${bodyHtml}
  </div>
  <script>
    window.onload = function () {
      document.title = '${esc(pageTitle).replace(/'/g, '')}';
      setTimeout(function () { window.print(); }, 300);
    };
    window.onafterprint = function () { window.close(); };
  </script>
</body>
</html>`
}
