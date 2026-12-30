import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Modal, FormError, today } from './ui'
import { Plus, Trash2 } from '../icons'
import { SearchableSelect } from './ui/SearchableSelect'
import { GrnBillForm, emptyBill, billToRequest, billFromExisting, billTouched, type BillFormState } from './GrnBillForm'
import { jobOrdersApi, type JobOrderDetail } from '../api/jobOrders'
import { jobOrderGrnsApi, type JobOrderGrnDetail, type CreateJobOrderGrnRequest } from '../api/jobOrderGrns'
import { fabricsApi } from '../api/fabrics'
import { useApiList } from '../hooks/useApiData'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { formatInr, formatQty, lineAmount, num, sumAmounts, round2 } from '../utils/jobOrderCalc'
import { shortUnit } from '../utils/units'
import './jobGrn.css'

/** One roll of a fabric line: it comes back (checked) with the metres actually returned. */
interface RollState { rollId: string; rollNumber: number; sent: number; returned: string; checked: boolean }

interface LineState {
  jobOrderItemId: string
  /** Fabric line: quantity is the sum of the checked rolls' returned metres */
  fabric: boolean
  rolls: RollState[]
  description: string
  unit: string
  ordered: number
  previouslyReceived: number
  balance: number
  qty: string
  price: string
}

/** Fusing job orders: the new fabric that came back, as free metres (no roll numbers). */
interface FusedState {
  /** Existing fabric id, or NEW_FABRIC to create one */
  fabricId: string
  newName: string
  newType: string
  newComposition: string
  meters: string[]
  rate: string
  jobComplete: boolean
}

const NEW_FABRIC = '__new__'
const emptyFused = (): FusedState => ({
  fabricId: '', newName: '', newType: 'SUITING', newComposition: '1', meters: [''], rate: '', jobComplete: false,
})
const fusedFromGrn = (g: JobOrderGrnDetail): FusedState => ({
  fabricId: g.outputFabricId ?? '', newName: '', newType: 'SUITING', newComposition: '1',
  meters: g.outputMeters && g.outputMeters.length ? g.outputMeters.map(String) : [''],
  rate: g.outputRate ? String(g.outputRate) : '', jobComplete: !!g.jobComplete,
})

interface FormState {
  jobOrderId: string
  receivedDate: string
  vehicleNumber: string
  notes: string
  lines: LineState[]
  fused: FusedState
  withBill: boolean
  bill: BillFormState
}

const buildLines = (jo: JobOrderDetail, grn?: JobOrderGrnDetail): LineState[] =>
  jo.items.map(i => {
    const existing = grn?.items.find(g => g.jobOrderItemId === i.id)
    const isFabric = !!i.fabricId
    const balance = isFabric ? i.pendingQuantity : i.orderedQuantity - i.receivedQuantity
    // Fabric: rolls still with the party. Editing a draft GRN: its own rolls start ticked, the rest unticked.
    const rolls: RollState[] = isFabric
      ? i.rolls.filter(r => r.returnedMeters == null).map(r => {
          const saved = existing?.rolls.find(x => x.rollId === r.rollId)
          return {
            rollId: r.rollId, rollNumber: r.rollNumber, sent: r.sentMeters,
            returned: String(saved ? saved.returnedMeters : r.sentMeters),
            checked: grn ? !!saved : true,
          }
        })
      : []
    return {
      jobOrderItemId: i.id, fabric: isFabric, rolls, description: i.description, unit: i.unitOfMeasure,
      ordered: i.orderedQuantity, previouslyReceived: i.receivedQuantity, balance,
      // New GRN: suggest the open balance. Editing: keep what was saved (blank for lines not in the GRN).
      qty: existing ? String(existing.receivedQuantity) : grn ? '' : balance > 0 ? String(balance) : '',
      price: String(existing?.unitPrice ?? i.unitPrice),
    }
  })

/** Quantity received on a line: the returned metres of the ticked rolls (fabric) or the typed value. */
const lineQty = (l: LineState): number =>
  l.fabric ? round2(l.rolls.filter(r => r.checked).reduce((s, r) => s + num(r.returned), 0)) : num(l.qty)

const receivedLines = (lines: LineState[]) => lines.filter(l => lineQty(l) > 0)

const fusedTotal = (f: FusedState): number => round2(f.meters.reduce((s, m) => s + num(m), 0))

