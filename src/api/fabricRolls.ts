import { api } from './client'

export interface FabricRoll {
  id: string
  rollNumber: number
  quantityMeters: number
  unitPrice: number
  status: 'AVAILABLE' | 'IN_USE' | 'WITH_PARTY' | 'CONSUMED'
  /** Quantity this roll gave to a confirmed cutting line (absent for older DCs) */
  consumedQuantity?: number | null
  /** consumedQuantity was rebuilt for a DC confirmed before per-roll tracking */
  consumedEstimated?: boolean
  /** Cutting DC number that holds this roll IN_USE (e.g. "AUCU082") */
  reservedByCuttingNumber?: string | null
  /** Status of that cutting DC ("DRAFT" | "CONFIRMED") */
  reservedByCuttingStatus?: string | null
}

/** Row entry the user fills while creating an opening stock or GRN entry */
export interface RollEntry {
  quantityMeters: number
  unitPrice: number
  /** Present when editing a roll that already exists. */
  id?: string
  rollNumber?: number
}

export const fabricRollsApi = {
  /** All AVAILABLE rolls for a fabric (used in Cutting DC roll selector) */
  available: (fabricId: string): Promise<FabricRoll[]> =>
    api.get<FabricRoll[]>('/api/v1/fabric-rolls/available', { params: { fabricId } }).then(r => r.data),

  /** All non-consumed rolls (AVAILABLE + IN_USE) — used in picker to show reserved rolls too */
  allActive: (fabricId: string): Promise<FabricRoll[]> =>
    api.get<FabricRoll[]>('/api/v1/fabric-rolls/all', { params: { fabricId } }).then(r => r.data),

  /** Next roll number for a fabric (preview only – actual assignment happens on save) */
  nextRollNumber: (fabricId: string): Promise<number> =>
    api.get<{ nextRollNumber: number }>('/api/v1/fabric-rolls/next-roll-number', { params: { fabricId } })
       .then(r => r.data.nextRollNumber),
}
