import { api } from './client'
import type { FabricRoll, RollEntry } from './fabricRolls'

export type { RollEntry }

export interface StockEntry {
  id: string
  itemType: string
  referenceId: string
  referenceName: string
  rollNumber?: number
  /** For FABRIC entries, individual roll details */
  rolls: FabricRoll[]
  quantity: number
  unitPrice: number
  unitOfMeasure?: string
  totalValue: number
  stockDate: string
  notes?: string
  status: string
}

export interface StockBalance {
  itemType: string
  referenceId: string
  referenceName: string
  balance: number
}

export interface StockBalanceSummary {
  itemType: string
  referenceId: string
  referenceName: string
  totalIn: number
  totalOut: number
  balance: number
  rollCount: number
  minStockMeters?: number
  /** Promised to DRAFT documents but not yet taken out of stock */
  reserved?: number
  /** balance - reserved */
  available?: number
  /** Fabric: metres on AVAILABLE + IN_USE rolls */
  rollTotal?: number | null
  /** Fabric: ledger balance - roll total (non-zero = mismatch) */
  drift?: number | null
}

export interface StockStatementRow {
  id: string
  date: string
  movement: 'IN' | 'OUT'
  quantity: number
  runningBalance: number
  sourceType: string
  sourceLabel: string
  docNumber?: string | null
  docId?: string | null
  route?: string | null
  party?: string | null
  detail?: string | null
  notes?: string | null
}

export interface StockStatement {
  itemType: string
  referenceId: string
  referenceName: string
  unit: string
  from?: string | null
  to?: string | null
  openingBalance: number
  totalIn: number
  totalOut: number
  closingBalance: number
  rows: StockStatementRow[]
}

export interface AccessoryAdjustment {
  id: string
  accessoryId: string
  accessoryName: string
  adjustmentDate: string
  previousQuantity: number
  newQuantity: number
  deltaQuantity: number
  reason: string
  createdBy?: string | null
}

export interface CreateAccessoryAdjustmentRequest {
  accessoryId: string
  countedQuantity: number
  adjustmentDate: string
  reason: string
}

export interface FabricReconcileRequest {
  fabricId: string
  reconciliationDate: string
  reason: string
}

export interface FabricReconcileResponse {
  id: string
  fabricId: string
  fabricName: string
  reconciliationDate: string
  previousQuantity: number
  newQuantity: number
  rollTotal: number
  deltaQuantity: number
  reason: string
  createdBy?: string | null
}

export interface CreateStockEntryRequest {
  itemType: string
  referenceId: string
  /** For accessories: the total quantity. For fabric: leave 0 (derived from rolls). */
  quantity: number
  /** For accessories: the unit price. For fabric: 0 (price is per-roll). */
  unitPrice: number
  /** Unit of measure for accessory opening stock (freeform; defaults PCS). */
  unitOfMeasure?: string
  stockDate: string
  notes?: string
  /** Populated only for FABRIC entries — one entry per physical roll */
  rolls?: RollEntry[]
}

export interface StockAdjustmentLine {
  id: string
  rollId: string
  rollNumber: number
  previousMeters: number
  newMeters: number
  deltaMeters: number
}

export interface StockAdjustment {
  id: string
  fabricId: string
  fabricName: string
  adjustmentDate: string
  reason: string
  createdBy?: string | null
  netDeltaMeters: number
  lines: StockAdjustmentLine[]
}

export interface CreateStockAdjustmentRequest {
  fabricId: string
  adjustmentDate: string
  reason: string
  lines: { rollId: string; newMeters: number }[]
}

export const stockApi = {
  list: (itemType: string) =>
    api.get<StockEntry[]>('/api/v1/stock/entries', { params: { itemType } }).then(r => r.data),
  getById: (id: string) => api.get<StockEntry>(`/api/v1/stock/entries/${id}`).then(r => r.data),
  create: (data: CreateStockEntryRequest) =>
    api.post<StockEntry>('/api/v1/stock/entries', data).then(r => r.data),
  update: (id: string, data: CreateStockEntryRequest) =>
    api.put<StockEntry>(`/api/v1/stock/entries/${id}`, data).then(r => r.data),
  listBalances: (itemType: string) =>
    api.get<StockBalanceSummary[]>('/api/v1/stock/balances', { params: { itemType } }).then(r => r.data),
  balance: (itemType: string, referenceId: string) =>
    api.get<StockBalance>('/api/v1/stock/balance', { params: { itemType, referenceId } }).then(r => r.data),
  deleteEntry: (id: string) => api.delete(`/api/v1/stock/entries/${id}`),
  createAdjustment: (data: CreateStockAdjustmentRequest) =>
    api.post<StockAdjustment>('/api/v1/stock/adjustments', data).then(r => r.data),
  listAdjustments: (fabricId: string) =>
    api.get<StockAdjustment[]>('/api/v1/stock/adjustments', { params: { fabricId } }).then(r => r.data),
  ledger: (itemType: string, referenceId: string, from?: string, to?: string) =>
    api.get<StockStatement>('/api/v1/stock/ledger', { params: { itemType, referenceId, from, to } }).then(r => r.data),
  createAccessoryAdjustment: (data: CreateAccessoryAdjustmentRequest) =>
    api.post<AccessoryAdjustment>('/api/v1/stock/accessory-adjustments', data).then(r => r.data),
  listAccessoryAdjustments: (accessoryId: string) =>
    api.get<AccessoryAdjustment[]>('/api/v1/stock/accessory-adjustments', { params: { accessoryId } }).then(r => r.data),
  reconcileFabricToRolls: (data: FabricReconcileRequest) =>
    api.post<FabricReconcileResponse>('/api/v1/stock/fabric-reconcile', data).then(r => r.data),
}
