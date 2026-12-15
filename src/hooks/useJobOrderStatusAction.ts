import { useState } from 'react'
import { jobOrdersApi } from '../api/jobOrders'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'

interface Deps {
  showConfirm: (title: string, message: string, onConfirm: () => void | Promise<void>, confirmLabel?: string) => void
  showError: (title: string, message?: string) => void
  onDone: () => void
}

/** Confirmation text for a job order status change. `pendingQty` is the quantity still to be received, when known. */
function confirmText(joNumber: string, party: string | undefined, from: string, to: string, pendingQty?: number) {
  const forParty = party ? ` for ${party}` : ''
  if (to === 'OPEN')
    return { title: 'Open Job Order', label: 'Open', message: `Open job order ${joNumber}${forParty}? Once opened it can no longer be edited or deleted, and goods can be received against it.` }
  const notFullyReceived = from === 'OPEN' || from === 'PARTIALLY_RECEIVED'
  const pending = pendingQty && pendingQty > 0 ? ` ${pendingQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })} is still pending.` : ''
  return {
    title: 'Close Job Order', label: 'Close',
    message: `Close job order ${joNumber}${forParty}?${notFullyReceived ? ` It is not fully received yet.${pending} No further GRNs can be raised once closed.` : ' It will be marked as closed.'}`,
  }
}

/** Shared "Open / Close job order" flow: confirmation, busy flag, error handling. */
export function useJobOrderStatusAction({ showConfirm, showError, onDone }: Deps) {
  const [busyId, setBusyId] = useState<string | null>(null)

  const requestStatusChange = (
    jo: { id: string; joNumber: string; purchasePartyName?: string; status: string },
    newStatus: 'OPEN' | 'CLOSED',
    pendingQty?: number,
  ) => {
    const t = confirmText(jo.joNumber, jo.purchasePartyName, jo.status, newStatus, pendingQty)
    showConfirm(t.title, t.message, async () => {
      setBusyId(jo.id)
      try { await jobOrdersApi.updateStatus(jo.id, newStatus); onDone() }
      catch (e: any) { isForbiddenError(e) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Status Update Failed', e.message) }
      finally { setBusyId(null) }
    }, t.label)
  }

  return { requestStatusChange, busyId }
}
