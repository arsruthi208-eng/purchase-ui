import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { measurementsApi, type ApplyPreview, type GarmentStyle, type StudentFilters } from '../../api/measurements'
import { schoolsApi, type School } from '../../api/schools'
import { Modal } from '../ui'
import { ErrorBanner, InfoBanner } from './ErrorBanner'
import { describeError } from '../../utils/measurementErrors'

/**
 * Give a style to a school/class and calculate it. The user always sees what will change first,
 * and must tick the confirmation box before anything is saved.
 */
export default function ApplyDialog({ style, initial, onClose, onDone }: {
  style: GarmentStyle; initial: StudentFilters; onClose: () => void; onDone: (message: string) => void
}) {
  const [cohort, setCohort] = useState<StudentFilters>(initial)
  const [schools, setSchools] = useState<School[]>([])
  const [standards, setStandards] = useState<string[]>([])
  const [preview, setPreview] = useState<ApplyPreview | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null)

  useEffect(() => {
    schoolsApi.list().then(setSchools).catch(() => setSchools([]))
    measurementsApi.standards().then(setStandards).catch(() => setStandards([]))
  }, [])

  const change = (patch: Partial<StudentFilters>) => { setCohort({ ...cohort, ...patch }); setPreview(null); setAcknowledged(false) }
  const clean = (v: string) => (v === '' ? undefined : v)
  const request = { schoolId: cohort.schoolId, academicYear: cohort.academicYear, standard: cohort.standard, section: cohort.section }

  const runPreview = async () => {
    setBusy(true); setError(null)
    try { setPreview(await measurementsApi.previewApply(style.id, request)) } catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }

  const apply = async () => {
    setBusy(true); setError(null)
    try { const r = await measurementsApi.apply(style.id, { ...request, acknowledged }); onDone(r.message) }
    catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }

  const blocked = (preview?.unconfirmedLabels.length ?? 0) > 0 || (preview?.studentCount ?? 0) === 0

  return (
    <Modal title={`Apply ${style.name}`} width={760} onClose={onClose}>
      <div className="text-muted" style={{ marginBottom: 12, fontSize: 14 }}>
        Choose who gets this style. You will see exactly what changes before anything is saved.
      </div>
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 12 }}>
        <div className="form-group"><label>School</label>
          <select value={cohort.schoolId ?? ''} onChange={e => change({ schoolId: clean(e.target.value) })}>
            <option value="">All schools</option>{schools.map(s => <option key={s.id} value={s.id}>{s.schoolName}</option>)}
          </select></div>
        <div className="form-group"><label>Academic year</label>
          <input value={cohort.academicYear ?? ''} onChange={e => change({ academicYear: clean(e.target.value.trim()) })} /></div>
        <div className="form-group"><label>Class</label>
          <select value={cohort.standard ?? ''} onChange={e => change({ standard: clean(e.target.value) })}>
            <option value="">All</option>{standards.map(s => <option key={s} value={s}>{s}</option>)}
          </select></div>
        <div className="form-group"><label>Section</label>
          <input value={cohort.section ?? ''} onChange={e => change({ section: clean(e.target.value.trim().toUpperCase()) })} /></div>
      </div>
      <button className="btn btn-secondary" onClick={runPreview} disabled={busy}>{busy && !preview ? 'Checking…' : 'Show what will change'}</button>

      {preview && (
        <div style={{ marginTop: 16 }}>
          {preview.unconfirmedLabels.length > 0 && (
            <ErrorBanner message={`These formulas are not confirmed yet: ${preview.unconfirmedLabels.join(', ')}.`}
              fix="Open Formula Management, review the formulas and press Confirm. Then come back here." />
          )}
          {preview.studentCount === 0 && (
            <InfoBanner tone="warning">No students match. Check the school, class and section, and that the style suits their gender and class.</InfoBanner>
          )}
          <div className="stat-grid" style={{ marginBottom: 12 }}>
            <div className="stat-card"><div className="stat-label">Students</div><div className="stat-value">{preview.studentCount}</div></div>
            <div className="stat-card"><div className="stat-label">Values change</div><div className="stat-value">{preview.changedCount}</div><div className="stat-sub">students</div></div>
            <div className="stat-card"><div className="stat-label">Left blank</div><div className="stat-value" style={{ color: preview.blankCount ? '#b45309' : undefined }}>{preview.blankCount}</div><div className="stat-sub">missing or not calculable</div></div>
            <div className="stat-card"><div className="stat-label">Skipped</div><div className="stat-value">{preview.skippedCount}</div><div className="stat-sub">do not fit this style</div></div>
          </div>
          {preview.skippedCount > 0 && (
            <details style={{ marginBottom: 12 }}><summary style={{ cursor: 'pointer' }}>Why {preview.skippedCount} student{preview.skippedCount === 1 ? ' was' : 's were'} skipped</summary>
              <ul style={{ fontSize: 13, color: 'var(--text-muted)' }}>{preview.skippedReasons.slice(0, 30).map((r, i) => <li key={i}>{r}</li>)}</ul></details>
          )}
          {preview.students.length > 0 && (
            <div className="cp-table-wrap" style={{ maxHeight: 260 }}>
              <table className="cp-table">
                <thead><tr><th>Student</th><th>Measurement</th><th>Was</th><th>Becomes</th></tr></thead>
                <tbody>{preview.students.flatMap(s => s.changes.length === 0
                  ? [<tr key={s.studentId}><td>{s.studentName} ({s.standard}-{s.section})</td><td colSpan={3} className="text-muted">No change, {s.blankCount} blank</td></tr>]
                  : s.changes.map(c => (
                    <tr key={s.studentId + c.fieldCode}>
                      <td>{s.studentName} ({s.standard}-{s.section})</td><td>{c.fieldLabel}</td>
                      <td>{c.oldValue ?? '—'}</td>
                      <td className={c.newValue === '(blank)' ? 'cp-missing' : 'cp-calculated'}>{c.newValue}</td>
                    </tr>)))}</tbody>
              </table>
            </div>
          )}
          <label className="cp-checkbox" style={{ marginTop: 14 }}>
            <input type="checkbox" checked={acknowledged} disabled={blocked} onChange={e => setAcknowledged(e.target.checked)} />
            <span>I have checked the values above and the formulas used for <b>{style.name}</b>. Apply them to {preview.studentCount} student{preview.studentCount === 1 ? '' : 's'}.
              {' '}<Link to="/cutting-program/formulas" onClick={onClose}>View formulas</Link></span>
          </label>
        </div>
      )}
      <div className="flex gap-2 mt-4" style={{ justifyContent: 'flex-end' }}>
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!preview || blocked || !acknowledged || busy} onClick={apply}>{busy && preview ? 'Applying…' : 'Confirm and Apply'}</button>
      </div>
    </Modal>
  )
}
