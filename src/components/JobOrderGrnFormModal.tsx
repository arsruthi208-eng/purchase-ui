import { useEffect, useMemo, useRef, useState } from 'react'
import { Modal, FormError, today } from './ui'
import { SearchableSelect } from './ui/SearchableSelect'
import { GrnBillForm, emptyBill, billToRequest, billFromExisting, billTouched, type BillFormState } from './GrnBillForm'
import { jobOrdersApi, type JobOrderDetail } from '../api/jobOrders'
import { jobOrderGrnsApi, type JobOrderGrnDetail, type CreateJobOrderGrnRequest } from '../api/jobOrderGrns'
import { useApiList } from '../hooks/useApiData'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { formatInr, formatQty, lineAmount, num, sumAmounts, round2 } from '../utils/jobOrderCalc'
import { shortUnit } from '../utils/units'

interface LineState {
  jobOrderItemId: string
  description: string
  unit: string
  ordered: number
  previouslyReceived: number
  balance: number
  qty: string
  price: string
}

interface FormState {
  jobOrderId: string
  receivedDate: string
  vehicleNumber: string
  notes: string
  lines: LineState[]
  withBill: boolean
  bill: BillFormState
}

const buildLines = (jo: JobOrderDetail, grn?: JobOrderGrnDetail): LineState[] =>
  jo.items.map(i => {
    const existing = grn?.items.find(g => g.jobOrderItemId === i.id)
    const balance = i.orderedQuantity - i.receivedQuantity
    return {
      jobOrderItemId: i.id, description: i.description, unit: i.unitOfMeasure,
      ordered: i.orderedQuantity, previouslyReceived: i.receivedQuantity, balance,
      // New GRN: suggest the open balance. Editing: keep what was saved (blank for lines not in the GRN).
      qty: existing ? String(existing.receivedQuantity) : grn ? '' : balance > 0 ? String(balance) : '',
      price: String(existing?.unitPrice ?? i.unitPrice),
    }
  })

const receivedLines = (lines: LineState[]) => lines.filter(l => num(l.qty) > 0)

