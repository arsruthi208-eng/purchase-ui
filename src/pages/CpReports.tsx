import { useCallback, useEffect, useState } from 'react'
import { measurementsApi, GENDER_LABELS, type ReportSummary } from '../api/measurements'
import { LoadError } from '../components/ui'
import MeasureFilters from '../components/measure/MeasureFilters'
import { useMeasureFilters } from '../context/MeasureFilterContext'

export default function CpReports() {
  const { filters } = useMeasureFilters()
  const [report, setReport] = useState<ReportSummary | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    setError('')
    measurementsApi.report(filters).then(setReport).catch((e: Error) => setError(e.message))
  }, [filters])
  useEffect(load, [load])

  const stat = (label: string, value: number, sub: string, warn = false) => (
    <div className="stat-card"><div className="stat-label">{label}</div>
      <div className="stat-value" style={{ color: warn && value > 0 ? '#b45309' : undefined }}>{value}</div><div className="stat-sub">{sub}</div></div>)

  return (
    <div className="page">
      <div className="page-header"><div>
        <div className="page-title">Reports</div>
        <div className="page-subtitle">What still needs attention before cutting.</div></div></div>
      <div className="card" style={{ marginBottom: 16 }}><MeasureFilters showSearch={false} /></div>
      {error ? <LoadError message={error} onRetry={load} /> : !report ? <div className="loading">Loading…</div> : (
        <>
          <div className="stat-grid">
            {stat('Students', report.studentCount, 'in this filter')}
            {stat('Without a style', report.studentsWithoutStyle, 'no garment style given yet', true)}
            {stat('With missing measurements', report.studentsWithMissing, 'some values cannot be calculated', true)}
            {stat('Formulas to confirm', report.unconfirmedFormulaCount, 'draft formulas waiting', true)}
            {stat('Edited by hand', report.manualOverrideCount, 'values differ from the formula')}
          </div>
          <div className="card">
            <div style={{ padding: '14px 18px', fontWeight: 600 }}>Missing measurements ({report.missing.length})</div>
            <div className="cp-table-wrap">
              <table className="cp-table">
                <thead><tr><th>Student</th><th>Class</th><th>Gender</th><th>Style</th><th>Please measure</th></tr></thead>
                <tbody>{report.missing.length === 0
                  ? <tr><td colSpan={5}><div className="empty-state">Nothing is missing. Every student with a style has all the measurements needed.</div></td></tr>
                  : report.missing.map((m, i) => (
                    <tr key={m.studentId + i}><td style={{ fontWeight: 600 }}>{m.studentName}</td><td>{m.standard}-{m.section}</td>
                      <td>{GENDER_LABELS[m.gender] ?? m.gender}</td><td>{m.styleName}</td>
                      <td className="cp-missing">{m.missingLabels.join(', ')}</td></tr>))}</tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
