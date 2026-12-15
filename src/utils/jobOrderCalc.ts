/** Client-side maths for job order forms. Mirrors the server (2 decimals, half-up) so the preview matches what is saved. */

export const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100

/** Parses a typed number; blank or invalid input counts as 0. */
export const num = (v: string | number | undefined | null): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export const lineAmount = (qty: string | number, price: string | number): number => round2(num(qty) * num(price))

export const sumAmounts = (lines: { qty: string | number; price: string | number }[]): number =>
  round2(lines.reduce((s, l) => s + lineAmount(l.qty, l.price), 0))

export const formatInr = (v: number): string =>
  `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Quantities show up to 3 decimals without trailing zeros. */
export const formatQty = (v: number): string =>
  Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 })
