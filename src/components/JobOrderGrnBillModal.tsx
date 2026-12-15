import { useState } from 'react'
import { Modal, FormError, FormActions } from './ui'
import { GrnBillForm, emptyBill, billFromExisting, billToRequest, type BillFormState } from './GrnBillForm'
import { jobOrderGrnsApi, type JobOrderGrnDetail } from '../api/jobOrderGrns'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'

/** Add / edit the party bill of a job order GRN. */
export function JobOrderGrnBillModal({ grn, onClose, onSaved }: {
  grn: JobOrderGrnDetail
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<BillFormState>(() => {
    if (grn.bill) return billFromExisting(grn.bill)
    const price = grn.items.length === 1 ? grn.items[0].unitPrice : 0
    return { ...emptyBill(grn.receivedDate), qty: String(grn.totalQuantity), price: price ? String(price) : '', particulars: `${grn.jobTypeName} job work - ${grn.joNumber}` }
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    if (!form.billNo.trim()) { setError('Bill No is required'); return }
    if (!form.billDate) { setError('Bill Date is required'); return }
    setSaving(true); setError('')
    try { await jobOrderGrnsApi.saveBill(grn.id, billToRequest(form)); onSaved() }
    catch (e: any) { setError(isForbiddenError(e) ? PERMISSION_DENIED_MSG : e.message) }
    finally { setSaving(false) }
  }

  return (
    <Modal title={grn.bill ? 'Edit Bill' : 'Add Bill'} onClose={onClose} width={860}>
      <FormError message={error} />
      <GrnBillForm value={form} onChange={setForm} qtyLabel="Qty" />
      <FormActions onCancel={onClose} onSave={save} saving={saving} />
    </Modal>
  )
}
