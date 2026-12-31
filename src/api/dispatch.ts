import { api } from './client'

export interface DispatchItem {
  id: string
  styleName: string
  schoolOrderId?: string
  schoolOrderNumber?: string
  gender: string
  standard: string
  quantity: number
}

export interface DispatchEntry {
  id: string
  dispatchNumber: string
  schoolName: string
  dispatchDate: string
  deliveryMode: string
  vehicleNumber?: string
  driverName?: string
  lrNumber?: string
  parcelService?: string
  bundleCount?: number
  deliveryAddress?: string
  status: string
  items: DispatchItem[]
}

export interface CreateDispatchItemRequest {
  styleId: string
  schoolOrderId?: string
  gender: string
  standard: string
  quantity: number
  notes?: string
}

export interface CreateDispatchRequest {
  schoolId: string
  packingEntryId?: string
  dispatchDate: string
  deliveryMode: 'DIRECT' | 'PARCEL'
  vehicleNumber?: string
  driverName?: string
  lrNumber?: string
  parcelService?: string
  bundleCount?: number
  deliveryAddress?: string
  notes?: string
  items: CreateDispatchItemRequest[]
}

export const dispatchApi = {
  list: (schoolId?: string) =>
    api.get<DispatchEntry[]>('/api/v1/dispatch', { params: schoolId ? { schoolId } : undefined }).then(r => r.data),
  getById: (id: string) => api.get<DispatchEntry>(`/api/v1/dispatch/${id}`).then(r => r.data),
  create: (data: CreateDispatchRequest) => api.post<DispatchEntry>('/api/v1/dispatch', data).then(r => r.data),
  dispatch: (id: string) => api.post<DispatchEntry>(`/api/v1/dispatch/${id}/dispatch`).then(r => r.data),
  delete: (id: string) => api.delete(`/api/v1/dispatch/${id}`),
  fullyDispatchedOrderIds: () =>
    api.get<string[]>('/api/v1/dispatch/fully-dispatched-order-ids').then(r => r.data),
}
