import { useState } from 'react'
import { jobOrdersApi } from '../api/jobOrders'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'

interface Deps {
  showConfirm: (title: string, message: string, onConfirm: () => void | Promise<void>, confirmLabel?: string) => void
  showError: (title: string, message?: string) => void
  onDone: () => void
}

const metres = (v: number) => `${v.toLocaleString('en-IN', { maximumFractionDigits: 3 })} m`

/**
 * Confirmation text for a job order status change. `pendingQty` is the quantity still to be received, when known.
 * `fabricMeters` is the fabric on the job order's rolls: sent out when opening, not yet returned when closing.
 */
function confirmText(joNumber: string, party: string | undefined, from: string, to: string, pendingQty?: number, fabricMeters?: number, fusing?: boolean) {
  const forParty = party ? ` for ${party}` : ''
  if (to === 'OPEN') {
    const stock = fabricMeters && fabricMeters > 0
      ? (fusing
        ? ` ${metres(fabricMeters)} of fabric will be deducted from stock now. The new fused fabric is added to stock when its GRN is confirmed.`
        : ` ${metres(fabricMeters)} of fabric will be deducted from stock now and goes back into stock as each GRN is confirmed.`)
      : ''
    return { title: 'Open Job Order', label: 'Open', message: `Open job order ${joNumber}${forParty}? Once opened it can no longer be edited or deleted, and goods can be received against it.${stock}` }
  }
  const writeOff = fabricMeters && fabricMeters > 0
    ? (fusing
      ? ` ${metres(fabricMeters)} of fabric still with the party will be consumed (it is already deducted from stock).`
      : ` ${metres(fabricMeters)} of fabric that has not come back will be written off from stock (it is already deducted).`)
    : ''
  const notFullyReceived = from === 'OPEN' || from === 'PARTIALLY_RECEIVED'
  const pending = pendingQty && pendingQty > 0 ? ` ${pendingQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })} is still pending.` : ''
  return {
    title: 'Close Job Order', label: 'Close',
    message: `Close job order ${joNumber}${forParty}?${notFullyReceived ? ` It is not fully received yet.${pending} No further GRNs can be raised once closed.` : ' It will be marked as closed.'}${writeOff}`,
  }
}

/** Shared "Open / Close job order" flow: confirmation, busy flag, error handling. */
export function useJobOrderStatusAction({ showConfirm, showError, onDone }: Deps) {
  const [busyId, setBusyId] = useState<string | null>(null)

  const requestStatusChange = (
    jo: { id: string; joNumber: string; purchasePartyName?: string; status: string; producesFabric?: boolean },
    newStatus: 'OPEN' | 'CLOSED',
    pendingQty?: number,
    fabricMeters?: number,
  ) => {
    const t = confirmText(jo.joNumber, jo.purchasePartyName, jo.status, newStatus, pendingQty, fabricMeters, jo.producesFabric)
    showConfirm(t.title, t.message, async () => {
      setBusyId(jo.id)
      try { await jobOrdersApi.updateStatus(jo.id, newStatus); onDone() }
      catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Status Update Failed', e.message) }
      finally { setBusyId(null) }
    }, t.label)
  }

  return { requestStatusChange, busyId }
}
