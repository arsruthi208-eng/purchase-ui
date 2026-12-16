import { api } from './client'

export interface IroningDc {
  stitchingUnitId?: string
  id: string
  dcNumber: string
  stitchingUnitName: string
  schoolName?: string
  schoolOrderId?: string
  schoolOrderNumber?: string
  unitDcId?: string
  unitDcNumber?: string
  orderListLabel?: string
  orderSubject?: string
  deliveryDate: string
  status: string
  sentToPersonName?: string
  items: { id: string; styleId: string; styleName: string; gender: string; standard: string; size?: string; quantity: number }[]
}

export interface CreateIroningDcRequest {
  /** Preferred: unit, school, sales order and lines are inherited from this Unit DC. */
  unitDcId?: string
  stitchingUnitId?: string
  schoolOrderId?: string
  deliveryDate: string
  notes?: string
  sentToPersonName?: string
  items: { styleId: string; gender: string; standard: string; size?: string; quantity: number; notes?: string }[]
}

export interface UpdateIroningDcRequest {
  stitchingUnitId?: string
  deliveryDate: string
  sentToPersonName?: string
  notes?: string
  items: { id: string; quantity: number }[]
}

export const ironingDcApi = {
  list: (schoolId?: string) =>
    api.get<IroningDc[]>('/api/v1/ironing-dc', { params: schoolId ? { schoolId } : undefined }).then(r => r.data),
  getById: (id: string) => api.get<IroningDc>(`/api/v1/ironing-dc/${id}`).then(r => r.data),
  create: (data: CreateIroningDcRequest) => api.post<IroningDc>('/api/v1/ironing-dc', data).then(r => r.data),
  update: (id: string, data: UpdateIroningDcRequest) => api.patch<IroningDc>(`/api/v1/ironing-dc/${id}`, data).then(r => r.data),
  confirm: (id: string) => api.post<IroningDc>(`/api/v1/ironing-dc/${id}/confirm`).then(r => r.data),
  delete: (id: string) => api.delete(`/api/v1/ironing-dc/${id}`),
}
