import { api } from './client'

export interface Style {
  id: string
  styleCode: string
  styleName: string
  pattern: string
  /** Metres per piece of the plain (outer) fabric */
  fabricConsumptionRate?: number
  /** Coat styles: metres per piece of the other 3 fabrics */
  liningConsumptionRate?: number
  fusingConsumptionRate?: number
  foamConsumptionRate?: number
  /** Coat styles are cut from 4 fabrics: plain, lining, fusing, double-side foam */
  coat?: boolean
  status: string
  schoolIds: string[]
  schoolNames: string[]
  createdAt: string
  updatedAt: string
}

export interface CreateStyleRequest {
  /** Leave out: the server generates the next AUSTYLE### code */
  styleCode?: string
  styleName: string
  pattern: string
  /** Metres per piece of the plain (outer) fabric */
  fabricConsumptionRate?: number
  /** Coat styles: metres per piece of the other 3 fabrics */
  liningConsumptionRate?: number
  fusingConsumptionRate?: number
  foamConsumptionRate?: number
  schoolIds?: string[]
}

export interface UpdateStyleRequest {
  styleName: string
  pattern: string
  /** Metres per piece of the plain (outer) fabric */
  fabricConsumptionRate?: number
  /** Coat styles: metres per piece of the other 3 fabrics */
  liningConsumptionRate?: number
  fusingConsumptionRate?: number
  foamConsumptionRate?: number
  schoolIds?: string[]
}

export const stylesApi = {
  list: (pattern?: string) =>
    api.get<Style[]>('/api/v1/styles', { params: pattern ? { pattern } : undefined }).then(r => r.data),
  patterns: () => api.get<string[]>('/api/v1/styles/patterns').then(r => r.data),
  create: (data: CreateStyleRequest) => api.post<Style>('/api/v1/styles', data).then(r => r.data),
  update: (id: string, data: UpdateStyleRequest) =>
    api.put<Style>(`/api/v1/styles/${id}`, data).then(r => r.data),
  deactivate: (id: string) => api.delete(`/api/v1/styles/${id}`).then(r => r.data),
}

export type CoatRole = 'PLAIN' | 'LINING' | 'FUSING' | 'FOAM'
export const COAT_ROLES: { role: CoatRole; label: string; field: 'fabricConsumptionRate' | 'liningConsumptionRate' | 'fusingConsumptionRate' | 'foamConsumptionRate' }[] = [
  { role: 'PLAIN',  label: 'Plain fabric',      field: 'fabricConsumptionRate' },
  { role: 'LINING', label: 'Lining',            field: 'liningConsumptionRate' },
  { role: 'FUSING', label: 'Fusing',            field: 'fusingConsumptionRate' },
  { role: 'FOAM',   label: 'Double side foam',  field: 'foamConsumptionRate' },
]

/** True when the style is cut from 4 fabrics (pattern or name contains COAT). */
export const isCoatStyle = (s?: Pick<Style, 'coat' | 'pattern' | 'styleName'>) =>
  !!s && (s.coat ?? /coat/i.test(`${s.pattern} ${s.styleName}`))

/** Metres per piece for one fabric role of a style. */
export const rateForRole = (s: Style | undefined, role?: string | null): number | undefined => {
  if (!s) return undefined
  const f = COAT_ROLES.find(r => r.role === role)?.field ?? 'fabricConsumptionRate'
  return s[f] ?? undefined
}
