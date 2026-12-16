import { api } from './client'

/** Mirrors the backend DcDepartment enum: one source can be used by one confirmed DC per department. */
export type DcDepartment =
  | 'UNIT' | 'STITCHING' | 'IRONING' | 'CHECKING' | 'ACCESSORY'
  | 'PROCESS_POWER_TABLE' | 'PROCESS_FUSING' | 'PROCESS_PATTI_IRONING'

/** Process DC pages are addressed by URL slug (e.g. "power-table"). */
export const processDepartment = (slug: string): DcDepartment =>
  `PROCESS_${slug.replace(/-/g, '_').toUpperCase()}` as DcDepartment

export const dcSourcesApi = {
  /** Ids of sources (cutting order / unit DC / sales order) already used by a confirmed DC of the department. */
  used: (department: DcDepartment) =>
    api.get<string[]>('/api/v1/dc-sources/used', { params: { department } }).then(r => r.data),
}
