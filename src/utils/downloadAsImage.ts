import html2canvas from 'html2canvas'

/** A4 portrait at 96dpi */
const PAGE_W = 794
const PAGE_H = 1123
/** page margin (px) kept on top/bottom of every exported page */
const MARGIN_Y = 38
const SCALE = 2

/**
 * Renders a self-contained HTML document string (the same one used for printing)
 * and downloads it as PNG image(s).
 *
 * Short documents download as `<filename>.png`. Long ones are split at row
 * boundaries (never through a row) into A4 pages `<filename>-1.png`,
 * `<filename>-2.png`, … — page 2+ repeat the table header, and the totals and
 * signature block stay together at the end.
 */
export async function downloadAsImage(filename: string, html: string): Promise<void> {
  const iframe = document.createElement('iframe')
  // full-size (not 1px / hidden) so the whole content is laid out and captured
  iframe.style.cssText =
    `position:fixed;top:0;left:-${PAGE_W + 100}px;width:${PAGE_W}px;height:${PAGE_H}px;border:none;pointer-events:none;`
  document.body.appendChild(iframe)

  try {
    await new Promise<void>(resolve => {
      iframe.onload = () => resolve()
      iframe.contentDocument!.open()
      iframe.contentDocument!.write(html)
      iframe.contentDocument!.close()
    })
    // settle time for fonts / images inside the iframe
    await new Promise(r => setTimeout(r, 700))

    const doc = iframe.contentDocument!
    const body = doc.body
    // The print stylesheet has no page padding under @media print; here we draw our own
    body.style.width = `${PAGE_W}px`
    body.style.height = 'auto'
    body.style.overflow = 'visible'
    iframe.style.height = `${body.scrollHeight}px`

    const fullH = Math.ceil(body.scrollHeight)
    const canvas = await html2canvas(body, {
      scale: SCALE, useCORS: true, allowTaint: false, logging: false,
      width: PAGE_W, height: fullH, windowWidth: PAGE_W, windowHeight: fullH, scrollX: 0, scrollY: 0,
    })

    const pages = planPages(body, fullH)

    if (pages.length === 1) {
      save(canvas.toDataURL('image/png'), `${filename}.png`)
      return
    }

    for (let i = 0; i < pages.length; i++) {
      const [from, to] = pages[i]
      const out = document.createElement('canvas')
      out.width = PAGE_W * SCALE
      out.height = PAGE_H * SCALE
      const ctx = out.getContext('2d')!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, out.width, out.height)

      let y = i === 0 ? 0 : MARGIN_Y
      // repeat the table header at the top of continuation pages
      const header = i > 0 ? repeatHeaderAt(body, from) : null
      if (header) {
        const hh = header.bottom - header.top
        ctx.drawImage(canvas, 0, header.top * SCALE, canvas.width, hh * SCALE, 0, y * SCALE, out.width, hh * SCALE)
        y += hh
      }
      const h = to - from
      ctx.drawImage(canvas, 0, from * SCALE, canvas.width, h * SCALE, 0, y * SCALE, out.width, h * SCALE)
      save(out.toDataURL('image/png'), `${filename}-${i + 1}.png`)
      await new Promise(r => setTimeout(r, 250)) // let the browser accept sequential downloads
    }
  } finally {
    document.body.removeChild(iframe)
  }
}

function save(dataUrl: string, name: string) {
  const a = document.createElement('a')
  a.download = name
  a.href = dataUrl
  a.click()
}

type Box = { top: number; bottom: number }

function rel(body: HTMLElement, el: Element): Box {
  const origin = body.getBoundingClientRect().top
  const r = el.getBoundingClientRect()
  return { top: r.top - origin, bottom: r.bottom - origin }
}

/**
 * Blocks that must never be cut. The last TOTAL row and the signature block are
 * merged into one "tail" block so the totals and signature always stay together.
 */
function blocksOf(body: HTMLElement): Box[] {
  const lastTotal = Array.from(body.querySelectorAll('tfoot tr')).pop()
  const footer = body.querySelector('.footer')
  const skip = new Set<Element>([lastTotal, footer].filter(Boolean) as Element[])
  const blocks = Array.from(body.querySelectorAll('tbody tr, tfoot tr, .section-title, .hdr, .dc-banner, .summary, .stats'))
    .filter(el => !skip.has(el)).map(el => rel(body, el))
  const tailTop = lastTotal ? rel(body, lastTotal).top : footer ? rel(body, footer).top : null
  const tailBottom = footer ? rel(body, footer).bottom : lastTotal ? rel(body, lastTotal).bottom : null
  if (tailTop !== null && tailBottom !== null) blocks.push({ top: tailTop, bottom: tailBottom })
  return blocks.sort((a, b) => a.top - b.top)
}

/** The thead of the table that a page starting at [y] continues, if y is inside that table's rows. */
function repeatHeaderAt(body: HTMLElement, y: number): Box | null {
  for (const table of Array.from(body.querySelectorAll('table'))) {
    const t = rel(body, table)
    const th = table.querySelector('thead')
    if (th && y > rel(body, th).bottom - 1 && y < t.bottom) return rel(body, th)
  }
  return null
}

/** Splits [0, fullH] into page slices that always end on a block boundary. */
function planPages(body: HTMLElement, fullH: number): [number, number][] {
  if (fullH <= PAGE_H) return [[0, fullH]]
  const blocks = blocksOf(body)
  const pages: [number, number][] = []
  let start = 0
  while (start < fullH - 1) {
    const hdr = pages.length === 0 ? null : repeatHeaderAt(body, start)
    const room = pages.length === 0 ? PAGE_H - MARGIN_Y : PAGE_H - MARGIN_Y * 2 - (hdr ? hdr.bottom - hdr.top : 0)
    if (fullH - start <= room) { pages.push([start, fullH]); break }
    let end = start
    for (const b of blocks) if (b.top >= start - 1 && b.bottom <= start + room && b.bottom > end) end = b.bottom
    if (end <= start) end = start + room // a single block taller than a page: hard cut
    pages.push([start, end])
    start = blocks.find(b => b.top >= end - 0.5)?.top ?? end
  }
  return pages
}
