import { useEffect, useMemo, useRef, useState } from 'react'
import { Trash2 } from '../icons'
import { Modal, FormError, PresetOrCustomSelect, today } from './ui'
import { SearchableSelect } from './ui/SearchableSelect'
import { RollPicker } from './RollPicker'
import { purchasePartiesApi } from '../api/purchaseParties'
import { schoolOrdersApi } from '../api/schoolOrders'
import { jobOrdersApi, jobOrderTypesApi, type JobOrderDetail, type CreateJobOrderRequest } from '../api/jobOrders'
import { fabricsApi } from '../api/fabrics'
import { fabricRollsApi, type FabricRoll } from '../api/fabricRolls'
import { useApiList } from '../hooks/useApiData'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { formatInr, formatQty, lineAmount, num, round2, sumAmounts } from '../utils/jobOrderCalc'
import { UOM_PRESETS, shortUnit } from '../utils/units'

const UNIT_PRESETS = ['NOS', ...UOM_PRESETS]
const DEFAULT_ADDRESS =
  'Apple Uniformm, No:3/190 A Akkarai Negamam second cross, Konamoolai Post, Sathyamangalam 638402'

/**
 * One job line.
 *  - Fabric line (fabricId set): quantity is the metres of the picked rolls, locked in stock until the job order is opened.
 *  - Legacy line (no fabricId, only when editing an old draft): free text description and typed quantity, no stock impact.
 */
interface LineState {
  fabricId: string
  rollIds: string[]
  /** Legacy lines only */
  description: string
  unitOfMeasure: string
  /** Legacy lines only: typed quantity */
  qty: string
  price: string
  legacy: boolean
}

interface FormState {
  partyId: string
  /** Reference only: the sales order this job is for. No lines are created from it. */
  schoolOrderId: string
  /** Default suiting fabric applied to every fabric line */
  suitingFabricId: string
  jobType: string
  joDate: string
  expectedDeliveryDate: string
  deliveryAddress: string
  notes: string
  lines: LineState[]
}

const emptyLine = (fabricId = ''): LineState => ({
  fabricId, rollIds: [], description: '', unitOfMeasure: 'METER', qty: '', price: '', legacy: false,
})

const initialState = (jo?: JobOrderDetail): FormState => jo ? {
  partyId: jo.purchasePartyId,
  schoolOrderId: jo.schoolOrderId ?? '',
  suitingFabricId: jo.items.find(i => i.fabricId)?.fabricId ?? '',
  jobType: jo.jobTypeName,
  joDate: jo.joDate,
  expectedDeliveryDate: jo.expectedDeliveryDate ?? '',
  deliveryAddress: jo.deliveryAddress ?? '',
  notes: jo.notes ?? '',
  lines: jo.items.map(i => ({
    fabricId: i.fabricId ?? '',
    rollIds: (i.rolls ?? []).map(r => r.rollId),
    description: i.description, unitOfMeasure: i.unitOfMeasure, qty: String(i.orderedQuantity), price: String(i.unitPrice),
    legacy: !i.fabricId,
  })),
} : {
  partyId: '', schoolOrderId: '', suitingFabricId: '', jobType: '', joDate: today(), expectedDeliveryDate: '', deliveryAddress: DEFAULT_ADDRESS, notes: '',
  lines: [emptyLine()],
}

interface LineErrors { fabric?: string; rolls?: string; description?: string; qty?: string; price?: string }
interface Errors { party?: string; jobType?: string; lines: LineErrors[] }

function validate(f: FormState): Errors {
  return {
    party: f.partyId ? undefined : 'Select a purchase party',
    jobType: f.jobType.trim() ? undefined : 'Select or enter a job type',
    lines: f.lines.map(l => ({
      fabric: !l.legacy && !l.fabricId ? 'Select a fabric' : undefined,
      rolls: !l.legacy && l.fabricId && l.rollIds.length === 0 ? 'Pick at least one roll' : undefined,
      description: l.legacy && !l.description.trim() ? 'Enter a description' : undefined,
      qty: l.legacy && num(l.qty) <= 0 ? 'Quantity must be above 0' : undefined,
      price: l.price !== '' && num(l.price) < 0 ? 'Price cannot be negative' : undefined,
    })),
  }
}

