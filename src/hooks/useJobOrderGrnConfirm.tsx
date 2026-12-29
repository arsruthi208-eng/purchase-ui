import { useState } from 'react'
import { jobOrderGrnsApi, type JobOrderGrnDetail } from '../api/jobOrderGrns'
import { formatInr, formatQty } from '../utils/jobOrderCalc'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'

interface Deps {
  showConfirm: (title: string, message: string, onConfirm: () => void | Promise<void>, confirmLabel?: string, details?: React.ReactNode) => void
  showError: (title: string, message?: string) => void
  onDone: () => void
}

/** Shared "Confirm GRN" flow for list and detail: shows what will be received, flags over-receipt, guards double clicks. */
export function useJobOrderGrnConfirm({ showConfirm, showError, onDone }: Deps) {
  const [busyId, setBusyId] = useState<string | null>(null)

  const requestConfirm = (grn: JobOrderGrnDetail) => {
    const over = grn.items.filter(i => i.overReceived)
    const details = (
      <div style={{ fontSize: 13 }}>
        <div>Received quantity: <strong>{formatQty(grn.totalQuantity)}</strong></div>
        <div>Amount: <strong>{formatInr(grn.totalAmount)}</strong></div>
        {over.length > 0 && (
          <div style={{ marginTop: 8, padding: '8px 10px', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 6, color: '#92400e' }}>
            Received more than the balance on: {over.map(i => i.description).join(', ')}.
          </div>
        )}
      </div>
    )
    showConfirm(
      'Confirm Job Order GRN',
      grn.producesFabric
        ? `Confirm ${grn.grnNumber} against ${grn.joNumber}? ${formatQty(grn.totalQuantity)} m of ${grn.outputFabricCode ?? ''} ${grn.outputFabricName ?? ''} will be added to stock as new rolls.${grn.jobComplete ? ' The fabrics sent will be consumed and the job order marked as received.' : ''} This cannot be undone.`
        : `Confirm ${grn.grnNumber} against ${grn.joNumber}? This updates the job order's received quantities and cannot be undone. Fabric lines go back into stock with the metres returned; other lines do not affect stock.`,
      async () => {
        setBusyId(grn.id)
        try { await jobOrderGrnsApi.confirm(grn.id); onDone() }
        catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Confirm Failed', e.message) }
        finally { setBusyId(null) }
      },
      'Confirm GRN',
      details,
    )
  }

  return { requestConfirm, busyId }
}
