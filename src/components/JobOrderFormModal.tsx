import { useEffect, useMemo, useRef, useState } from 'react'
import { Trash2 } from '../icons'
import { Modal, FormError, PresetOrCustomSelect, today } from './ui'
import { SearchableSelect } from './ui/SearchableSelect'
import { purchasePartiesApi } from '../api/purchaseParties'
import { schoolOrdersApi, type SchoolOrderDetail } from '../api/schoolOrders'
import { jobOrdersApi, jobOrderTypesApi, type JobOrderDetail, type CreateJobOrderRequest } from '../api/jobOrders'
import { fabricsApi } from '../api/fabrics'
import { useApiList } from '../hooks/useApiData'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { formatInr, lineAmount, num, sumAmounts } from '../utils/jobOrderCalc'
import { UOM_PRESETS } from '../utils/units'

const UNIT_PRESETS = ['NOS', ...UOM_PRESETS]
const DEFAULT_ADDRESS =
  'Apple Uniformm, No:3/190 A Akkarai Negamam second cross, Konamoolai Post, Sathyamangalam 638402'

interface LineState { description: string; unitOfMeasure: string; qty: string; price: string }
interface FormState {
  partyId: string
  schoolOrderId: string
  /** Suiting fabric applied to every line (its name is the line description). */
  suitingFabricId: string
  jobType: string
  joDate: string
  expectedDeliveryDate: string
  deliveryAddress: string
  notes: string
  lines: LineState[]
}

const emptyLine = (fabricName = ''): LineState => ({ description: fabricName, unitOfMeasure: 'NOS', qty: '', price: '' })

/** A line the user has not really filled in (a pre-filled fabric name alone does not count). */
const isBlankLine = (l: LineState, fabricName = '') =>
  (!l.description.trim() || l.description === fabricName) && !l.qty && !l.price

/** One job line per sales order item: the chosen suiting fabric name as the description, order quantity as qty. */
const linesFromSchoolOrder = (so: SchoolOrderDetail, fabricName: string): LineState[] =>
  so.items.map(i => ({
    description: fabricName,
    unitOfMeasure: 'PCS',
    qty: String(i.quantity),
    price: '',
  }))

const initialState = (jo?: JobOrderDetail): FormState => jo ? {
  partyId: jo.purchasePartyId,
  schoolOrderId: jo.schoolOrderId ?? '',
  suitingFabricId: '',
  jobType: jo.jobTypeName,
  joDate: jo.joDate,
  expectedDeliveryDate: jo.expectedDeliveryDate ?? '',
  deliveryAddress: jo.deliveryAddress ?? '',
  notes: jo.notes ?? '',
  lines: jo.items.map(i => ({
    description: i.description, unitOfMeasure: i.unitOfMeasure, qty: String(i.orderedQuantity), price: String(i.unitPrice),
  })),
} : {
  partyId: '', schoolOrderId: '', suitingFabricId: '', jobType: '', joDate: today(), expectedDeliveryDate: '', deliveryAddress: DEFAULT_ADDRESS, notes: '',
  lines: [emptyLine()],
}

interface Errors { party?: string; jobType?: string; fabric?: string; lines: { description?: string; qty?: string; price?: string }[] }

function validate(f: FormState): Errors {
  return {
    party: f.partyId ? undefined : 'Select a purchase party',
    jobType: f.jobType.trim() ? undefined : 'Select or enter a job type',
    fabric: f.lines.some(l => !l.description.trim()) ? 'Select a suiting fabric' : undefined,
    lines: f.lines.map(l => ({
      description: l.description.trim() ? undefined : 'Select a suiting fabric',
      qty: num(l.qty) > 0 ? undefined : 'Quantity must be above 0',
      price: l.price !== '' && num(l.price) < 0 ? 'Price cannot be negative' : undefined,
    })),
  }
}

const hasErrors = (e: Errors) => !!e.party || !!e.jobType || !!e.fabric || e.lines.some(l => l.description || l.qty || l.price)

