import { useEffect, useRef, useState } from 'react'
import {
  measurementsApi, type GarmentRow, type GarmentType, type ImportCommit, type ImportPreview, type ImportRequest, type MeasurementField,
} from '../api/measurements'
import { schoolsApi, type School } from '../api/schools'
import MeasureFilters from '../components/measure/MeasureFilters'
import { ErrorBanner, InfoBanner } from '../components/measure/ErrorBanner'
import { useMeasureFilters, currentAcademicYear } from '../context/MeasureFilterContext'
import { describeError } from '../utils/measurementErrors'
import { downloadImportErrors, downloadImportTemplate, exportGarmentWorkbook, parseImportFile } from '../utils/measurementExcel'

const STEPS = ['Upload', 'Review', 'Confirm', 'Done']
type Described = ReturnType<typeof describeError>

function ImportSection() {
  const [schools, setSchools] = useState<School[]>([])
  const [fields, setFields] = useState<MeasurementField[]>([])
  const [schoolId, setSchoolId] = useState('')
  const [year, setYear] = useState(currentAcademicYear())
  const [step, setStep] = useState(0)
  const [request, setRequest] = useState<ImportRequest | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [problemsOnly, setProblemsOnly] = useState(true)
  const [result, setResult] = useState<ImportCommit | null>(null)
  const [error, setError] = useState<Described | null>(null)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    schoolsApi.list().then(setSchools).catch(() => setSchools([]))
    measurementsApi.fields().then(setFields).catch(() => setFields([]))
  }, [])

  const reset = () => { setStep(0); setRequest(null); setPreview(null); setAcknowledged(false); setResult(null); setError(null); if (fileInput.current) fileInput.current.value = '' }

  const onFile = async (file?: File) => {
    if (!file) return
    setError(null)
    if (!schoolId) { setError({ message: 'Choose a school first.', fix: 'Select the school these students belong to, then upload the file again.', items: [] }); return }
    if (!year.trim()) { setError({ message: 'Type the academic year first.', fix: 'For example 2026-27.', items: [] }); return }
    setBusy(true)
    try {
      const parsed = await parseImportFile(file)
      const body: ImportRequest = { ...parsed, schoolId, academicYear: year.trim() }
      setPreview(await measurementsApi.previewImport(body)); setRequest(body); setStep(1)
    } catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }

  const commit = async () => {
    if (!request) return
    setBusy(true); setError(null)
    try { setResult(await measurementsApi.commitImport({ ...request, acknowledged })); setStep(3) }
    catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }

  const blocked = !!preview && (preview.fileIssues.some(i => i.severity === 'ERROR') || preview.okRows + preview.warningRows === 0)
  const shownRows = preview?.rows.filter(r => !problemsOnly || r.status !== 'OK') ?? []

  return (
    <div className="card" style={{ padding: 20, marginBottom: 20 }}>
      <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Import from Excel</div>
      <div className="text-muted" style={{ fontSize: 13, marginBottom: 14 }}>Nothing is saved until you have reviewed the checks and confirmed.</div>
      <div className="cp-steps">{STEPS.map((s, i) => <span key={s} className={`cp-step ${i === step ? 'active' : i < step ? 'done' : ''}`}>{i + 1}. {s}</span>)}</div>
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} onClose={() => setError(null)} />}

      {step === 0 && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, maxWidth: 560 }}>
            <div className="form-group"><label>School *</label>
              <select value={schoolId} onChange={e => setSchoolId(e.target.value)}>
                <option value="">Select school</option>{schools.map(s => <option key={s.id} value={s.id}>{s.schoolName}</option>)}</select></div>
            <div className="form-group"><label>Academic year *</label><input value={year} onChange={e => setYear(e.target.value)} /></div>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-secondary" onClick={() => downloadImportTemplate(fields)} disabled={fields.length === 0}>Download template</button>
            <button className="btn btn-primary" onClick={() => fileInput.current?.click()} disabled={busy}>{busy ? 'Checking file…' : 'Choose Excel file'}</button>
            <input ref={fileInput} type="file" accept=".xlsx,.xls" hidden onChange={e => onFile(e.target.files?.[0])} />
          </div>
        </>
      )}

      {step === 1 && preview && (
        <>
          <div className="stat-grid" style={{ marginBottom: 12 }}>
            <div className="stat-card"><div className="stat-label">Rows in file</div><div className="stat-value">{preview.totalRows}</div></div>
            <div className="stat-card"><div className="stat-label">Ready</div><div className="stat-value" style={{ color: '#15803d' }}>{preview.okRows}</div></div>
            <div className="stat-card"><div className="stat-label">With warnings</div><div className="stat-value" style={{ color: '#b45309' }}>{preview.warningRows}</div><div className="stat-sub">will be saved</div></div>
            <div className="stat-card"><div className="stat-label">With errors</div><div className="stat-value" style={{ color: '#b91c1c' }}>{preview.errorRows}</div><div className="stat-sub">will not be saved</div></div>
          </div>
          {preview.fileIssues.map((i, n) => i.severity === 'ERROR'
            ? <ErrorBanner key={n} message={i.message} fix={i.fix} />
            : <InfoBanner key={n} tone="warning">{i.message} {i.fix}</InfoBanner>)}
          <label className="flex gap-2" style={{ fontSize: 14, margin: '8px 0', alignItems: 'center' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={problemsOnly} onChange={e => setProblemsOnly(e.target.checked)} />Show only rows with problems
          </label>
          <div className="cp-table-wrap" style={{ maxHeight: 340 }}>
            <table className="cp-table">
              <thead><tr><th>Row</th><th>Student</th><th>Result</th><th>Problems and what to do</th></tr></thead>
              <tbody>{shownRows.length === 0
                ? <tr><td colSpan={4}><div className="empty-state">{problemsOnly ? 'No row has a problem.' : 'No rows.'}</div></td></tr>
                : shownRows.map(r => (
                  <tr key={r.rowNumber}>
                    <td>{r.rowNumber}</td><td>{r.studentName ?? '—'}{r.admissionNo ? ` (${r.admissionNo})` : ''}</td>
                    <td><span className={`badge ${r.status === 'OK' ? 'badge-success' : r.status === 'WARNING' ? 'badge-warning' : 'badge-danger'}`}>{r.status === 'OK' ? 'Ready' : r.status === 'WARNING' ? 'Warning' : 'Error'}</span></td>
                    <td>{r.issues.map((i, n) => <div key={n} style={{ color: i.severity === 'ERROR' ? '#b91c1c' : '#b45309', fontSize: 13 }}>{i.message} <span className="text-muted">{i.fix}</span></div>)}</td>
                  </tr>))}</tbody>
            </table>
          </div>
          <div className="flex gap-2 mt-4">
            <button className="btn btn-secondary" onClick={reset}>Choose another file</button>
            {(preview.errorRows > 0 || preview.fileIssues.length > 0) && <button className="btn btn-secondary" onClick={() => downloadImportErrors(preview.fileIssues, preview.rows)}>Download problems as Excel</button>}
            <button className="btn btn-primary" disabled={blocked} onClick={() => setStep(2)}>Continue</button>
          </div>
          {blocked && <div className="cp-field-error" style={{ marginTop: 8 }}>Nothing can be imported yet. Fix the file as described above and upload it again.</div>}
        </>
      )}

      {step === 2 && preview && (
        <>
          <InfoBanner>
            {preview.okRows + preview.warningRows} student{preview.okRows + preview.warningRows === 1 ? '' : 's'} will be saved
            ({preview.newStudents} new). {preview.errorRows > 0 && <b>{preview.errorRows} row{preview.errorRows === 1 ? '' : 's'} with errors will be left out.</b>}
          </InfoBanner>
          <label className="cp-checkbox">
            <input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} />
            <span>I have reviewed the checks. Save the valid rows{preview.errorRows > 0 ? ' and skip the rows with errors' : ''}.</span>
          </label>
          <div className="flex gap-2 mt-4">
            <button className="btn btn-secondary" onClick={() => setStep(1)}>Back</button>
            <button className="btn btn-primary" disabled={!acknowledged || busy} onClick={commit}>{busy ? 'Saving…' : 'Confirm Import'}</button>
          </div>
        </>
      )}

      {step === 3 && result && (
        <>
          <InfoBanner tone="success">{result.message}</InfoBanner>
          <div className="text-muted" style={{ fontSize: 14 }}>{result.savedRows} of {result.totalRows} rows saved, {result.skippedRows} skipped, {result.createdStudents} new students.</div>
          <button className="btn btn-primary mt-4" onClick={reset}>Import another file</button>
        </>
      )}
    </div>
  )
}

