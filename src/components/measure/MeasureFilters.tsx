import { useEffect, useState } from 'react'
import { schoolsApi, type School } from '../../api/schools'
import { measurementsApi } from '../../api/measurements'
import { useMeasureFilters } from '../../context/MeasureFilterContext'

/** School, year, class, section, gender and search: shared by every Cutting Program page. */
export default function MeasureFilters({ showSearch = true }: { showSearch?: boolean }) {
  const { filters, setFilters } = useMeasureFilters()
  const [schools, setSchools] = useState<School[]>([])
  const [standards, setStandards] = useState<string[]>([])

  useEffect(() => {
    schoolsApi.list().then(setSchools).catch(() => setSchools([]))
    measurementsApi.standards().then(setStandards).catch(() => setStandards([]))
  }, [])

  const set = (patch: Partial<typeof filters>) => setFilters({ ...filters, ...patch })
  const clean = (v: string) => (v === '' ? undefined : v)

  return (
    <div className="cp-filters">
      <div className="form-group" style={{ minWidth: 220 }}>
        <label>School</label>
        <select value={filters.schoolId ?? ''} onChange={e => set({ schoolId: clean(e.target.value) })}>
          <option value="">All schools</option>
          {schools.map(s => <option key={s.id} value={s.id}>{s.schoolName}</option>)}
        </select>
      </div>
      <div className="form-group" style={{ minWidth: 110 }}>
        <label>Academic year</label>
        <input value={filters.academicYear ?? ''} placeholder="2026-27" onChange={e => set({ academicYear: clean(e.target.value.trim()) })} />
      </div>
      <div className="form-group" style={{ minWidth: 100 }}>
        <label>Class</label>
        <select value={filters.standard ?? ''} onChange={e => set({ standard: clean(e.target.value) })}>
          <option value="">All</option>
          {standards.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div className="form-group" style={{ minWidth: 80 }}>
        <label>Section</label>
        <input value={filters.section ?? ''} placeholder="A" style={{ width: 80 }} onChange={e => set({ section: clean(e.target.value.trim().toUpperCase()) })} />
      </div>
      <div className="form-group" style={{ minWidth: 110 }}>
        <label>Gender</label>
        <select value={filters.gender ?? ''} onChange={e => set({ gender: clean(e.target.value) })}>
          <option value="">All</option>
          <option value="BOYS">Boys</option>
          <option value="GIRLS">Girls</option>
        </select>
      </div>
      {showSearch && (
        <div className="form-group" style={{ flex: 1, minWidth: 180 }}>
          <label>Search</label>
          <input value={filters.search ?? ''} placeholder="Student name or admission no" onChange={e => set({ search: clean(e.target.value) })} />
        </div>
      )}
    </div>
  )
}
