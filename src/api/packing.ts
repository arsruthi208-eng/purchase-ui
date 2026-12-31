import { api } from './client'

export interface PackingItem {
  id: string
  styleName: string
  gender: string
  standard: string
  size?: string
  orderedQuantity?: number
  quantity: number
  balanceQuantity?: number
}

export interface PackingEntry {
  id: string
  packingNumber: string
  schoolName: string
  packingDate: string
  status: string
  manualOrderRef?: string
  schoolOrderId?: string
  schoolOrderNumber?: string
  orderListLabel?: string
  orderSubject?: string
  items: PackingItem[]
}

export interface CreatePackingItemRequest {
  styleId: string
  gender: string
  standard: string
  size?: string
  orderedQuantity?: number
  quantity: number
  notes?: string
}

export interface CreatePackingRequest {
  schoolId: string
  schoolOrderId?: string
  packingDate: string
  notes?: string
  manualOrderRef?: string
  items: CreatePackingItemRequest[]
}

export const packingApi = {
  list: (schoolId?: string) =>
    api.get<PackingEntry[]>('/api/v1/packing', { params: schoolId ? { schoolId } : undefined }).then(r => r.data),
  getById: (id: string) => api.get<PackingEntry>(`/api/v1/packing/${id}`).then(r => r.data),
  create: (data: CreatePackingRequest) => api.post<PackingEntry>('/api/v1/packing', data).then(r => r.data),
  delete: (id: string) => api.delete(`/api/v1/packing/${id}`),
  fullyPackedOrderIds: () =>
    api.get<string[]>('/api/v1/packing/fully-packed-order-ids').then(r => r.data),
  packedQuantities: (schoolOrderId: string) =>
    api.get<Record<string, number>>('/api/v1/packing/packed-quantities', { params: { schoolOrderId } }).then(r => r.data),
}