const GARMENT_TYPES: GarmentType[] = ['SHIRT', 'PANT', 'COAT', 'PINAFORE_SKIRT']

function ExportSection() {
  const { filters } = useMeasureFilters()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null)
  const [error, setError] = useState<Described | null>(null)

  const run = async () => {
    setBusy(true); setError(null); setMessage(null)
    try {
      const [students, ...garments] = await Promise.all([measurementsApi.students(filters), ...GARMENT_TYPES.map(t => measurementsApi.garment(t, filters))])
      const byGarment: Partial<Record<GarmentType, GarmentRow[]>> = {}
      GARMENT_TYPES.forEach((t, i) => { byGarment[t] = garments[i] })
      const stamp = new Date().toISOString().slice(0, 10)
      const summary = exportGarmentWorkbook(byGarment, `garment-measurements-${stamp}.xlsx`)
      if (summary.studentRows === 0) {
        setMessage({ tone: 'warning', text: `Nothing to export. None of the ${students.length} selected students has a garment style yet.` })
      } else {
        const left = students.length - summary.studentRows
        setMessage({
          tone: left > 0 ? 'warning' : 'success',
          text: `Exported ${summary.studentRows} of ${students.length} selected students in ${summary.sheets} sheets.${left > 0 ? ` ${left} student${left === 1 ? ' has' : 's have'} no garment style yet, so ${left === 1 ? 'is' : 'are'} not in the file.` : ''}`,
        })
      }
    } catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }

  return (
    <div className="card" style={{ padding: 0 }}>
      <div style={{ padding: '20px 20px 0' }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Export to Excel</div>
        <div className="text-muted" style={{ fontSize: 13 }}>Separate sheets for Shirt, Pant, Coat and Pinafore &amp; Skirt, plus one combined sheet. Calculated values are blue, edited values are purple, missing values are yellow.</div>
      </div>
      <MeasureFilters showSearch={false} />
      <div style={{ padding: 20 }}>
        {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
        {message && <InfoBanner tone={message.tone}>{message.text}</InfoBanner>}
        <button className="btn btn-primary" onClick={run} disabled={busy}>{busy ? 'Preparing…' : 'Export to Excel'}</button>
      </div>
    </div>
  )
}

export default function CpImportExport() {
  return (
    <div className="page">
      <div className="page-header"><div>
        <div className="page-title">Import / Export</div>
        <div className="page-subtitle">Bring student measurements in from Excel and take garment measurements out for the cutting team.</div></div></div>
      <ImportSection />
      <ExportSection />
    </div>
  )
}
