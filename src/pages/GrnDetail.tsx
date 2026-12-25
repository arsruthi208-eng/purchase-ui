import React, { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { FileText, Download, Trash2 } from '../icons'
import { exportGrnDetail } from '../utils/grnExcel'
import { grnApi, type GrnDetail as GrnDetailType, type UpdateGrnItemRequest } from '../api/grn'
import { fabricsApi } from '../api/fabrics'
import { accessoriesApi } from '../api/accessories'
import { useApiData, useApiList } from '../hooks/useApiData'
import { BackButton, InfoRow, DocStat, StatsStrip, StatDivider, statusBadge, Modal, FormError, FormActions, today } from '../components/ui'
import { SearchableSelect } from '../components/ui/SearchableSelect'
import { GrnBillForm, emptyBill, billFromExisting, billToRequest, type BillFormState } from '../components/GrnBillForm'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { shortUnit, sharedUnitSuffix, unitWord } from '../utils/units'
import type { RollEntry } from '../api/fabricRolls'
import { fabricRollsApi } from '../api/fabricRolls'

/** Per-line state for the edit modal */
interface EditLineState {
  id?: string            // existing item id; undefined = new
  kind: 'FABRIC' | 'ACCESSORY'
  fabricId: string
  fabricLabel: string
  accessoryId?: string
  colourId?: string
  receivedQty: number
  toleranceQty: number
  unitPrice: number
  unitOfMeasure: string
  notes: string
  rolls: RollEntry[]
  startRollNo: number
}

export default function GrnDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: grn, loading, error, reload } = useApiData(
    () => id ? grnApi.getById(id) : Promise.resolve(null as GrnDetailType | null),
    [id]
  )
  const { data: fabrics } = useApiList(() => fabricsApi.list())
  const { data: accessories } = useApiList(() => accessoriesApi.list())
  const [actionBusy, setActionBusy] = useState(false)
  const { dialog, showError, showConfirm } = useAlertDialog()
  const [billOpen, setBillOpen] = useState(false)
  const [billForm, setBillForm] = useState<BillFormState>(emptyBill(today()))
  const [billErr, setBillErr] = useState('')
  const [billSaving, setBillSaving] = useState(false)

  // ── Edit GRN state ──────────────────────────────────────────────────────────
  const [editOpen, setEditOpen] = useState(false)
  const [editDate, setEditDate] = useState('')
  const [editVehicle, setEditVehicle] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [editLines, setEditLines] = useState<EditLineState[]>([])
  const [editErr, setEditErr] = useState('')
  const [editSaving, setEditSaving] = useState(false)

  const openBill = () => {
    if (!grn) return
    const recv = grn.items.reduce((s, i) => s + i.receivedQuantity, 0)
    const price = grn.items.length === 1 ? grn.items[0].unitPrice : 0
    setBillForm(grn.bill ? billFromExisting(grn.bill) : { ...emptyBill(grn.receivedDate), qty: String(recv), price: price ? String(price) : '' })
    setBillErr('')
    setBillOpen(true)
  }
  const saveBill = async () => {
    if (!grn) return
    if (!billForm.billNo.trim()) { setBillErr('Bill No is required'); return }
    if (!billForm.billDate) { setBillErr('Bill Date is required'); return }
    setBillSaving(true); setBillErr('')
    try { await grnApi.saveBill(grn.id, billToRequest(billForm)); setBillOpen(false); reload() }
    catch (e: any) { isForbiddenError(e) ? setBillErr(PERMISSION_DENIED_MSG) : setBillErr(e.message) }
    finally { setBillSaving(false) }
  }

  const doConfirmGrn = async () => {
    if (!grn) return
    setActionBusy(true)
    try { await grnApi.confirm(grn.id); reload() }
    catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Confirm Failed', e.message) } finally { setActionBusy(false) }
  }

  const openEdit = async () => {
    if (!grn) return
    setEditDate(grn.receivedDate)
    setEditVehicle(grn.vehicleNumber ?? '')
    setEditNotes(grn.notes ?? '')
    setEditErr('')
    const isAcc = grn.grnKind === 'ACCESSORY'
    const lines: EditLineState[] = await Promise.all(grn.items.map(async item => {
      if (isAcc) {
        const acc = accessories.find(a => a.accessoryCode === item.fabricCode)
        return {
          id: item.id, kind: 'ACCESSORY' as const,
          fabricId: '', fabricLabel: item.itemName,
          accessoryId: acc?.id ?? '',
          receivedQty: Number(item.receivedQuantity),
          toleranceQty: Number(item.toleranceQuantity),
          unitPrice: Number(item.unitPrice),
          unitOfMeasure: item.unitOfMeasure ?? 'PCS',
          notes: item.notes ?? '',
          rolls: [], startRollNo: 1,
        }
      }
      const fab = fabrics.find(f => f.fabricCode === item.fabricCode)
      let startRollNo = 1
      try { if (fab) startRollNo = await fabricRollsApi.nextRollNumber(fab.id) } catch { /* ignore */ }
      // Pending rolls are displayed as FabricRoll with status PENDING — convert back to RollEntry
      const rolls: RollEntry[] = item.rolls
        .filter(r => (r as any).status === 'PENDING' || item.rolls.length > 0)
        .map(r => ({ quantityMeters: Number(r.quantityMeters), unitPrice: Number(r.unitPrice ?? 0) }))
      return {
        id: item.id, kind: 'FABRIC' as const,
        fabricId: fab?.id ?? '',
        fabricLabel: `${item.itemCode} — ${item.itemName}`,
        receivedQty: Number(item.receivedQuantity),
        toleranceQty: Number(item.toleranceQuantity),
        unitPrice: Number(item.unitPrice),
        unitOfMeasure: item.unitOfMeasure ?? 'METER',
        notes: item.notes ?? '',
        rolls, startRollNo,
      }
    }))
    setEditLines(lines)
    setEditOpen(true)
  }

  const updEditLine = (i: number, patch: Partial<EditLineState>) =>
    setEditLines(prev => prev.map((l, j) => j === i ? { ...l, ...patch } : l))

  const addEditRoll = (i: number) =>
    setEditLines(prev => prev.map((l, j) => j === i
      ? { ...l, rolls: [...l.rolls, { quantityMeters: 0, unitPrice: 0 }] } : l))

  const removeEditRoll = (i: number, ri: number) =>
    setEditLines(prev => prev.map((l, j) => j === i
      ? { ...l, rolls: l.rolls.filter((_, k) => k !== ri) } : l))

  const updEditRoll = (i: number, ri: number, qty: number) =>
    setEditLines(prev => prev.map((l, j) => j === i
      ? { ...l, rolls: l.rolls.map((r, k) => k === ri ? { ...r, quantityMeters: qty } : r) } : l))

  const saveEdit = async () => {
    if (!grn) return
    if (!editDate) { setEditErr('Received date is required'); return }
    const isAcc = grn.grnKind === 'ACCESSORY'
    if (isAcc) {
      if (editLines.some(l => !l.accessoryId)) { setEditErr('Each line needs an accessory'); return }
      if (!editLines.some(l => l.receivedQty > 0)) { setEditErr('Enter received quantity for at least one line'); return }
    } else {
      if (editLines.some(l => !l.fabricId)) { setEditErr('Each line needs a fabric selected'); return }
      if (editLines.some(l => l.rolls.length === 0)) { setEditErr('Each line needs at least one roll'); return }
      if (editLines.some(l => l.rolls.some(r => r.quantityMeters <= 0))) { setEditErr('Every roll must have a quantity > 0'); return }
    }
    setEditSaving(true); setEditErr('')
    try {
      const items: UpdateGrnItemRequest[] = isAcc
        ? editLines.filter(l => l.receivedQty > 0).map(l => ({
            id: l.id, accessoryId: l.accessoryId,
            receivedQuantity: l.receivedQty, toleranceQuantity: l.toleranceQty,
            unitPrice: l.unitPrice, notes: l.notes || undefined,
          }))
        : editLines.map(l => ({
            id: l.id, fabricId: l.fabricId,
            receivedQuantity: 0, toleranceQuantity: l.toleranceQty,
            unitPrice: l.unitPrice, notes: l.notes || undefined,
            rolls: l.rolls,
          }))
      await grnApi.update(grn.id, {
        receivedDate: editDate,
        vehicleNumber: editVehicle || undefined,
        notes: editNotes || undefined,
        items,
      })
      setEditOpen(false); reload()
    } catch (e: any) {
      isForbiddenError(e) ? setEditErr(PERMISSION_DENIED_MSG) : setEditErr(e.message)
    } finally { setEditSaving(false) }
  }

  if (loading) return <div className="page"><div className="loading">Loading…</div></div>
  if (error || !grn) return (
    <div className="page">
      <BackButton onClick={() => navigate(-1)} />
      <div className="empty-state" style={{ marginTop: 24 }}><FileText size={40} /><p>{error || 'Not found'}</p></div>
    </div>
  )

  const isAccessory = grn.grnKind === 'ACCESSORY'
  const unitOfCode = (code: string) =>
    fabrics.find(f => f.fabricCode === code)?.unitOfMeasure
    ?? accessories.find(a => a.accessoryCode === code)?.unitOfMeasure
    ?? 'METER'
  const totalReceived = grn.items.reduce((s, i) => s + i.receivedQuantity, 0)
  const totalValue    = grn.items.reduce((s, i) => s + i.receivedQuantity * i.unitPrice, 0)
  const totalSuffix = sharedUnitSuffix(grn.items.map(i => i.unitOfMeasure ?? unitOfCode(i.fabricCode)))

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BackButton onClick={() => navigate(-1)} />
          <div>
            <div className="page-title" style={{ marginBottom: 2 }}>{grn.grnNumber}</div>
            <span className={`badge ${statusBadge(grn.status)}`}>{grn.status}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => {
            try { exportGrnDetail(grn) } catch (e: any) { showError('Export Failed', e.message ?? 'Could not export GRN') }
          }}><Download size={16} />Export Excel</button>
          {grn.status !== 'CONFIRMED' && (
            <button className="btn btn-secondary" onClick={openEdit}>Edit GRN</button>
          )}
          {grn.status !== 'CONFIRMED' && (
            <button className="btn btn-primary" disabled={actionBusy}
              onClick={() => showConfirm('Confirm GRN', isAccessory ? 'Please ensure the accessories have been received and stored in the stockroom. This cannot be undone.' : 'Please ensure that the fabric rolls have been received and stored in the stockroom. This cannot be undone.', doConfirmGrn)}>
              {actionBusy ? 'Confirming…' : 'Confirm GRN'}
            </button>
          )}
        </div>
      </div>

      {/* ── Section 1: Summary ── */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header" style={{ borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
            Document Summary
          </h2>
        </div>
        <div style={{ padding: '16px 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: 14, columnGap: 40 }}>
          <InfoRow label="GRN Number"    value={grn.grnNumber} />
          <InfoRow label="PO Number"     value={grn.isSample ? 'SAMPLE (No PO)' : grn.poNumber} />
          <InfoRow label="Received Date" value={grn.receivedDate} />
          <InfoRow label="Purchase Party" value={grn.purchasePartyName ?? '—'} />
          <InfoRow label="Vehicle No."   value={grn.vehicleNumber ?? '—'} />
          <InfoRow label="Status"        value={grn.status} />
          <InfoRow label="Kind"          value={isAccessory ? 'Accessory' : 'Fabric'} />
          {grn.notes && <div style={{ gridColumn: '1 / -1' }}><InfoRow label="Notes" value={grn.notes} /></div>}
        </div>
        <StatsStrip>
          <DocStat label="Items"              value={grn.items.length.toString()} />
          <StatDivider />
          <DocStat label="Total Qty Received" value={`${totalReceived.toLocaleString()}${totalSuffix}`} />
          <StatDivider />
          <DocStat label="Total Value"        value={`₹${totalValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`} />
        </StatsStrip>
      </div>

      {/* ── Supplier bill ── */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header" style={{ borderBottom: '1px solid var(--border)' }}>
          <h2>Supplier Bill</h2>
          <button className="btn btn-sm btn-secondary" onClick={openBill}>{grn.bill ? 'Edit Bill' : 'Add Bill'}</button>
        </div>
        {grn.bill ? (() => {
          const b = grn.bill
          const m = (v: number) => `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
          return (
            <div style={{ padding: '16px 20px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', rowGap: 14, columnGap: 40 }}>
              <InfoRow label="Bill No" value={b.billNo} />
              <InfoRow label="Bill Date" value={b.billDate} />
              <InfoRow label="Particulars" value={b.particulars ?? '—'} />
              <InfoRow label="Qty" value={Number(b.qty).toLocaleString()} />
              <InfoRow label="Price" value={m(b.price)} />
              <InfoRow label="Amount" value={m(b.amount)} />
              <InfoRow label="Others (Ins/Packaging)" value={m(b.otherCharges)} />
              <InfoRow label="Taxable" value={m(b.taxable)} />
              <InfoRow label="GST" value={m(b.gst)} />
              <InfoRow label="R.Off" value={m(b.roundOff)} />
              <InfoRow label="Total" value={m(b.total)} />
            </div>
          )
        })() : (
          <div style={{ padding: '14px 20px', fontSize: 13, color: 'var(--text-muted)' }}>No bill entered for this GRN yet.</div>
        )}
      </div>

      {billOpen && (
        <Modal title={grn.bill ? 'Edit Bill' : 'Add Bill'} onClose={() => setBillOpen(false)} width={860}>
          <FormError message={billErr} />
          <GrnBillForm value={billForm} onChange={setBillForm} />
          <FormActions onCancel={() => setBillOpen(false)} onSave={saveBill} saving={billSaving} />
        </Modal>
      )}

      {/* ── Edit GRN Modal ── */}
      {editOpen && (
        <Modal title={`Edit GRN — ${grn.grnNumber}`} onClose={() => setEditOpen(false)} width={860}>
          <FormError message={editErr} />

          {/* Header fields */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 20 }}>
            <div className="form-group">
              <label>Received Date *</label>
              <input type="date" value={editDate} onChange={e => setEditDate(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Vehicle Number</label>
              <input value={editVehicle} onChange={e => setEditVehicle(e.target.value)} placeholder="e.g. TN 01 AB 1234" />
            </div>
            <div className="form-group" style={{ gridColumn: '1 / -1' }}>
              <label>Notes</label>
              <input value={editNotes} onChange={e => setEditNotes(e.target.value)} placeholder="Optional remarks" />
            </div>
          </div>

          {/* Items */}
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--navy)', marginBottom: 10, borderBottom: '1px solid var(--border)', paddingBottom: 6 }}>
            Received Items
          </div>

          <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
            {editLines.map((line, idx) => {
              const unit = shortUnit(line.unitOfMeasure)
              const rollsTotal = line.rolls.reduce((s, r) => s + r.quantityMeters, 0)
              const inputSt = { padding: '5px 8px', border: '1px solid var(--border)', borderRadius: 6, fontSize: 13 } as React.CSSProperties
              return (
                <div key={idx} style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--border)', padding: '12px 16px', background: '#fff' }}>
                  {/* Item header */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                    <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--navy)', color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{idx + 1}</span>
                    <span style={{ fontWeight: 700, color: 'var(--navy)', fontSize: 13 }}>{line.fabricLabel || (isAccessory ? 'Accessory line' : 'Fabric line')}</span>
                    {grn.isSample && editLines.length > 1 && (
                      <button type="button" onClick={() => setEditLines(p => p.filter((_, j) => j !== idx))}
                        style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: 4 }}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>

                  {/* Accessory line controls */}
                  {isAccessory ? (
                    <div style={{ display: 'grid', gridTemplateColumns: grn.isSample ? '1fr 130px 130px' : '130px 130px', gap: 10, alignItems: 'center' }}>
                      {grn.isSample && (
                        <div>
                          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 3 }}>Accessory</div>
                          <SearchableSelect
                            value={line.accessoryId ?? ''}
                            onChange={v => {
                              const a = accessories.find(x => x.id === v)
                              updEditLine(idx, { accessoryId: v, fabricLabel: a ? `${a.accessoryCode} — ${a.accessoryName}` : '', unitOfMeasure: a?.unitOfMeasure ?? 'PCS' })
                            }}
                            placeholder="Select accessory"
                            options={accessories.map(a => ({ value: a.id, label: `${a.accessoryCode} — ${a.accessoryName}`, sublabel: a.typeName }))}
                          />
                        </div>
                      )}
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 3 }}>Qty ({unit})</div>
                        <input type="number" min="0" step="any" value={line.receivedQty || ''} style={{ ...inputSt, width: 110, textAlign: 'right' }}
                          onChange={e => updEditLine(idx, { receivedQty: Number(e.target.value) })} />
                      </div>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 3 }}>Rate / {unit}</div>
                        <input type="number" min="0" step="any" value={line.unitPrice || ''} style={{ ...inputSt, width: 110, textAlign: 'right' }}
                          onChange={e => updEditLine(idx, { unitPrice: Number(e.target.value) })} />
                      </div>
                    </div>
                  ) : (
                    /* Fabric line controls */
                    <div>
                      {grn.isSample && (
                        <div style={{ marginBottom: 10 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 3 }}>Fabric</div>
                          <SearchableSelect
                            value={line.fabricId}
                            onChange={async v => {
                              const f = fabrics.find(x => x.id === v)
                              let startRollNo = 1
                              try { if (v) startRollNo = await fabricRollsApi.nextRollNumber(v) } catch { /* ignore */ }
                              updEditLine(idx, { fabricId: v, fabricLabel: f ? `${f.fabricCode} — ${f.fabricName}` : '', unitOfMeasure: f?.unitOfMeasure ?? 'METER', startRollNo })
                            }}
                            placeholder="Select fabric"
                            options={fabrics.map(f => ({ value: f.id, label: `${f.fabricCode} — ${f.fabricName}`, sublabel: f.fabricType }))}
                          />
                        </div>
                      )}
                      {/* Roll rows */}
                      {line.rolls.length > 0 && (
                        <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse', marginBottom: 8 }}>
                          <thead>
                            <tr>
                              <th style={{ padding: '4px 8px', textAlign: 'left', color: 'var(--text-muted)', fontWeight: 600, width: 80 }}>Roll #</th>
                              <th style={{ padding: '4px 8px', textAlign: 'left', color: 'var(--text-muted)', fontWeight: 600 }}>{unitWord(line.unitOfMeasure)} on label</th>
                              <th style={{ width: 32 }} />
                            </tr>
                          </thead>
                          <tbody>
                            {line.rolls.map((r, ri) => (
                              <tr key={ri}>
                                <td style={{ padding: '3px 8px' }}>
                                  <span style={{ display: 'inline-block', minWidth: 36, padding: '2px 8px', background: 'var(--navy)', color: '#fff', borderRadius: 10, fontFamily: 'monospace', fontWeight: 700, fontSize: 12, textAlign: 'center' }}>
                                    {line.startRollNo + ri}
                                  </span>
                                </td>
                                <td style={{ padding: '3px 8px' }}>
                                  <input type="number" step="0.01" min="0.01" placeholder="e.g. 40.80"
                                    value={r.quantityMeters || ''}
                                    onChange={e => updEditRoll(idx, ri, Number(e.target.value))}
                                    style={{ width: 140, ...inputSt }} />
                                  <span style={{ marginLeft: 6, fontSize: 12, color: 'var(--text-muted)' }}>{unit}</span>
                                </td>
                                <td>
                                  <button type="button" onClick={() => removeEditRoll(idx, ri)}
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: 4 }}>
                                    <Trash2 size={13} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <button type="button" onClick={() => addEditRoll(idx)}
                          style={{ fontSize: 12, padding: '4px 12px', cursor: 'pointer', background: '#fff', border: '1px dashed var(--navy)', color: 'var(--navy)', borderRadius: 6, fontWeight: 600 }}>
                          + Add Roll
                        </button>
                        {rollsTotal > 0 && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Total {rollsTotal.toFixed(2)} {unit}</span>}
                      </div>
                    </div>
                  )}
                  {/* Per-line notes */}
                  <div style={{ marginTop: 10 }}>
                    <input value={line.notes} onChange={e => updEditLine(idx, { notes: e.target.value })}
                      placeholder="Notes for this item (optional)"
                      style={{ ...inputSt, width: '100%' }} />
                  </div>
                </div>
              )
            })}

            {/* Add line (sample GRNs only) */}
            {grn.isSample && (
              <div style={{ padding: '8px 16px', background: '#f8fafc', borderTop: '2px solid var(--border)' }}>
                <button type="button"
                  onClick={() => setEditLines(p => [...p, { id: undefined, kind: isAccessory ? 'ACCESSORY' : 'FABRIC', fabricId: '', fabricLabel: '', accessoryId: '', receivedQty: 0, toleranceQty: 0, unitPrice: 0, unitOfMeasure: isAccessory ? 'PCS' : 'METER', notes: '', rolls: [], startRollNo: 1 }])}
                  style={{ fontSize: 12, padding: '4px 12px', cursor: 'pointer', background: '#fff', border: '1px dashed var(--navy)', color: 'var(--navy)', borderRadius: 6, fontWeight: 600 }}>
                  + Add Item
                </button>
              </div>
            )}
          </div>

          <FormActions onCancel={() => setEditOpen(false)} onSave={saveEdit} saving={editSaving} saveLabel="Save Changes" />
        </Modal>
      )}

      {/* ── Section 2: Items ── */}
      <div className="card">
        <div className="card-header">
          <h2>Received Items</h2>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{grn.items.length} line{grn.items.length !== 1 ? 's' : ''}</span>
        </div>

        {grn.items.map((item, idx) => {
          const rollTotal = item.rolls?.reduce((s, r) => s + Number(r.quantityMeters), 0) ?? 0
          const unit = shortUnit(item.unitOfMeasure ?? unitOfCode(item.fabricCode))
          return (
            <div key={item.id} style={{ borderTop: idx === 0 ? '1px solid var(--border)' : '2px solid var(--border)' }}>

              {/* ── Fabric header bar ── */}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '12px 20px', background: '#f8fafc',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <span style={{
                    width: 24, height: 24, borderRadius: '50%', background: 'var(--navy)',
                    color: '#fff', fontSize: 11, fontWeight: 700,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  }}>{idx + 1}</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--navy)' }}>{item.itemCode ?? item.fabricCode}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 1 }}>{item.itemName ?? item.fabricName}{item.accessoryType ? ` · ${item.accessoryType}` : ''}</div>
                  </div>
                  {item.colourName && (
                    <span style={{
                      fontSize: 12, padding: '2px 10px', background: '#e0e7ff', color: '#3730a3',
                      borderRadius: 20, fontWeight: 600,
                    }}>{item.colourName}</span>
                  )}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--navy)' }}>
                    {Number(item.receivedQuantity).toFixed(2)} {unit}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                    {isAccessory
                      ? (Number(item.unitPrice) > 0 ? `@ ₹${Number(item.unitPrice).toFixed(2)}` : 'No price')
                      : `${item.rolls?.length ?? 0} roll${(item.rolls?.length ?? 0) !== 1 ? 's' : ''}`}
                  </div>
                </div>
              </div>

              {/* ── Rolls table ── */}
              {isAccessory ? (
                item.notes ? <div style={{ padding: '10px 20px', fontSize: 13, color: 'var(--text-muted)' }}>{item.notes}</div> : null
              ) : item.rolls && item.rolls.length > 0 ? (
                <div style={{ padding: '0 20px 16px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
                    <colgroup>
                      <col style={{ width: '33.33%' }} />
                      <col style={{ width: '33.33%' }} />
                      <col style={{ width: '33.33%' }} />
                    </colgroup>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border)', background: '#f8fafc' }}>
                        <th style={{ padding: '9px 20px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Roll No</th>
                        <th style={{ padding: '9px 20px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Qty per roll</th>
                        <th style={{ padding: '9px 20px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {item.rolls.map((r) => {
                        const isPending = (r as any).status === 'PENDING'
                        return (
                          <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '11px 20px', fontWeight: 600, fontSize: 14, color: 'var(--navy)' }}>
                              {r.rollNumber}
                            </td>
                            <td style={{ padding: '11px 20px', fontSize: 14, fontWeight: 600, color: '#111' }}>
                              {Number(r.quantityMeters).toFixed(2)}<span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-muted)', marginLeft: 4 }}>{unit}</span>
                            </td>
                            <td style={{ padding: '11px 20px' }}>
                              <span style={{
                                fontSize: 11, padding: '3px 12px', borderRadius: 20, fontWeight: 600,
                                background: isPending ? '#fef9c3' : '#dcfce7',
                                color: isPending ? '#854d0e' : '#15803d',
                              }}>
                                {isPending ? 'Pending' : 'Available'}
                              </span>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                    <tfoot>
                      <tr style={{ background: '#f8fafc', borderTop: '2px solid var(--border)' }}>
                        <td style={{ padding: '9px 20px', fontWeight: 700, fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total</td>
                        <td style={{ padding: '9px 20px', fontWeight: 700, fontSize: 14, color: 'var(--navy)' }}>
                          {rollTotal.toFixed(2)}<span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-muted)', marginLeft: 4 }}>{unit}</span>
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <div style={{ padding: '12px 20px', fontSize: 13, color: 'var(--text-muted)' }}>No roll details recorded.</div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