/** Bill quantity / price suggested from the received lines. */
function suggestedBill(lines: LineState[]): { qty: string; price: string } {
  const recv = receivedLines(lines)
  const qty = recv.reduce((s, l) => s + num(l.qty), 0)
  if (qty <= 0) return { qty: '', price: '' }
  const price = round2(sumAmounts(recv) / qty)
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
  const { dialog, showConfirm } = useAlertDialog()
  const [jo, setJo] = useState<JobOrderDetail | null>(null)
  const [loadingJo, setLoadingJo] = useState(false)
  const [form, setForm] = useState<FormState>(() => ({
    jobOrderId: initial?.jobOrderId ?? presetJobOrderId ?? '',
    receivedDate: initial?.receivedDate ?? today(),
    vehicleNumber: initial?.vehicleNumber ?? '',
    notes: initial?.notes ?? '',
    lines: [],
    withBill: !!initial?.bill,
    bill: initial?.bill ? billFromExisting(initial.bill) : emptyBill(today()),
  }))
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
      const lines = buildLines(detail, initial && initial.jobOrderId === detail.id ? initial : undefined)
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
    const s = suggestedBill(form.lines)
    setForm(f => ({ ...f, bill: { ...f.bill, qty: s.qty, price: s.price, particulars: f.bill.particulars || `${jo.jobTypeName} job work - ${jo.joNumber}` } }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.lines, form.withBill, jo])

  const dirty = baseline.current !== '' && JSON.stringify(form) !== baseline.current
  const recv = receivedLines(form.lines)
  const totalQty = recv.reduce((s, l) => s + num(l.qty), 0)
  const totalAmount = sumAmounts(recv)

  const patchLine = (idx: number, p: Partial<LineState>) =>
    setForm(f => ({ ...f, lines: f.lines.map((l, i) => i === idx ? { ...l, ...p } : l) }))

  const requestClose = () => {
    if (saving) return
    if (!dirty) { onClose(); return }
    showConfirm('Discard changes?', 'You have unsaved changes. Close without saving?', onClose, 'Discard')
  }

  const save = async () => {
    setSubmitted(true); setError(''); setBillError('')
    if (!form.jobOrderId) { setError('Select a job order'); return }
    if (recv.length === 0) { setError('Enter a received quantity on at least one line'); return }
    if (recv.some(l => num(l.price) < 0)) { setError('Unit price cannot be negative'); return }
    if (form.withBill && !form.bill.billNo.trim()) { setBillError('Bill No is required'); return }
    if (form.withBill && !form.bill.billDate) { setBillError('Bill Date is required'); return }
    const body: CreateJobOrderGrnRequest = {
      jobOrderId: form.jobOrderId,
      receivedDate: form.receivedDate,
      vehicleNumber: form.vehicleNumber.trim() || undefined,
      notes: form.notes.trim() || undefined,
      items: recv.map(l => ({ jobOrderItemId: l.jobOrderItemId, receivedQuantity: num(l.qty), unitPrice: num(l.price) })),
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

  return (
    <>
      {dialog}
      <Modal title={initial ? `Edit Job Order GRN ${initial.grnNumber} (Draft)` : 'New Job Order GRN'} onClose={requestClose} width={980}>
        <FormError message={error} />
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 16 }}>
          <div className="form-group">
            <label>Job Order *</label>
            <SearchableSelect
              value={form.jobOrderId} disabled={!!initial} placeholder="Select an open job order…"
              onChange={v => { baseline.current = ''; setForm(f => ({ ...f, jobOrderId: v, lines: [] })) }}
              options={receivable.map(o => ({ value: o.id, label: `${o.joNumber} · ${o.jobTypeName}`, sublabel: o.purchasePartyName }))}
            />
            {submitted && !form.jobOrderId && <div style={{ color: '#b91c1c', fontSize: 11, marginTop: 3 }}>Select a job order</div>}
          </div>
          <div className="form-group">
            <label>Received Date</label>
            <input type="date" value={form.receivedDate} onChange={e => setForm(f => ({ ...f, receivedDate: e.target.value }))} />
          </div>
          <div className="form-group">
            <label>Vehicle No.</label>
            <input value={form.vehicleNumber} onChange={e => setForm(f => ({ ...f, vehicleNumber: e.target.value.toUpperCase() }))} maxLength={30} />
          </div>
        </div>

        {jo && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', margin: '-6px 0 12px' }}>
            Party: <strong>{jo.purchasePartyName}</strong> · {jo.jobTypeName} · Status: {jo.status.replace(/_/g, ' ')}
          </div>
        )}

        {loadingJo && <div className="loading">Loading job order…</div>}
        {!loadingJo && jo && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '2.4fr .8fr .9fr .9fr 1fr 1fr 1fr', gap: 8, fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>
              <span>Description</span><span>Unit</span>
              <span style={{ textAlign: 'right' }}>Ordered</span><span style={{ textAlign: 'right' }}>Balance</span>
              <span style={{ textAlign: 'right' }}>Receive Now</span><span style={{ textAlign: 'right' }}>Unit Price</span>
              <span style={{ textAlign: 'right' }}>Amount</span>
            </div>
            {form.lines.map((l, idx) => {
              const over = num(l.qty) > Math.max(l.balance, 0) && num(l.qty) > 0
              return (
                <div key={l.jobOrderItemId} style={{ marginBottom: 8 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '2.4fr .8fr .9fr .9fr 1fr 1fr 1fr', gap: 8, alignItems: 'center' }}>
                    <div style={{ fontWeight: 600 }}>{l.description}</div>
                    <div>{shortUnit(l.unit) || l.unit}</div>
                    <div style={{ textAlign: 'right' }}>{formatQty(l.ordered)}</div>
                    <div style={{ textAlign: 'right', color: l.balance <= 0 ? '#15803d' : undefined }}>{formatQty(l.balance)}</div>
                    <input type="number" min="0" step="0.001" style={{ textAlign: 'right', ...(over ? { borderColor: '#f59e0b' } : {}) }}
                      value={l.qty} placeholder="0" onChange={e => patchLine(idx, { qty: e.target.value })} />
                    <input type="number" min="0" step="0.01" style={{ textAlign: 'right' }}
                      value={l.price} onChange={e => patchLine(idx, { price: e.target.value })} />
                    <div style={{ textAlign: 'right', fontWeight: 600 }}>{formatInr(lineAmount(l.qty, l.price))}</div>
                  </div>
                  {over && (
                    <div style={{ fontSize: 11, color: '#b45309', marginTop: 3 }}>
                      Receiving {formatQty(num(l.qty) - Math.max(l.balance, 0))} more than the balance.
                    </div>
                  )}
                </div>
              )
            })}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 24, fontWeight: 700, color: 'var(--navy)', margin: '10px 0 14px' }}>
              <span>Total Qty: {formatQty(totalQty)}</span>
              <span>Grand Total: {formatInr(totalAmount)}</span>
            </div>

            <div className="form-group">
              <label>Notes</label>
              <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional" />
            </div>

            <div style={{ borderTop: '1px solid var(--border)', margin: '16px 0 12px', paddingTop: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 0, cursor: 'pointer', fontSize: 14, fontWeight: 600, color: 'var(--navy)' }}>
                <input type="checkbox" checked={form.withBill}
                  style={{ width: 16, height: 16, margin: 0, padding: 0, flex: '0 0 16px', cursor: 'pointer' }}
                  onChange={e => setForm(f => ({ ...f, withBill: e.target.checked }))} />
                <span>Enter party bill now</span>
              </label>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0 26px' }}>
                Optional. You can also add the bill later from the GRN page.
              </div>
            </div>
            {form.withBill && (
              <>
                <FormError message={billError} />
                <GrnBillForm qtyLabel="Qty" value={form.bill}
                  onChange={bill => { billEdited.current = true; setForm(f => ({ ...f, bill })) }} />
              </>
            )}
          </>
        )}

        <div className="flex gap-2 mt-4" style={{ justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={requestClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={saving || loadingJo || !jo}>
            {saving ? 'Saving…' : initial ? 'Save Changes' : 'Create GRN'}
          </button>
        </div>
      </Modal>
    </>
  )
}