/** Bill quantity / price suggested from the received lines (or the fused metres and job rate). */
function suggestedBill(lines: LineState[], fused?: FusedState): { qty: string; price: string } {
  if (fused) {
    const q = fusedTotal(fused)
    return q > 0 ? { qty: String(q), price: fused.rate } : { qty: '', price: '' }
  }
  const recv = receivedLines(lines)
  const qty = recv.reduce((s, l) => s + lineQty(l), 0)
  if (qty <= 0) return { qty: '', price: '' }
  const price = round2(sumAmounts(recv.map(l => ({ qty: lineQty(l), price: l.price }))) / qty)
  return { qty: String(round2(qty)), price: price ? String(price) : '' }
}

/** Create / edit a DRAFT job order GRN, optionally with the party bill. */
export function JobOrderGrnFormModal({ initial, presetJobOrderId, onClose, onSaved }: {
  initial?: JobOrderGrnDetail
  presetJobOrderId?: string
  onClose: () => void
  onSaved: (grn: JobOrderGrnDetail) => void
}) {
  const { data: orders } = useApiList(() => jobOrdersApi.list())
  const { data: allFabrics } = useApiList(() => fabricsApi.list())
  const { dialog, showConfirm } = useAlertDialog()
  const [jo, setJo] = useState<JobOrderDetail | null>(null)
  const [loadingJo, setLoadingJo] = useState(false)
  const [form, setForm] = useState<FormState>(() => ({
    jobOrderId: initial?.jobOrderId ?? presetJobOrderId ?? '',
    receivedDate: initial?.receivedDate ?? today(),
    vehicleNumber: initial?.vehicleNumber ?? '',
    notes: initial?.notes ?? '',
    lines: [],
    fused: initial?.producesFabric ? fusedFromGrn(initial) : emptyFused(),
    withBill: !!initial?.bill,
    bill: initial?.bill ? billFromExisting(initial.bill) : emptyBill(today()),
  }))
  const fusing = !!jo?.producesFabric
  const billEdited = useRef(!!initial?.bill)
  const baseline = useRef('')
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [billError, setBillError] = useState('')

  const receivable = useMemo(
    () => orders.filter(o => o.status === 'OPEN' || o.status === 'PARTIALLY_RECEIVED' || o.id === form.jobOrderId),
    [orders, form.jobOrderId]
  )

  // Load the selected job order and (re)build the lines whenever it changes.
  useEffect(() => {
    if (!form.jobOrderId) { setJo(null); return }
    let cancelled = false
    setLoadingJo(true)
    jobOrdersApi.getById(form.jobOrderId).then(detail => {
      if (cancelled) return
      setJo(detail)
      const lines = detail.producesFabric ? [] : buildLines(detail, initial && initial.jobOrderId === detail.id ? initial : undefined)
      setForm(f => {
        const next = { ...f, lines }
        if (!baseline.current) baseline.current = JSON.stringify(next)
        return next
      })
    }).catch((e: any) => { if (!cancelled) setError(isForbiddenError(e) ? PERMISSION_DENIED_MSG : e.message) })
      .finally(() => { if (!cancelled) setLoadingJo(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.jobOrderId])

  // Keep the bill's qty/price in step with the received lines until the user edits the bill themselves.
  useEffect(() => {
    if (!form.withBill || billEdited.current || !jo) return
    const s = suggestedBill(form.lines, jo.producesFabric ? form.fused : undefined)
    setForm(f => ({ ...f, bill: { ...f.bill, qty: s.qty, price: s.price, particulars: f.bill.particulars || `${jo.jobTypeName} job work - ${jo.joNumber}` } }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.lines, form.fused, form.withBill, jo])

  const dirty = baseline.current !== '' && JSON.stringify(form) !== baseline.current
  const recv = receivedLines(form.lines)
  const totalQty = fusing ? fusedTotal(form.fused) : recv.reduce((s, l) => s + lineQty(l), 0)
  const totalAmount = fusing ? round2(fusedTotal(form.fused) * num(form.fused.rate))
    : sumAmounts(recv.map(l => ({ qty: lineQty(l), price: l.price })))

  const patchFused = (p: Partial<FusedState>) => setForm(f => ({ ...f, fused: { ...f.fused, ...p } }))
  const setMeter = (i: number, v: string) =>
    setForm(f => ({ ...f, fused: { ...f.fused, meters: f.fused.meters.map((m, j) => j === i ? v : m) } }))
  const addMeter = () => setForm(f => ({ ...f, fused: { ...f.fused, meters: [...f.fused.meters, ''] } }))
  const removeMeter = (i: number) =>
    setForm(f => ({ ...f, fused: { ...f.fused, meters: f.fused.meters.length > 1 ? f.fused.meters.filter((_, j) => j !== i) : [''] } }))

  /** Fabrics that were sent cannot come back as the fused fabric. */
  const sentFabricIds = useMemo(() => new Set((jo?.items ?? []).map(i => i.fabricId).filter(Boolean) as string[]), [jo])
  const outputOptions = useMemo(() => [
    { value: NEW_FABRIC, label: '+ New fused fabric…', sublabel: 'Creates a fabric master with an auto-generated code' },
    ...allFabrics.filter(f => !sentFabricIds.has(f.id)).map(f => ({ value: f.id, label: `${f.fabricCode} — ${f.fabricName}` })),
  ], [allFabrics, sentFabricIds])

  /** Choosing "new fabric": suggest a name and composition rate from the first fabric sent. */
  const pickOutputFabric = (v: string) => {
    if (v !== NEW_FABRIC) { patchFused({ fabricId: v }); return }
    const base = allFabrics.find(f => f.id === jo?.items.find(i => i.fabricId)?.fabricId)
    patchFused({
      fabricId: NEW_FABRIC,
      newName: form.fused.newName || (base ? `${base.fabricName} - FUSHING` : ''),
      newType: base?.fabricType ?? form.fused.newType,
      newComposition: base ? String(base.composition) : form.fused.newComposition,
    })
  }

  const patchLine = (idx: number, p: Partial<LineState>) =>
    setForm(f => ({ ...f, lines: f.lines.map((l, i) => i === idx ? { ...l, ...p } : l) }))
  const patchRoll = (idx: number, rollId: string, p: Partial<RollState>) =>
    setForm(f => ({
      ...f,
      lines: f.lines.map((l, i) => i !== idx ? l : { ...l, rolls: l.rolls.map(r => r.rollId === rollId ? { ...r, ...p } : r) }),
    }))

  const requestClose = () => {
    if (saving) return
    if (!dirty) { onClose(); return }
    showConfirm('Discard changes?', 'You have unsaved changes. Close without saving?', onClose, 'Discard')
  }

  const save = async () => {
    setSubmitted(true); setError(''); setBillError('')
    if (!form.jobOrderId) { setError('Select a job order'); return }
    const fu = form.fused
    if (fusing) {
      if (!fu.fabricId) { setError('Select the fabric received, or create a new one'); return }
      if (fu.fabricId === NEW_FABRIC && !fu.newName.trim()) { setError('Enter a name for the new fabric'); return }
      if (fu.fabricId === NEW_FABRIC && num(fu.newComposition) <= 0) { setError('Enter a composition rate above 0 for the new fabric'); return }
      if (fusedTotal(fu) <= 0) { setError('Enter the metres received'); return }
      if (fu.meters.some(m => m.trim() !== '' && num(m) <= 0)) { setError('Every metres entry must be above 0'); return }
      if (num(fu.rate) < 0) { setError('Job rate cannot be negative'); return }
    } else {
      if (recv.length === 0) { setError('Enter a received quantity on at least one line'); return }
      if (recv.some(l => num(l.price) < 0)) { setError('Unit price cannot be negative'); return }
      if (form.lines.some(l => l.fabric && l.rolls.some(r => r.checked && num(r.returned) <= 0))) {
        setError('Enter the returned metres for every ticked roll'); return
      }
    }
    if (form.withBill && !form.bill.billNo.trim()) { setBillError('Bill No is required'); return }
    if (form.withBill && !form.bill.billDate) { setBillError('Bill Date is required'); return }
    const body: CreateJobOrderGrnRequest = {
      jobOrderId: form.jobOrderId,
      receivedDate: form.receivedDate,
      vehicleNumber: form.vehicleNumber.trim() || undefined,
      notes: form.notes.trim() || undefined,
      ...(fusing ? {
        outputFabricId: fu.fabricId === NEW_FABRIC ? undefined : fu.fabricId,
        newOutputFabric: fu.fabricId === NEW_FABRIC
          ? { fabricName: fu.newName.trim(), fabricType: fu.newType.trim() || 'SUITING', composition: num(fu.newComposition), unitOfMeasure: 'METER' }
          : undefined,
        outputMeters: fu.meters.filter(m => num(m) > 0).map(m => num(m)),
        outputRate: num(fu.rate),
        jobComplete: fu.jobComplete,
      } : {}),
      items: fusing ? [] : recv.map(l => l.fabric ? {
        jobOrderItemId: l.jobOrderItemId, receivedQuantity: lineQty(l), unitPrice: num(l.price),
        rolls: l.rolls.filter(r => r.checked).map(r => ({ rollId: r.rollId, returnedMeters: num(r.returned) })),
      } : { jobOrderItemId: l.jobOrderItemId, receivedQuantity: num(l.qty), unitPrice: num(l.price) }),
      bill: form.withBill && billTouched(form.bill) ? billToRequest(form.bill) : undefined,
    }
    setSaving(true)
    try {
      const saved = initial ? await jobOrderGrnsApi.update(initial.id, body) : await jobOrderGrnsApi.create(body)
      onSaved(saved)
    } catch (e: any) {
      if (isForbiddenError(e)) setError(PERMISSION_DENIED_MSG)
      else if (e.httpStatus === 409 && /Bill .* already exists/.test(e.message)) setBillError(e.message)
      else setError(e.message)
    } finally { setSaving(false) }
  }

  const fusedLabel = form.fused.fabricId === NEW_FABRIC
    ? (form.fused.newName.trim() || 'new fabric')
    : (() => { const f = allFabrics.find(x => x.id === form.fused.fabricId); return f ? `${f.fabricCode} ${f.fabricName}` : 'the fused fabric' })()
  const enteredMeters = form.fused.meters.filter(m => num(m) > 0).length
  const filledLines = recv.length
  const totalRolls = recv.reduce((s, l) => s + (l.fabric ? l.rolls.filter(r => r.checked).length : 0), 0)
  const needsDate = submitted && !form.receivedDate

  return (
    <>
      {dialog}
      <Modal title={initial ? `Edit Job Order GRN ${initial.grnNumber} (Draft)` : 'New Job Order GRN'} onClose={requestClose} width={1060}>
       <div className="jog">
        <FormError message={error} />

        {/* 1 — Receipt details */}
        <section className="jog-sec">
          <div className="jog-sec-head">
            <span className="jog-sec-no">1</span>
            <div><div className="jog-sec-title">Receipt details</div><div className="jog-sec-sub">Which job order is this receipt against</div></div>
          </div>
          <div className="jog-sec-body">
            <div className="jog-grid" style={{ gridTemplateColumns: '2fr 1fr 1fr' }}>
              <div>
                <label>Job Order *</label>
                <SearchableSelect
                  value={form.jobOrderId} disabled={!!initial} placeholder="Select an open job order…"
                  onChange={v => { baseline.current = ''; setForm(f => ({ ...f, jobOrderId: v, lines: [] })) }}
                  options={receivable.map(o => ({ value: o.id, label: `${o.joNumber} · ${o.jobTypeName}`, sublabel: o.purchasePartyName }))}
                />
                {submitted && !form.jobOrderId && <div className="jog-err">Select a job order</div>}
              </div>
              <div>
                <label>Received Date *</label>
                <input type="date" className={needsDate ? 'err' : ''} value={form.receivedDate} onChange={e => setForm(f => ({ ...f, receivedDate: e.target.value }))} />
                {needsDate && <div className="jog-err">Received date is required</div>}
              </div>
              <div>
                <label>Vehicle No.</label>
                <input value={form.vehicleNumber} placeholder="e.g. TN 38 AB 1234" onChange={e => setForm(f => ({ ...f, vehicleNumber: e.target.value.toUpperCase() }))} maxLength={30} />
              </div>
            </div>
            {jo && (
              <div className="jog-party" style={{ marginTop: 16, marginBottom: 0 }}>
                <span>Party: <b>{jo.purchasePartyName}</b></span>
                <span>Job: <b>{jo.jobTypeName}</b></span>
                <span>Order: <b>{jo.joNumber}</b></span>
                <span className="jog-chip">{jo.status.replace(/_/g, ' ')}</span>
              </div>
            )}
          </div>
        </section>

        {loadingJo && <div className="loading">Loading job order…</div>}

        {!loadingJo && jo && fusing && (
          <>
            {/* 2 — Sent */}
            <section className="jog-sec">
              <div className="jog-sec-head">
                <span className="jog-sec-no">2</span>
                <div><div className="jog-sec-title">Fabrics sent to the party</div><div className="jog-sec-sub">These were taken out of stock when the job order was opened</div></div>
              </div>
              <table className="jog-table">
                <thead><tr><th>Fabric</th><th className="r" style={{ width: 160 }}>Sent</th></tr></thead>
                <tbody>
                  {jo.items.map(i => (
                    <tr key={i.id}>
                      <td style={{ fontWeight: 600 }}>{i.description}</td>
                      <td className="r">{formatQty(i.orderedQuantity)} {shortUnit(i.unitOfMeasure) || i.unitOfMeasure}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {/* 3 — Fabric received */}
            <section className="jog-sec">
              <div className="jog-sec-head">
                <span className="jog-sec-no">3</span>
                <div><div className="jog-sec-title">Fabric received (fused)</div><div className="jog-sec-sub">Pick the fused fabric and type the metres that came back</div></div>
                <div className="jog-sec-right">{formatQty(totalQty)} m</div>
              </div>
              <div className="jog-sec-body">
                <label>Fabric Received (fused) *</label>
                <SearchableSelect
                  value={form.fused.fabricId} onChange={pickOutputFabric} placeholder="Select the fused fabric…"
                  options={outputOptions}
                />
                {submitted && !form.fused.fabricId && <div className="jog-err">Select the fabric received, or create a new one</div>}

                {form.fused.fabricId === NEW_FABRIC && (
                  <div className="jog-grid" style={{ gridTemplateColumns: '2fr 1fr 1fr', marginTop: 16 }}>
                    <div>
                      <label>New Fabric Name *</label>
                      <input className={submitted && !form.fused.newName.trim() ? 'err' : ''} value={form.fused.newName} onChange={e => patchFused({ newName: e.target.value })} maxLength={200} />
                    </div>
                    <div>
                      <label>Fabric Type</label>
                      <input value={form.fused.newType} onChange={e => patchFused({ newType: e.target.value.toUpperCase() })} maxLength={50} />
                    </div>
                    <div>
                      <label>Composition (m / unit) *</label>
                      <input type="number" min="0" step="0.01" className="num" value={form.fused.newComposition}
                        onChange={e => patchFused({ newComposition: e.target.value })} />
                    </div>
                    <div className="jog-hint" style={{ gridColumn: '1 / -1', marginTop: -6 }}>The fabric code is assigned automatically when the GRN is saved.</div>
                  </div>
                )}

                <div style={{ marginTop: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 700 }}>Metres received</div>
                      <div className="jog-hint" style={{ marginTop: 0 }}>One entry per piece or lot that came back. No roll numbers needed.</div>
                    </div>
                    <button type="button" className="btn btn-sm btn-secondary" onClick={addMeter}><Plus size={15} />Add metres</button>
                  </div>
                  <div style={{ border: '1.5px solid #c9d3e8', borderRadius: 10, overflow: 'hidden' }}>
                    <table className="jog-table">
                      <thead><tr><th style={{ width: 90 }}>Entry</th><th className="r">Metres</th><th style={{ width: 56 }} /></tr></thead>
                      <tbody>
                        {form.fused.meters.map((m, i) => (
                          <tr key={i}>
                            <td style={{ fontWeight: 600, color: 'var(--navy)' }}>#{i + 1}</td>
                            <td className="r">
                              <input type="number" min="0" step="0.001" placeholder="0.000" className="num"
                                value={m} onChange={e => setMeter(i, e.target.value)} />
                            </td>
                            <td>
                              <button type="button" className="btn-icon" title="Remove entry" style={{ color: '#dc2626' }}
                                disabled={form.fused.meters.length === 1 && m === ''} onClick={() => removeMeter(i)}>
                                <Trash2 size={17} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr><td>Total</td><td className="r">{formatQty(totalQty)} m</td><td /></tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            </section>

            {/* 4 — Job charges */}
            <section className="jog-sec">
              <div className="jog-sec-head">
                <span className="jog-sec-no">4</span>
                <div><div className="jog-sec-title">Job charges &amp; completion</div><div className="jog-sec-sub">Rate charged by the party and whether this finishes the job</div></div>
                <div className="jog-sec-right">{formatInr(totalAmount)}</div>
              </div>
              <div className="jog-sec-body">
                <div className="jog-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <div>
                    <label>Job Rate (₹ per metre)</label>
                    <input type="number" min="0" step="0.01" className="num" placeholder="0.00"
                      value={form.fused.rate} onChange={e => patchFused({ rate: e.target.value })} />
                  </div>
                  <div>
                    <label>Job Amount</label>
                    <input readOnly tabIndex={-1} className="num" value={formatInr(totalAmount)} />
                  </div>
                </div>
                <label className={`jog-toggle ${form.fused.jobComplete ? 'on' : ''}`} style={{ marginTop: 16 }}>
                  <input type="checkbox" checked={form.fused.jobComplete} onChange={e => patchFused({ jobComplete: e.target.checked })} />
                  <span>
                    <div className="t">Job complete — consume the fabrics sent</div>
                    <div className="d">Leave unticked if more fused fabric is still to come. The fabrics sent stay with the party until you tick this on a GRN or close the job order.</div>
                  </span>
                </label>
              </div>
            </section>
          </>
        )}

        {!loadingJo && jo && !fusing && (
          <section className="jog-sec">
            <div className="jog-sec-head">
              <span className="jog-sec-no">2</span>
              <div><div className="jog-sec-title">Items received</div><div className="jog-sec-sub">Enter what came back against each line</div></div>
              <div className="jog-sec-right">{formatInr(totalAmount)}</div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="jog-table">
                <thead>
                  <tr>
                    <th>Description</th><th style={{ width: 70 }}>Unit</th>
                    <th className="r" style={{ width: 100 }}>Ordered</th><th className="r" style={{ width: 100 }}>Pending</th>
                    <th className="r" style={{ width: 150 }}>Receive now</th><th className="r" style={{ width: 130 }}>Unit price</th>
                    <th className="r" style={{ width: 140 }}>Amount</th>
                  </tr>
                </thead>
                {form.lines.map((l, idx) => {
                  const qty = lineQty(l)
                  const over = !l.fabric && qty > Math.max(l.balance, 0) && qty > 0
                  return (
                    <tbody key={l.jobOrderItemId}>
                      <tr>
                        <td style={{ fontWeight: 600 }}>{l.description}</td>
                        <td>{shortUnit(l.unit) || l.unit}</td>
                        <td className="r">{formatQty(l.ordered)}</td>
                        <td className="r" style={{ color: l.balance <= 0 ? '#15803d' : undefined, fontWeight: 600 }}>{formatQty(l.balance)}</td>
                        <td className="r">
                          {l.fabric ? (
                            <input readOnly tabIndex={-1} className="num" value={formatQty(qty)} />
                          ) : (
                            <input type="number" min="0" step="0.001" className={`num ${over ? 'bad' : ''}`}
                              value={l.qty} placeholder="0" onChange={e => patchLine(idx, { qty: e.target.value })} />
                          )}
                        </td>
                        <td className="r">
                          <input type="number" min="0" step="0.01" className="num"
                            value={l.price} onChange={e => patchLine(idx, { price: e.target.value })} />
                        </td>
                        <td className="r" style={{ fontWeight: 700 }}>{formatInr(lineAmount(qty, l.price))}</td>
                      </tr>
                      {over && (
                        <tr><td colSpan={7} style={{ paddingTop: 0 }}><div className="jog-warn">Receiving {formatQty(qty - Math.max(l.balance, 0))} more than the balance.</div></td></tr>
                      )}
                      {l.fabric && (
                        <tr>
                          <td colSpan={7} style={{ padding: 0, borderBottom: '1px solid #e3e9f5' }}>
                            <div className="jog-roll-box">
                              <div className="jog-hint" style={{ padding: '10px 14px 0', marginTop: 0 }}>
                                Tick the rolls coming back and enter the metres returned. Each roll goes back into stock with its original roll number.
                              </div>
                              {l.rolls.length === 0 ? (
                                <div style={{ fontSize: 15, color: '#15803d', padding: '10px 14px 12px' }}>All rolls of this line have already come back.</div>
                              ) : (
                                <table className="jog-table" style={{ marginTop: 6 }}>
                                  <thead>
                                    <tr><th style={{ width: 56 }}>Back</th><th>Roll</th><th className="r" style={{ width: 160 }}>Sent (m)</th><th className="r" style={{ width: 180 }}>Returned (m)</th></tr>
                                  </thead>
                                  <tbody>
                                    {l.rolls.map(r => {
                                      const more = r.checked && num(r.returned) > r.sent
                                      return (
                                        <Fragment key={r.rollId}>
                                          <tr className={r.checked ? '' : 'dim'}>
                                            <td><input type="checkbox" checked={r.checked} style={{ width: 22, height: 22, margin: 0, padding: 0, accentColor: 'var(--navy)', cursor: 'pointer' }}
                                              onChange={e => patchRoll(idx, r.rollId, { checked: e.target.checked })} /></td>
                                            <td style={{ fontWeight: 700 }}>Roll #{r.rollNumber}</td>
                                            <td className="r">{formatQty(r.sent)}</td>
                                            <td className="r">
                                              <input type="number" min="0" step="0.001" disabled={!r.checked} className={`num ${more ? 'bad' : ''}`}
                                                value={r.returned} placeholder="Returned"
                                                onChange={e => patchRoll(idx, r.rollId, { returned: e.target.value })} />
                                            </td>
                                          </tr>
                                          {more && (
                                            <tr><td /><td colSpan={3} style={{ paddingTop: 0 }}><div className="jog-warn">Returned metres are more than the {formatQty(r.sent)} sent. Check before saving.</div></td></tr>
                                          )}
                                        </Fragment>
                                      )
                                    })}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  )
                })}
                <tfoot>
                  <tr><td colSpan={4}>Total</td><td className="r">{formatQty(totalQty)}</td><td /><td className="r">{formatInr(totalAmount)}</td></tr>
                </tfoot>
              </table>
            </div>
          </section>
        )}

        {!loadingJo && jo && (
          <>
            {/* Party bill */}
            <section className="jog-sec">
              <div className="jog-sec-head">
                <span className="jog-sec-no">{fusing ? 5 : 3}</span>
                <div><div className="jog-sec-title">Party bill &amp; notes</div><div className="jog-sec-sub">Optional — the bill can also be added later from the GRN page</div></div>
              </div>
              <div className="jog-sec-body">
                <label>Notes</label>
                <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional" />
                <label className={`jog-toggle ${form.withBill ? 'on' : ''}`} style={{ marginTop: 16 }}>
                  <input type="checkbox" checked={form.withBill} onChange={e => setForm(f => ({ ...f, withBill: e.target.checked }))} />
                  <span>
                    <div className="t">Enter party bill now</div>
                    <div className="d">Quantity and price are filled in from this receipt; you can change them.</div>
                  </span>
                </label>
                {form.withBill && (
                  <div style={{ marginTop: 16 }}>
                    <FormError message={billError} />
                    <GrnBillForm qtyLabel="Qty" value={form.bill}
                      onChange={bill => { billEdited.current = true; setForm(f => ({ ...f, bill })) }} />
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {/* Sticky: stock effect + actions */}
        <div className="jog-foot">
          <div className="eff">
            <div className="k">Stock effect when confirmed</div>
            <div className="v">
              {!jo ? 'Select a job order to see the effect on stock.' : fusing ? (
                totalQty > 0
                  ? <><b>+{formatQty(totalQty)} m</b> of <b>{fusedLabel}</b> added to stock{enteredMeters > 0 && <> as 1 roll</>}.{' '}
                      {form.fused.jobComplete ? 'The fabrics sent are consumed and the job order is completed.' : 'The fabrics sent stay with the party.'}</>
                  : 'Enter the metres received to see the effect.'
              ) : (
                filledLines > 0
                  ? <>{totalRolls > 0 && <><b>{totalRolls}</b> roll{totalRolls !== 1 ? 's' : ''} return to stock. </>}<b>{filledLines}</b> line{filledLines !== 1 ? 's' : ''} received, total <b>{formatQty(totalQty)}</b>.</>
                  : 'Enter a received quantity on at least one line.'
              )}
            </div>
          </div>
          <div className="tot"><div className="k">{fusing ? 'Total metres' : 'Total qty'}</div><div className="v">{formatQty(totalQty)}</div></div>
          <div className="tot"><div className="k">Grand total</div><div className="v">{formatInr(totalAmount)}</div></div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-secondary" onClick={requestClose} disabled={saving}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={saving || loadingJo || !jo}>
              {saving ? 'Saving…' : initial ? 'Save Changes' : 'Create GRN'}
            </button>
          </div>
        </div>
       </div>
      </Modal>
    </>
  )
}
