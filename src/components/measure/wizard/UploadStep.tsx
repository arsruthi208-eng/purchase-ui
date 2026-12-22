import { useEffect, useRef, useState } from 'react'
import { measurementsApi, type MeasurementField, type MeasurementList } from '../../../api/measurements'
import { schoolsApi, type School } from '../../../api/schools'
import { ErrorBanner, InfoBanner } from '../ErrorBanner'
import { DEFAULT_ACADEMIC_YEAR } from '../../../context/MeasureFilterContext'
import { describeError } from '../../../utils/measurementErrors'
import { planSheet, readWorkbook, type SheetPlan } from '../../../utils/measurementWorkbook'
import { downloadImportTemplate } from '../../../utils/measurementExcel'
import type { StepProps } from './wizardTypes'
import ListsPanel from './ListsPanel'

/** Step 1: school, year and the Excel file. Every sheet is listed so the user picks which to use (all classes, or only some). */
export default function UploadStep({ state, update, next }: StepProps) {
  const [schools, setSchools] = useState<School[]>([])
  const [fields, setFields] = useState<MeasurementField[]>([])
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null)
  const [busy, setBusy] = useState(false)
  const [lists, setLists] = useState<MeasurementList[]>([])
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    schoolsApi.list().then(setSchools).catch(() => setSchools([]))
    measurementsApi.fields().then(setFields).catch(() => setFields([]))
    if (!state.academicYear) update({ academicYear: DEFAULT_ACADEMIC_YEAR })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const loadLists = () => {
    if (!state.schoolId || !state.academicYear.trim()) { setLists([]); return }
    measurementsApi.lists(state.schoolId, state.academicYear.trim()).then(found => {
      setLists(found)
      const nextNo = String(found.reduce((m, l) => Math.max(m, l.listNo), 0) + 1)
      if (!state.listNo || found.some(l => String(l.listNo) === state.listNo)) update({ listNo: nextNo })
    }).catch(() => setLists([]))
  }
  useEffect(loadLists, [state.schoolId, state.academicYear]) // eslint-disable-line react-hooks/exhaustive-deps

  const onFile = async (file?: File) => {
    if (!file) return
    setBusy(true); setError(null)
    try {
      const sheets = await readWorkbook(file)
      update({ sheets, plans: sheets.map(s => planSheet(s, fields)), fileName: file.name, built: null, preview: null, stylePlan: null, derive: null, result: null })
    } catch {
      setError({ message: 'The file could not be read.', fix: 'Open it in Excel, save it as .xlsx and upload it again.', items: [] })
    } finally { setBusy(false) }
  }

  const setPlan = (name: string, patch: Partial<SheetPlan>) => update({ plans: state.plans.map(p => (p.name === name ? { ...p, ...patch } : p)) })
  const chosen = state.plans.filter(p => p.include)
  const students = chosen.reduce((sum, p) => sum + p.studentRows, 0)
  const usedNumber = lists.some(l => String(l.listNo) === state.listNo)
  const ready = !!state.schoolId && !!state.academicYear.trim() && Number(state.listNo) > 0 && !usedNumber && chosen.length > 0

  return (
    <>
      {error && <ErrorBanner message={error.message} fix={error.fix} />}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, maxWidth: 620 }}>
        <div className="form-group"><label>School *</label>
          <select value={state.schoolId} onChange={e => update({ schoolId: e.target.value })}>
            <option value="">Select school</option>{schools.map(s => <option key={s.id} value={s.id}>{s.schoolName}</option>)}</select></div>
        <div className="form-group"><label>Academic year *</label>
          <input value={state.academicYear} placeholder="2027-28" onChange={e => update({ academicYear: e.target.value })} /></div>
      </div>
      <ListsPanel lists={lists} onDeleted={loadLists} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12, maxWidth: 620 }}>
        <div className="form-group"><label>Save this upload as LIST *</label>
          <input value={state.listNo} inputMode="numeric" placeholder="1" onChange={e => update({ listNo: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></div>
        <div className="form-group"><label>Note (optional)</label>
          <input value={state.note} maxLength={200} placeholder="For example: Boys I to V shirts" onChange={e => update({ note: e.target.value })} /></div>
      </div>
      {usedNumber && <div className="cp-field-error" style={{ marginBottom: 10 }}>LIST {state.listNo} already exists. Choose another number, or delete that list above first.</div>}
      <div className="flex gap-2" style={{ marginBottom: 16 }}>
        <button className="btn btn-primary" onClick={() => fileInput.current?.click()} disabled={busy}>{busy ? 'Reading file…' : state.fileName ? 'Choose another file' : 'Choose Excel file'}</button>
        <button className="btn btn-secondary" onClick={() => downloadImportTemplate(fields)} disabled={fields.length === 0}>Download a blank template</button>
        <input ref={fileInput} type="file" accept=".xlsx,.xls" hidden onChange={e => onFile(e.target.files?.[0])} />
      </div>

      {state.plans.length > 0 && (
        <>
          <InfoBanner>{state.fileName}: {state.plans.length} sheets found. Tick the sheets to use. For example only I to V, or only KG boys and girls.</InfoBanner>
          <div className="cp-table-wrap" style={{ maxHeight: 360 }}>
            <table className="cp-table">
              <thead><tr><th style={{ width: 50 }}>Use</th><th>Sheet</th><th className="cp-num">Students</th><th>Gender</th><th>Notes</th></tr></thead>
              <tbody>{state.plans.map(p => (
                <tr key={p.name} style={{ opacity: p.include ? 1 : .6 }}>
                  <td><input type="checkbox" style={{ width: 'auto' }} checked={p.include} disabled={p.studentRows === 0} onChange={e => setPlan(p.name, { include: e.target.checked })} /></td>
                  <td style={{ fontWeight: 600 }}>{p.name}</td>
                  <td className="cp-num">{p.studentRows}</td>
                  <td>{p.targets.includes('GENDER') ? <span className="text-muted">From the Gender column</span> : (
                    <select value={p.gender} style={{ width: 110 }} onChange={e => setPlan(p.name, { gender: e.target.value })}>
                      <option value="">Choose</option><option value="Boys">Boys</option><option value="Girls">Girls</option></select>)}</td>
                  <td className="text-muted" style={{ fontSize: 13 }}>{p.note}</td>
                </tr>))}</tbody>
            </table>
          </div>
          <div className="text-muted" style={{ padding: '10px 0', fontSize: 13 }}>{chosen.length} sheet{chosen.length === 1 ? '' : 's'} chosen, {students} students.</div>
        </>
      )}
      <div className="flex gap-2 mt-4">
        <button className="btn btn-primary" disabled={!ready} onClick={next}>Continue</button>
      </div>
      {!ready && state.plans.length > 0 && <div className="cp-field-error" style={{ marginTop: 8 }}>Choose the school, the academic year, a free list number and at least one sheet to continue.</div>}
    </>
  )
}