const hint = (msg?: string) => msg ? <div style={{ color: '#b91c1c', fontSize: 11, marginTop: 3 }}>{msg}</div> : null

/** Create / edit a DRAFT job order. Used from the list page and the detail page. */
export function JobOrderFormModal({ initial, onClose, onSaved }: {
  initial?: JobOrderDetail
  onClose: () => void
  onSaved: (jo: JobOrderDetail) => void
}) {
  const { data: parties } = useApiList(() => purchasePartiesApi.list())
  const { data: types } = useApiList(() => jobOrderTypesApi.list())
  const { data: schoolOrders } = useApiList(() => schoolOrdersApi.list())
  const { data: suitingAll } = useApiList(() => fabricsApi.list('SUITING'))
  const suiting = useMemo(() => suitingAll.filter(f => f.fabricType?.toUpperCase() === 'SUITING'), [suitingAll])
  const { dialog, showConfirm } = useAlertDialog()
  const [form, setForm] = useState<FormState>(() => initialState(initial))
  const baseline = useRef(JSON.stringify(initialState(initial)))
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadingSo, setLoadingSo] = useState(false)
  const [serverError, setServerError] = useState('')
  const lineRefs = useRef<(HTMLInputElement | null)[]>([])
  const focusLine = useRef<number | null>(null)

  const errors = useMemo(() => validate(form), [form])
  const dirty = JSON.stringify(form) !== baseline.current
  const grandTotal = sumAmounts(form.lines)

  useEffect(() => {
    if (focusLine.current != null) {
      lineRefs.current[focusLine.current]?.focus()
      focusLine.current = null
    }
  }, [form.lines.length])

  const fabricName = suiting.find(f => f.id === form.suitingFabricId)?.fabricName ?? ''

  // Editing a draft: pre-select the suiting fabric when every saved line already carries its name.
  // The baseline is updated too, so this does not count as an unsaved change.
  useEffect(() => {
    if (!initial || form.suitingFabricId || suiting.length === 0) return
    const names = new Set(form.lines.map(l => l.description.trim().toLowerCase()))
    if (names.size !== 1) return
    const match = suiting.find(f => f.fabricName.trim().toLowerCase() === [...names][0])
    if (!match) return
    baseline.current = JSON.stringify({ ...JSON.parse(baseline.current), suitingFabricId: match.id })
    setForm(f => ({ ...f, suitingFabricId: match.id }))
  }, [suiting]) // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (p: Partial<FormState>) => setForm(f => ({ ...f, ...p }))
  const patchLine = (idx: number, p: Partial<LineState>) =>
    setForm(f => ({ ...f, lines: f.lines.map((l, i) => i === idx ? { ...l, ...p } : l) }))
  /** Pick (or clear) the suiting fabric: its name becomes the description of every line. */
  const selectFabric = (id: string) => {
    const name = suiting.find(f => f.id === id)?.fabricName ?? ''
    setForm(f => ({ ...f, suitingFabricId: id, lines: f.lines.map(l => ({ ...l, description: name })) }))
  }
  const addLine = () => {
    focusLine.current = form.lines.length
    setForm(f => ({ ...f, lines: [...f.lines, emptyLine(fabricName)] }))
  }
  const removeLine = (idx: number) => setForm(f => ({ ...f, lines: f.lines.filter((_, i) => i !== idx) }))

  /** Pick a sales order: load its styles and quantities as editable job lines. */
  const selectSchoolOrder = async (id: string) => {
    if (!id) { patch({ schoolOrderId: '' }); return }
    setLoadingSo(true)
    setServerError('')
    try {
      const so = await schoolOrdersApi.getById(id)
      const lines = linesFromSchoolOrder(so, fabricName)
      if (lines.length === 0) { setServerError(`Sales order ${so.orderNumber} has no items.`); return }
      const apply = () => setForm(f => ({ ...f, schoolOrderId: id, lines }))
      if (form.lines.every(l => isBlankLine(l, fabricName))) apply()
      else showConfirm(
        'Replace job lines?',
        `Load ${lines.length} line${lines.length !== 1 ? 's' : ''} from ${so.orderNumber}? The lines you have entered so far will be replaced. You can still edit quantities afterwards.`,
        apply, 'Replace lines',
      )
    } catch (e: any) {
      setServerError(isForbiddenError(e) ? PERMISSION_DENIED_MSG : e.message)
    } finally {
      setLoadingSo(false)
    }
  }

  const requestClose = () => {
    if (saving) return
    if (!dirty) { onClose(); return }
    showConfirm('Discard changes?', 'You have unsaved changes. Close without saving?', onClose, 'Discard')
  }

  const save = async () => {
    setSubmitted(true)
    setServerError('')
    if (hasErrors(errors)) { setServerError('Please fix the highlighted fields.'); return }
    const body: CreateJobOrderRequest = {
      purchasePartyId: form.partyId,
      schoolOrderId: form.schoolOrderId || undefined,
      customJobType: form.jobType.trim(),
      joDate: form.joDate,
      expectedDeliveryDate: form.expectedDeliveryDate || undefined,
      deliveryAddress: form.deliveryAddress.trim() || undefined,
      notes: form.notes.trim() || undefined,
      items: form.lines.map(l => ({
        description: l.description.trim(), unitOfMeasure: l.unitOfMeasure.trim() || 'NOS',
        orderedQuantity: num(l.qty), unitPrice: num(l.price),
      })),
    }
    setSaving(true)
    try {
      const saved = initial ? await jobOrdersApi.update(initial.id, body) : await jobOrdersApi.create(body)
      onSaved(saved)
    } catch (e: any) {
      setServerError(isForbiddenError(e) ? PERMISSION_DENIED_MSG : e.message)
    } finally {
      setSaving(false)
    }
  }

  const show = submitted ? errors : { lines: form.lines.map(() => ({})) } as Errors

  return (
    <>
      {dialog}
      <Modal title={initial ? `Edit Job Order ${initial.joNumber} (Draft)` : 'New Job Order'} onClose={requestClose} width={980}>
        <FormError message={serverError} />

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div className="form-group">
            <label>Purchase Party *</label>
            <SearchableSelect
              value={form.partyId} onChange={v => patch({ partyId: v })} placeholder="Select party…"
              options={parties.filter(p => p.status === 'ACTIVE').map(p => ({ value: p.id, label: p.partyName, sublabel: p.companyName }))}
            />
            {hint(show.party)}
          </div>
          <div className="form-group">
            <label>Job Type *</label>
            <PresetOrCustomSelect
              value={form.jobType} onChange={v => patch({ jobType: v })} placeholder="Select job type…"
              presets={types.map(t => t.name)} customLabel="Enter custom job type…" customPlaceholder="e.g. Heat Transfer" maxLength={100}
            />
            {hint(show.jobType)}
          </div>
          <div className="form-group">
            <label>
              Sales Order (optional)
              {form.schoolOrderId && (
                <button type="button" className="btn btn-sm btn-secondary" style={{ marginLeft: 10, padding: '0 8px', fontSize: 11 }}
                  onClick={() => patch({ schoolOrderId: '' })}>Clear</button>
              )}
            </label>
            <SearchableSelect
              value={form.schoolOrderId} onChange={selectSchoolOrder} disabled={loadingSo}
              placeholder={loadingSo ? 'Loading sales order…' : 'Select a sales order to load its styles and quantities…'}
              options={schoolOrders.map(so => ({ value: so.id, label: `${so.orderNumber} · ${so.schoolName}`, sublabel: `${so.totalQuantity} pcs · ${so.itemCount} items` }))}
            />
            {form.schoolOrderId && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                Lines were loaded from this sales order. Quantities and prices are still editable.
              </div>
            )}
          </div>
          <div className="form-group">
            <label>
              Suiting Fabric *
              {form.suitingFabricId && (
                <button type="button" className="btn btn-sm btn-secondary" style={{ marginLeft: 10, padding: '0 8px', fontSize: 11 }}
                  onClick={() => selectFabric('')}>Clear</button>
              )}
            </label>
            <SearchableSelect
              value={form.suitingFabricId} onChange={selectFabric}
              placeholder="Select suiting fabric…"
              options={suiting.map(f => ({ value: f.id, label: `${f.fabricCode} — ${f.fabricName}` }))}
            />
            {hint(show.fabric)}
            {form.suitingFabricId && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                This fabric name is used on every job line.
              </div>
            )}
          </div>
          <div className="form-group">
            <label>Job Order Date</label>
            <input type="date" value={form.joDate} onChange={e => patch({ joDate: e.target.value })} />
          </div>
          <div className="form-group">
            <label>Required By</label>
            <input type="date" value={form.expectedDeliveryDate} min={form.joDate} onChange={e => patch({ expectedDeliveryDate: e.target.value })} />
          </div>
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label>Delivery Address</label>
            <input value={form.deliveryAddress} onChange={e => patch({ deliveryAddress: e.target.value })} />
          </div>
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label>Special Instructions</label>
            <input value={form.notes} onChange={e => patch({ notes: e.target.value })} placeholder="Optional" />
          </div>
        </div>

        <div style={{ fontSize: 13, fontWeight: 700, margin: '4px 0 8px' }}>Job Lines</div>
        <div style={{ display: 'grid', gridTemplateColumns: '2.6fr 1.2fr 1fr 1fr 1fr 32px', gap: 8, fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>
          <span>Fabric Name</span><span>Unit</span><span style={{ textAlign: 'right' }}>Qty</span>
          <span style={{ textAlign: 'right' }}>Unit Price</span><span style={{ textAlign: 'right' }}>Amount</span><span />
        </div>
        {form.lines.map((line, idx) => (
          <div key={idx} style={{ marginBottom: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '2.6fr 1.2fr 1fr 1fr 1fr 32px', gap: 8, alignItems: 'start' }}>
              <div>
                <input
                  value={line.description} readOnly tabIndex={-1}
                  placeholder="Select a suiting fabric above"
                  style={{ background: 'var(--bg)', fontWeight: 600, cursor: 'default' }}
                />
                {submitted && !line.description.trim() && <div style={{ color: '#b91c1c', fontSize: 11, marginTop: 3 }}>Select a suiting fabric</div>}
              </div>
              <PresetOrCustomSelect
                value={line.unitOfMeasure} onChange={v => patchLine(idx, { unitOfMeasure: v })}
                presets={UNIT_PRESETS} customLabel="Custom unit…" customPlaceholder="Unit" maxLength={30} transform={v => v.toUpperCase()}
              />
              <div>
                <input type="number" min="0" step="0.001" placeholder="0" style={{ textAlign: 'right' }}
                  ref={el => { lineRefs.current[idx] = el }}
                  value={line.qty} onChange={e => patchLine(idx, { qty: e.target.value })} />
                {hint(show.lines[idx]?.qty)}
              </div>
              <div>
                <input type="number" min="0" step="0.01" placeholder="0.00" style={{ textAlign: 'right' }}
                  value={line.price} onChange={e => patchLine(idx, { price: e.target.value })}
                  onKeyDown={e => { if (e.key === 'Enter' && idx === form.lines.length - 1) { e.preventDefault(); addLine() } }} />
                {hint(show.lines[idx]?.price)}
              </div>
              <div style={{ textAlign: 'right', fontWeight: 600, paddingTop: 8, fontVariantNumeric: 'tabular-nums' }}>
                {formatInr(lineAmount(line.qty, line.price))}
              </div>
              <button type="button" className="btn-icon" title="Remove line" style={{ color: '#dc2626' }}
                disabled={form.lines.length === 1} onClick={() => removeLine(idx)}>
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ))}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
          <button type="button" className="btn btn-sm btn-secondary" onClick={addLine}>+ Add line</button>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--navy)' }}>Grand Total: {formatInr(grandTotal)}</div>
        </div>

        <div className="flex gap-2 mt-4" style={{ justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={requestClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : initial ? 'Save Changes' : 'Create Job Order'}
          </button>
        </div>
      </Modal>
    </>
  )
}
