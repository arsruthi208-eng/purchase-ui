import { api } from './client'

/** In-house, piece-rate processes that are paid per piece and therefore need a DC. */
export type ProcessType = 'POWER_TABLE' | 'FUSING' | 'PATTI_IRONING'

export interface ProcessTypeInfo {
  type: ProcessType
  /** URL slug, also the API path segment */
  slug: string
  label: string
  /** Label of the date field on the form */
  dateLabel: string
}

export const PROCESS_TYPES: ProcessTypeInfo[] = [
  { type: 'POWER_TABLE', slug: 'power-table', label: 'Power Table', dateLabel: 'Power Table Date' },
  { type: 'FUSING', slug: 'fusing', label: 'Fusing', dateLabel: 'Fusing Date' },
  { type: 'PATTI_IRONING', slug: 'patti-ironing', label: 'Patti Ironing', dateLabel: 'Patti Ironing Date' },
]

export const processTypeBySlug = (slug?: string) => PROCESS_TYPES.find(p => p.slug === slug)

export interface ProcessDcItem {
  id: string
  styleId: string
  styleName: string
  gender: string
  standard: string
  size?: string
  quantity: number
}

export interface ProcessDc {
  id: string
  processType: ProcessType
  dcNumber: string
  schoolName?: string
  schoolOrderId: string
  schoolOrderNumber?: string
  unitDcId?: string
  unitDcNumber?: string
  deliveryDate: string
  status: string
  sentToPersonName?: string
  notes?: string
  items: ProcessDcItem[]
}

export interface CreateProcessDcRequest {
  /** Preferred: school, sales order and lines are inherited from this Unit DC. */
  unitDcId?: string
  schoolOrderId?: string
  deliveryDate: string
  sentToPersonName?: string
  notes?: string
  items: { styleId: string; gender: string; standard: string; size?: string; quantity: number; notes?: string }[]
}

export interface UpdateProcessDcRequest {
  deliveryDate: string
  sentToPersonName?: string
  notes?: string
  items: { id: string; quantity: number }[]
}

const base = (slug: string) => `/api/v1/process-dc/${slug}`

export const processDcApi = {
  list: (slug: string, schoolId?: string) =>
    api.get<ProcessDc[]>(base(slug), { params: schoolId ? { schoolId } : undefined }).then(r => r.data),
  getById: (slug: string, id: string) => api.get<ProcessDc>(`${base(slug)}/${id}`).then(r => r.data),
  create: (slug: string, data: CreateProcessDcRequest) => api.post<ProcessDc>(base(slug), data).then(r => r.data),
  update: (slug: string, id: string, data: UpdateProcessDcRequest) =>
    api.patch<ProcessDc>(`${base(slug)}/${id}`, data).then(r => r.data),
  confirm: (slug: string, id: string) => api.post<ProcessDc>(`${base(slug)}/${id}/confirm`).then(r => r.data),
  delete: (slug: string, id: string) => api.delete(`${base(slug)}/${id}`),
}
