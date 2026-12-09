import { api } from './client'

export interface StageGrnReceipt {
  id: string
  receivedDate: string
  receivedQty: number
  rejectedQty: number
  notes?: string
}

export interface StageGrnItem {
  id: string
  styleName: string
  gender: string
  standard: string
  sentQty: number
  receivedQty: number
  rejectedQty: number
  pendingQty: number
  receipts: StageGrnReceipt[]
}

export interface StageGrn {
  id: string
  grnNumber: string
  sourceType: string
  sourceLabel?: string
  sourceId: string
  sourceDcNumber?: string
  schoolName?: string
  schoolOrderNumber?: string
  receivedDate: string
  notes?: string
  status: 'OPEN' | 'CLOSED' | string
  totalSent: number
  totalReceived: number
  totalRejected: number
  totalPending: number
  fullyReceived: boolean
  items: StageGrnItem[]
}

export interface CreateStageGrnRequest {
  sourceType: string
  sourceId: string
  receivedDate: string
  notes?: string
}

export interface AddReceiptsRequest {
  receivedDate: string
  lines: { itemId: string; receivedQty: number; rejectedQty: number; notes?: string }[]
}

export interface DcConfirmedSummary {
  id: string
  dcNumber: string
  schoolName?: string
}

export interface DcSourceInfo {
  sourceType: string
  label: string
  confirmedDcs: DcConfirmedSummary[]
}

export interface DcItemSummary {
  styleId: string
  styleName: string
  gender: string
  standard: string
  sentQty: number
}

export const stageGrnApi = {
  list: () => api.get<StageGrn[]>('/api/v1/stage-grn').then(r => r.data),
  getById: (id: string) => api.get<StageGrn>(`/api/v1/stage-grn/${id}`).then(r => r.data),
  sources: () => api.get<DcSourceInfo[]>('/api/v1/stage-grn/sources').then(r => r.data),
  sourceItems: (sourceType: string, dcId: string) =>
    api.get<DcItemSummary[]>(`/api/v1/stage-grn/sources/${sourceType}/${dcId}/items`).then(r => r.data),
  create: (data: CreateStageGrnRequest) => api.post<StageGrn>('/api/v1/stage-grn', data).then(r => r.data),
  addReceipts: (id: string, data: AddReceiptsRequest) => api.post<StageGrn>(`/api/v1/stage-grn/${id}/receipts`, data).then(r => r.data),
  deleteReceipt: (id: string, receiptId: string) => api.delete<StageGrn>(`/api/v1/stage-grn/${id}/receipts/${receiptId}`).then(r => r.data),
  close: (id: string) => api.post<StageGrn>(`/api/v1/stage-grn/${id}/close`).then(r => r.data),
  delete: (id: string) => api.delete(`/api/v1/stage-grn/${id}`),
}
