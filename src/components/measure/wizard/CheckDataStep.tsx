import { useMemo, useState } from 'react'
import { ErrorBanner, InfoBanner } from '../ErrorBanner'
import { downloadImportErrors } from '../../../utils/measurementExcel'
import type { StepProps } from './wizardTypes'

/** Step 3: every problem in the file, in the user's own sheet and row terms, before anything is saved. */
export default function CheckDataStep({ state, update, next, back }: StepProps) {
  const { preview, built } = state
  const [showAll, setShowAll] = useState(false)
  const whereIs = (rowNumber: number) => {
    const origin = built?.origins.get(rowNumber)
    return origin ? `${origin.sheet}, row ${origin.excelRow}` : `Row ${rowNumber}`
  }
  const bySheet = useMemo(() => {
    const counts = new Map<string, { students: number; errors: number }>()
    preview?.rows.forEach(r => {
      const sheet = built?.origins.get(r.rowNumber)?.sheet ?? '-'
      const entry = counts.get(sheet) ?? { students: 0, errors: 0 }
      entry.students += 1; if (r.status === 'ERROR') entry.errors += 1
      counts.set(sheet, entry)
    })
    return Array.from(counts.entries())
  }, [preview, built])
  if (!preview) return null

  const blocking = preview.fileIssues.filter(i => i.severity === 'ERROR')
  const usable = preview.okRows + preview.warningRows
  const rows = preview.rows.filter(r => showAll || r.status !== 'OK')
  const canContinue = blocking.length === 0 && usable > 0 && (preview.errorRows === 0 || state.acknowledgedErrors)

  return (
    <>
      <div className="stat-grid" style={{ marginBottom: 12 }}>
        <div className="stat-card"><div className="stat-label">Rows in file</div><div className="stat-value">{preview.totalRows}</div></div>
        <div className="stat-card"><div className="stat-label">Ready</div><div className="stat-value" style={{ color: '#15803d' }}>{usable}</div></div>
        <div className="stat-card"><div className="stat-label">With errors</div><div className="stat-value" style={{ color: preview.errorRows ? '#b91c1c' : undefined }}>{preview.errorRows}</div><div className="stat-sub">will be left out</div></div>
      </div>
      {preview.fileIssues.map((i, n) => i.severity === 'ERROR' ? <ErrorBanner key={n} message={i.message} fix={i.fix} /> : <InfoBanner key={n} tone="warning">{i.message} {i.fix}</InfoBanner>)}
      {preview.errorRows === 0 && blocking.length === 0 && <InfoBanner tone="success">Every row passed the checks: names, classes, sections, genders, numbers and ranges.</InfoBanner>}

      <details style={{ margin: '8px 0 12px' }}><summary style={{ cursor: 'pointer' }}>Students per sheet</summary>
        <table className="cp-table" style={{ maxWidth: 520 }}><thead><tr><th>Sheet</th><th className="cp-num">Students</th><th className="cp-num">With errors</th></tr></thead>
          <tbody>{bySheet.map(([sheet, c]) => <tr key={sheet}><td>{sheet}</td><td className="cp-num">{c.students}</td><td className="cp-num">{c.errors || '-'}</td></tr>)}</tbody></table>
      </details>

      {(preview.errorRows > 0 || showAll) && (
        <>
          <label className="flex gap-2" style={{ fontSize: 14, margin: '4px 0 8px', alignItems: 'center' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={showAll} onChange={e => setShowAll(e.target.checked)} />Show every row, not only rows with errors
          </label>
          <div className="cp-table-wrap" style={{ maxHeight: 320 }}>
            <table className="cp-table">
              <thead><tr><th>Where</th><th>Student</th><th>Problem and what to do</th></tr></thead>
              <tbody>{rows.map(r => (
                <tr key={r.rowNumber}>
                  <td style={{ whiteSpace: 'nowrap' }}>{whereIs(r.rowNumber)}</td><td>{r.studentName ?? '-'}</td>
                  <td>{r.issues.length === 0 ? <span className="text-muted">No problem</span> : r.issues.map((i, n) => (
                    <div key={n} style={{ color: i.severity === 'ERROR' ? '#b91c1c' : '#b45309', fontSize: 13 }}>{i.message} <span className="text-muted">{i.fix}</span></div>))}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </>
      )}
      {preview.errorRows > 0 && (
        <label className="cp-checkbox" style={{ marginTop: 12 }}>
          <input type="checkbox" checked={state.acknowledgedErrors} onChange={e => update({ acknowledgedErrors: e.target.checked })} />
          <span>I understand {preview.errorRows} row{preview.errorRows === 1 ? '' : 's'} with errors will be left out. I can fix them in Excel and import them again later.</span>
        </label>)}
      <div className="flex gap-2 mt-4">
        <button className="btn btn-secondary" onClick={back}>Back</button>
        {(preview.errorRows > 0 || preview.fileIssues.length > 0) && <button className="btn btn-secondary" onClick={() => downloadImportErrors(preview.fileIssues, preview.rows, whereIs)}>Download problems as Excel</button>}
        <button className="btn btn-primary" disabled={!canContinue} onClick={next}>Continue</button>
      </div>
    </>
  )
}
