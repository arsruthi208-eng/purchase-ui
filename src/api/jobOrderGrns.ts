import { api } from './client'

export interface JobOrderGrnSummary {
  id: string
  grnNumber: string
  jobOrderId: string
  joNumber: string
  jobTypeName: string
  purchasePartyId: string
  purchasePartyName: string
  receivedDate: string
  status: string
  itemCount: number
  totalAmount: number
  billNo?: string
  billTotal?: number
}

export interface JobOrderGrnRoll {
  rollId: string
  rollNumber: number
  sentMeters: number
  returnedMeters: number
}

export interface JobOrderGrnItem {
  id: string
  jobOrderItemId: string
  description: string
  unitOfMeasure: string
  orderedQuantity: number
  previouslyReceived: number
  balanceQuantity: number
  receivedQuantity: number
  overReceived: boolean
  unitPrice: number
  amount: number
  notes?: string
  fabricId?: string
  rolls: JobOrderGrnRoll[]
}

export interface JobOrderGrnBillRequest {
  billNo: string
  billDate: string
  particulars?: string
  qty: number
  price: number
  otherCharges: number
  gst: number
  roundOff: number
}

export interface JobOrderGrnBill extends JobOrderGrnBillRequest {
  id: string
  amount: number
  taxable: number
  total: number
}

export interface JobOrderGrnDetail {
  id: string
  grnNumber: string
  jobOrderId: string
  joNumber: string
  jobOrderStatus: string
  jobTypeName: string
  purchasePartyId: string
  purchasePartyName: string
  receivedDate: string
  vehicleNumber?: string
  notes?: string
  status: string
  items: JobOrderGrnItem[]
  totalQuantity: number
  totalAmount: number
  bill?: JobOrderGrnBill
  /** Fusing job orders: the new fabric received (free metres, no roll numbers) */
  producesFabric?: boolean
  outputFabricId?: string
  outputFabricCode?: string
  outputFabricName?: string
  outputMeters?: number[]
  outputRate?: number
  jobComplete?: boolean
}

export interface JobOrderGrnItemRequest {
  jobOrderItemId: string
  receivedQuantity: number
  unitPrice?: number
  notes?: string
  /** Fabric lines: rolls coming back with their returned metres */
  rolls?: { rollId: string; returnedMeters: number }[]
}

/** A new fused fabric master created while receiving; its code is auto-assigned. */
export interface NewOutputFabric {
  fabricName: string
  fabricType: string
  composition: number
  unitOfMeasure: string
}

export interface CreateJobOrderGrnRequest {
  jobOrderId: string
  receivedDate: string
  vehicleNumber?: string
  notes?: string
  items: JobOrderGrnItemRequest[]
  bill?: JobOrderGrnBillRequest
  /** Fusing job orders: existing fabric received, or a new one to create, plus the metres entries */
  outputFabricId?: string
  newOutputFabric?: NewOutputFabric
  outputMeters?: number[]
  outputRate?: number
  jobComplete?: boolean
}

const BASE = '/api/v1/job-order-grns'

export const jobOrderGrnsApi = {
  list: (jobOrderId?: string) =>
    api.get<JobOrderGrnSummary[]>(BASE, { params: jobOrderId ? { jobOrderId } : undefined }).then(r => r.data),
  getById: (id: string) => api.get<JobOrderGrnDetail>(`${BASE}/${id}`).then(r => r.data),
  create: (data: CreateJobOrderGrnRequest) => api.post<JobOrderGrnDetail>(BASE, data).then(r => r.data),
  update: (id: string, data: CreateJobOrderGrnRequest) => api.put<JobOrderGrnDetail>(`${BASE}/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`${BASE}/${id}`).then(r => r.data),
  saveBill: (id: string, data: JobOrderGrnBillRequest) =>
    api.put<JobOrderGrnDetail>(`${BASE}/${id}/bill`, data).then(r => r.data),
  confirm: (id: string) => api.post<JobOrderGrnDetail>(`${BASE}/${id}/confirm`).then(r => r.data),
}
