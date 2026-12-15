import { api } from './client'

export interface JobOrderType {
  id: string
  name: string
  builtin: boolean
}

export interface JobOrderSummary {
  id: string
  joNumber: string
  purchasePartyId: string
  purchasePartyName: string
  jobTypeId: string
  jobTypeName: string
  schoolOrderId?: string
  schoolOrderNumber?: string
  schoolName?: string
  joDate: string
  expectedDeliveryDate?: string
  status: string
  itemCount: number
  grandTotal: number
}

export interface JobOrderItem {
  id: string
  lineNo: number
  description: string
  unitOfMeasure: string
  orderedQuantity: number
  unitPrice: number
  /** Computed by the server: ordered quantity x unit price */
  amount: number
  receivedQuantity: number
  balanceQuantity: number
  status: string
}

export interface JobOrderDetail {
  id: string
  joNumber: string
  purchasePartyId: string
  purchasePartyName: string
  jobTypeId: string
  jobTypeName: string
  schoolOrderId?: string
  schoolOrderNumber?: string
  schoolName?: string
  joDate: string
  expectedDeliveryDate?: string
  deliveryAddress?: string
  notes?: string
  status: string
  items: JobOrderItem[]
  totalQuantity: number
  grandTotal: number
}

export interface JobOrderLineRequest {
  description: string
  unitOfMeasure: string
  orderedQuantity: number
  unitPrice: number
}

export interface CreateJobOrderRequest {
  purchasePartyId: string
  /** Existing type id, or customJobType to create one on the fly */
  jobTypeId?: string
  customJobType?: string
  /** Sales order the lines were copied from (optional) */
  schoolOrderId?: string
  joDate: string
  expectedDeliveryDate?: string
  deliveryAddress?: string
  notes?: string
  items: JobOrderLineRequest[]
}

const BASE = '/api/v1/job-orders'

export const jobOrdersApi = {
  list: (status?: string) =>
    api.get<JobOrderSummary[]>(BASE, { params: status ? { status } : undefined }).then(r => r.data),
  getById: (id: string) => api.get<JobOrderDetail>(`${BASE}/${id}`).then(r => r.data),
  create: (data: CreateJobOrderRequest) => api.post<JobOrderDetail>(BASE, data).then(r => r.data),
  update: (id: string, data: CreateJobOrderRequest) => api.put<JobOrderDetail>(`${BASE}/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`${BASE}/${id}`).then(r => r.data),
  updateStatus: (id: string, status: string) =>
    api.patch<JobOrderDetail>(`${BASE}/${id}/status`, null, { params: { status } }).then(r => r.data),
}

export const jobOrderTypesApi = {
  list: () => api.get<JobOrderType[]>('/api/v1/job-order-types').then(r => r.data),
  create: (name: string) => api.post<JobOrderType>('/api/v1/job-order-types', { name }).then(r => r.data),
}
