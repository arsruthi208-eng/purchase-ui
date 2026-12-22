import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import type { StudentFilters } from '../api/measurements'

const STORAGE_KEY = 'au_measure_filters'
const ACADEMIC_YEAR_START_MONTH = 3 // April: new school year starts

/** Year pre-filled in the Cutting Program academic year fields. */
export const DEFAULT_ACADEMIC_YEAR = '2027-28'

/** The academic year in progress, written like 2026-27. */
export function currentAcademicYear(now = new Date()): string {
  const start = now.getMonth() >= ACADEMIC_YEAR_START_MONTH ? now.getFullYear() : now.getFullYear() - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

interface Ctx { filters: StudentFilters; setFilters: (f: StudentFilters) => void }
const MeasureFilterContext = createContext<Ctx | null>(null)

function load(): StudentFilters {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY)
    if (stored) return JSON.parse(stored) as StudentFilters
  } catch { /* use defaults */ }
  return { academicYear: DEFAULT_ACADEMIC_YEAR }
}

/** Keeps the chosen school, year and class while the user moves between Cutting Program pages. */
export default function MeasureFilterProvider({ children }: { children?: ReactNode }) {
  const [filters, setFilters] = useState<StudentFilters>(load)
  useEffect(() => { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(filters)) }, [filters])
  const value = useMemo(() => ({ filters, setFilters }), [filters])
  return <MeasureFilterContext.Provider value={value}>{children ?? <Outlet />}</MeasureFilterContext.Provider>
}

export function useMeasureFilters(): Ctx {
  const ctx = useContext(MeasureFilterContext)
  if (!ctx) throw new Error('useMeasureFilters must be used inside MeasureFilterProvider')
  return ctx
}