const hasErrors = (e: Errors) =>
  !!e.party || !!e.jobType || e.lines.some(l => l.fabric || l.rolls || l.description || l.qty || l.price)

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
  const { data: allFabrics } = useApiList(() => fabricsApi.list())
  const suiting = useMemo(() => allFabrics.filter(f => f.fabricType?.toUpperCase() === 'SUITING'), [allFabrics])
  const [form, setForm] = useState<FormState>(() => initialState(initial))
  /** Fusing-style job types: every line is its own fabric (e.g. suiting + foam), any fabric type. */
  const fusing = useMemo(
    () => types.find(t => t.name.toLowerCase() === form.jobType.trim().toLowerCase())?.producesFabric ?? !!initial?.producesFabric,
    [types, form.jobType, initial],
  )
  const baseline = useRef(JSON.stringify(initialState(initial)))
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState('')
  const { dialog, showConfirm } = useAlertDialog()

  /** Rolls per fabric (available + reserved), loaded on demand */
  const [rollsByFabric, setRollsByFabric] = useState<Record<string, FabricRoll[]>>({})
  const requested = useRef(new Set<string>())

  /** Rolls this draft already holds: shown as normal selectable rolls while editing */
  const ownRollIds = useMemo(
    () => (initial?.items ?? []).flatMap(i => (i.rolls ?? []).map(r => r.rollId)),
    [initial],
  )

  const errors = useMemo(() => validate(form), [form])
  const dirty = JSON.stringify(form) !== baseline.current

  // Fabric options: the suiting list plus any fabric an edited line already uses.
  const fabricOptions = useMemo(() => {
    const opts = (fusing ? allFabrics : suiting).map(f => ({ id: f.id, name: f.fabricName, code: f.fabricCode, unit: f.unitOfMeasure }))
    ;(initial?.items ?? []).forEach(i => {
      if (i.fabricId && !opts.some(o => o.id === i.fabricId)) {
        opts.push({ id: i.fabricId, name: i.fabricName ?? i.description, code: '', unit: i.unitOfMeasure })
      }
    })
    return opts
  }, [suiting, allFabrics, fusing, initial])
  const fabricOf = (id: string) => fabricOptions.find(f => f.id === id)

  const usedFabricKey = [...new Set(form.lines.map(l => l.fabricId).filter(Boolean))].sort().join(',')
  useEffect(() => {
    usedFabricKey.split(',').filter(Boolean).forEach(id => {
      if (requested.current.has(id)) return
      requested.current.add(id)
      fabricRollsApi.allActive(id)
        .then(rolls => setRollsByFabric(m => ({ ...m, [id]: rolls })))
        .catch(e => {
          requested.current.delete(id)
          setServerError(isForbiddenError(e) ? PERMISSION_DENIED_MSG : e.message)
        })
    })
  }, [usedFabricKey])

  const rollMeters = (l: LineState): number => {
    const rolls = rollsByFabric[l.fabricId] ?? []
    return round2(l.rollIds.reduce((s, id) => s + (rolls.find(r => r.id === id)?.quantityMeters ?? 0), 0))
  }
  /** Quantity actually used for the line: roll metres (fabric) or typed (legacy). */
  const lineQty = (l: LineState): number => l.legacy ? num(l.qty) : rollMeters(l)
  const grandTotal = sumAmounts(form.lines.map(l => ({ qty: lineQty(l), price: l.price })))

  const patch = (p: Partial<FormState>) => setForm(f => ({ ...f, ...p }))
  const patchLine = (idx: number, p: Partial<LineState>) =>
    setForm(f => ({ ...f, lines: f.lines.map((l, i) => i === idx ? { ...l, ...p } : l) }))

  /** Change the fabric of a line: rolls belong to the old fabric, so they are cleared. */
  const setLineFabric = (idx: number, fabricId: string) =>
    patchLine(idx, { fabricId, rollIds: [], unitOfMeasure: fabricOf(fabricId)?.unit ?? 'METER' })

  /** Default suiting fabric: applied to every fabric line (their rolls are cleared). */
  const selectFabric = (id: string) =>
    setForm(f => ({
      ...f, suitingFabricId: id,
      lines: f.lines.map(l => l.legacy || l.fabricId === id ? l : { ...l, fabricId: id, rollIds: [], unitOfMeasure: fabricOf(id)?.unit ?? 'METER' }),
    }))

  const addLine = () => setForm(f => ({ ...f, lines: [...f.lines, emptyLine(fusing ? '' : f.suitingFabricId)] }))

  /** Choosing a fusing job type: at least two lines are expected (e.g. suiting + foam). */
  const setJobType = (jobType: string) => {
    const producesFabric = types.find(t => t.name.toLowerCase() === jobType.trim().toLowerCase())?.producesFabric
    setForm(f => ({
      ...f, jobType,
      lines: producesFabric && f.lines.length < 2 ? [...f.lines, emptyLine()] : f.lines,
    }))
  }
  const removeLine = (idx: number) => setForm(f => ({ ...f, lines: f.lines.filter((_, i) => i !== idx) }))

  const toggleRoll = (idx: number, rollId: string) =>
    setForm(f => ({
      ...f,
      lines: f.lines.map((l, i) => i !== idx ? l : {
        ...l, rollIds: l.rollIds.includes(rollId) ? l.rollIds.filter(x => x !== rollId) : [...l.rollIds, rollId],
      }),
    }))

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
      items: form.lines.map(l => l.legacy ? {
        description: l.description.trim(), unitOfMeasure: l.unitOfMeasure.trim() || 'NOS',
        orderedQuantity: num(l.qty), unitPrice: num(l.price),
      } : {
        description: fabricOf(l.fabricId)?.name ?? '', unitOfMeasure: fabricOf(l.fabricId)?.unit ?? 'METER',
        orderedQuantity: rollMeters(l), unitPrice: num(l.price),
        fabricId: l.fabricId, rollIds: l.rollIds,
      }),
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

  const show: Errors = submitted ? errors : { lines: form.lines.map(() => ({})) }
  const lockedMeters = round2(form.lines.reduce((s, l) => s + (l.legacy ? 0 : rollMeters(l)), 0))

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
              value={form.jobType} onChange={setJobType} placeholder="Select job type…"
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
              value={form.schoolOrderId} onChange={v => patch({ schoolOrderId: v })}
              placeholder="Link a sales order (reference only)…"
              options={schoolOrders.map(so => ({ value: so.id, label: `${so.orderNumber} · ${so.schoolName}`, sublabel: `${so.totalQuantity} pcs · ${so.itemCount} items` }))}
            />
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
              Only linked for reference. Fabric lines come from the rolls you pick below.
            </div>
          </div>
          {!fusing && <div className="form-group">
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
              options={fabricOptions.map(f => ({ value: f.id, label: f.code ? `${f.code} — ${f.name}` : f.name }))}
            />
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
              Applied to every fabric line. Changing it clears the rolls picked on those lines.
            </div>
          </div>}
          {fusing && (
            <div className="form-group">
              <label>Fabrics to fuse</label>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                Add one line per fabric sent (for example the suiting and the foam). The fused fabric that comes back is
                chosen on the Job Order GRN.
              </div>
            </div>
          )}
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
          <span>Fabric Name</span><span>Unit</span><span style={{ textAlign: 'right' }}>Qty (from rolls)</span>
          <span style={{ textAlign: 'right' }}>Unit Price</span><span style={{ textAlign: 'right' }}>Amount</span><span />
        </div>
        {form.lines.map((line, idx) => {
          const blocked = form.lines.flatMap((l, i) => i !== idx && l.fabricId === line.fabricId ? l.rollIds : [])
          const qty = lineQty(line)
          const fab = fabricOf(line.fabricId)
          return (
            <div key={idx} style={{ marginBottom: 12, paddingBottom: 10, borderBottom: '1px dashed var(--border)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2.6fr 1.2fr 1fr 1fr 1fr 32px', gap: 8, alignItems: 'start' }}>
                <div>
                  {line.legacy ? (
                    <input value={line.description} onChange={e => patchLine(idx, { description: e.target.value })} placeholder="Description" />
                  ) : (
                    <SearchableSelect
                      value={line.fabricId} onChange={v => setLineFabric(idx, v)} placeholder={fusing ? 'Select fabric…' : 'Select suiting fabric…'}
                      options={fabricOptions.map(f => ({ value: f.id, label: f.code ? `${f.code} — ${f.name}` : f.name }))}
                    />
                  )}
                  {hint(show.lines[idx]?.fabric)}
                  {hint(show.lines[idx]?.description)}
                </div>
                {line.legacy ? (
                  <PresetOrCustomSelect
                    value={line.unitOfMeasure} onChange={v => patchLine(idx, { unitOfMeasure: v })}
                    presets={UNIT_PRESETS} customLabel="Custom unit…" customPlaceholder="Unit" maxLength={30} transform={v => v.toUpperCase()}
                  />
                ) : (
                  <input value={fab?.unit ?? 'METER'} readOnly tabIndex={-1} style={{ background: 'var(--bg)', cursor: 'default' }} />
                )}
                <div>
                  {line.legacy ? (
                    <input type="number" min="0" step="0.001" placeholder="0" style={{ textAlign: 'right' }}
                      value={line.qty} onChange={e => patchLine(idx, { qty: e.target.value })} />
                  ) : (
                    <input value={formatQty(qty)} readOnly tabIndex={-1}
                      style={{ textAlign: 'right', background: 'var(--bg)', fontWeight: 600, cursor: 'default' }} />
                  )}
                  {hint(show.lines[idx]?.qty)}
                </div>
                <div>
                  <input type="number" min="0" step="0.01" placeholder="0.00" style={{ textAlign: 'right' }}
                    value={line.price} onChange={e => patchLine(idx, { price: e.target.value })} />
                  {hint(show.lines[idx]?.price)}
                </div>
                <div style={{ textAlign: 'right', fontWeight: 600, paddingTop: 8, fontVariantNumeric: 'tabular-nums' }}>
                  {formatInr(lineAmount(qty, line.price))}
                </div>
                <button type="button" className="btn-icon" title="Remove line" style={{ color: '#dc2626' }}
                  disabled={form.lines.length === 1} onClick={() => removeLine(idx)}>
                  <Trash2 size={15} />
                </button>
              </div>

              {line.legacy ? (
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  Older line without a fabric: no stock is moved for it.
                </div>
              ) : line.fabricId && (
                <div style={{ marginTop: 8 }}>
                  {rollsByFabric[line.fabricId] ? (
                    <RollPicker
                      rolls={rollsByFabric[line.fabricId]}
                      selectedIds={line.rollIds}
                      blockedIds={blocked}
                      ownIds={ownRollIds}
                      onToggle={id => toggleRoll(idx, id)}
                      unitOfMeasure={fab?.unit ?? 'METER'}
                      reservedBy="another Draft Job Order or Cutting DC"
                      reservedHint="confirm or edit that document to free this roll"
                    />
                  ) : (
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Loading rolls…</div>
                  )}
                  {hint(show.lines[idx]?.rolls)}
                </div>
              )}
            </div>
          )
        })}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
          <button type="button" className="btn btn-sm btn-secondary" onClick={addLine}>+ Add line</button>
          <div style={{ textAlign: 'right' }}>
            {lockedMeters > 0 && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {formatQty(lockedMeters)} {shortUnit('METER')} of rolls locked on save · deducted from stock when the job order is opened
              </div>
            )}
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--navy)' }}>Grand Total: {formatInr(grandTotal)}</div>
          </div>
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
