import { useCallback, useEffect, useState } from 'react'
import { Plus, Pencil, Trash2 } from '../icons'
import { measurementsApi, GENDER_LABELS, type MeasureStudent, type StudentRequest } from '../api/measurements'
import { schoolsApi, type School } from '../api/schools'
import { LoadError, Modal } from '../components/ui'
import MeasureFilters from '../components/measure/MeasureFilters'
import { ErrorBanner } from '../components/measure/ErrorBanner'
import { useMeasureFilters, currentAcademicYear } from '../context/MeasureFilterContext'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { describeError, messageForField, type ErrorItem } from '../utils/measurementErrors'

type Form = Omit<StudentRequest, 'schoolId'> & { schoolId: string }

const emptyForm = (schoolId = '', academicYear = currentAcademicYear()): Form =>
  ({ schoolId, academicYear, studentName: '', admissionNo: '', gender: '', standard: '', section: '' })

export default function CpStudents() {
  const { filters } = useMeasureFilters()
  const [students, setStudents] = useState<MeasureStudent[]>([])
  const [schools, setSchools] = useState<School[]>([])
  const [standards, setStandards] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [editing, setEditing] = useState<MeasureStudent | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null)
  const { dialog, showConfirm, showError } = useAlertDialog()

  const load = useCallback(() => {
    setLoading(true); setLoadError('')
    measurementsApi.students(filters).then(setStudents).catch((e: Error) => setLoadError(e.message)).finally(() => setLoading(false))
  }, [filters])

  useEffect(load, [load])
  useEffect(() => {
    schoolsApi.list().then(setSchools).catch(() => setSchools([]))
    measurementsApi.standards().then(setStandards).catch(() => setStandards([]))
  }, [])

  const openAdd = () => { setEditing(null); setError(null); setForm(emptyForm(filters.schoolId ?? '', filters.academicYear)) }
  const openEdit = (s: MeasureStudent) => {
    setEditing(s); setError(null)
    setForm({ schoolId: s.schoolId, academicYear: s.academicYear, studentName: s.studentName, admissionNo: s.admissionNo, gender: s.gender, standard: s.standard, section: s.section })
  }

  const save = async () => {
    if (!form) return
    setSaving(true); setError(null)
    try {
      const body = { ...form, schoolId: form.schoolId || undefined }
      if (editing) await measurementsApi.updateStudent(editing.id, { ...body, expectedVersion: editing.version })
      else await measurementsApi.createStudent(body)
      setForm(null); load()
    } catch (e) { setError(describeError(e)) } finally { setSaving(false) }
  }

  const remove = (s: MeasureStudent) => showConfirm(
    'Remove student',
    `${s.studentName} will be hidden from lists. Measurements and history are kept.`,
    async () => { try { await measurementsApi.deactivateStudent(s.id); load() } catch (e) { showError('Could not remove', describeError(e).message) } },
    'Remove'
  )

  const items: ErrorItem[] = error?.items ?? []
  const fieldError = (name: string) => {
    const hit = messageForField(items, name)
    return hit ? <div className="cp-field-error">{hit.message} {hit.fix}</div> : null
  }

  return (
    <div className="page">
      {dialog}
      <div className="page-header">
        <div>
          <div className="page-title">Student Master</div>
          <div className="page-subtitle">Each student has one master measurement record. Garment values are calculated from it.</div>
        </div>
        <button className="btn btn-primary" onClick={openAdd}><Plus size={16} />Add Student</button>
      </div>

      {form && (
        <Modal title={editing ? 'Edit Student' : 'Add Student'} width={560} onClose={() => setForm(null)}>
          {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div className="form-group" style={{ gridColumn: '1 / -1' }}>
              <label>School *</label>
              <select value={form.schoolId} onChange={e => setForm({ ...form, schoolId: e.target.value })}>
                <option value="">Select school</option>
                {schools.map(s => <option key={s.id} value={s.id}>{s.schoolName}</option>)}
              </select>
              {fieldError('schoolId')}
            </div>
            <div className="form-group"><label>Student name *</label>
              <input value={form.studentName} onChange={e => setForm({ ...form, studentName: e.target.value })} />{fieldError('studentName')}</div>
            <div className="form-group"><label>Admission no / Student ID *</label>
              <input value={form.admissionNo} onChange={e => setForm({ ...form, admissionNo: e.target.value })} />{fieldError('admissionNo')}</div>
            <div className="form-group"><label>Academic year *</label>
              <input value={form.academicYear} placeholder="2026-27" onChange={e => setForm({ ...form, academicYear: e.target.value })} />{fieldError('academicYear')}</div>
            <div className="form-group"><label>Gender *</label>
              <select value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>
                <option value="">Select</option><option value="BOYS">Boys</option><option value="GIRLS">Girls</option>
              </select>{fieldError('gender')}</div>
            <div className="form-group"><label>Class *</label>
              <select value={form.standard} onChange={e => setForm({ ...form, standard: e.target.value })}>
                <option value="">Select</option>{standards.map(s => <option key={s} value={s}>{s}</option>)}
              </select>{fieldError('standard')}</div>
            <div className="form-group"><label>Section *</label>
              <input value={form.section} placeholder="A" onChange={e => setForm({ ...form, section: e.target.value.toUpperCase() })} />{fieldError('section')}</div>
          </div>
          <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn-secondary" onClick={() => setForm(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </Modal>
      )}

      <div className="card">
        <MeasureFilters />
        {loadError ? <LoadError message={loadError} onRetry={load} /> : loading ? <div className="loading">Loading…</div> : (
          <div className="cp-table-wrap">
            <table className="cp-table">
              <thead><tr>
                <th>Student</th><th>Admission no</th><th>Gender</th><th>Class</th><th>Section</th><th>School</th><th>Year</th>
                <th>Measurements</th><th style={{ width: 90 }}></th>
              </tr></thead>
              <tbody>
                {students.length === 0 ? (
                  <tr><td colSpan={9}><div className="empty-state">No students found. Change the filters, add a student, or import an Excel sheet.</div></td></tr>
                ) : students.map(s => {
                  const total = s.enteredCount + s.missingCodes.length
                  return (
                    <tr key={s.id}>
                      <td style={{ fontWeight: 600 }}>{s.studentName}</td>
                      <td>{s.admissionNo}</td>
                      <td>{GENDER_LABELS[s.gender]}</td>
                      <td>{s.standard}</td><td>{s.section}</td><td>{s.schoolName}</td><td>{s.academicYear}</td>
                      <td>
                        <span className={`badge ${s.missingCodes.length === 0 ? 'badge-success' : s.enteredCount === 0 ? 'badge-danger' : 'badge-warning'}`}>
                          {s.enteredCount} of {total} entered
                        </span>
                      </td>
                      <td>
                        <button className="btn-icon" title="Edit" onClick={() => openEdit(s)}><Pencil size={15} /></button>
                        <button className="btn-icon" title="Remove" onClick={() => remove(s)}><Trash2 size={15} /></button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
