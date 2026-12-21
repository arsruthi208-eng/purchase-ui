import { useCallback, useEffect, useMemo, useState } from 'react'
import { measurementsApi, type AuditEntry, type MeasurementField, type StudentFilters, type StudentValuesRow } from '../api/measurements'
import { LoadError, Modal } from '../components/ui'
import MeasureFilters from '../components/measure/MeasureFilters'
import { ErrorBanner, InfoBanner } from '../components/measure/ErrorBanner'
import { useMeasureFilters } from '../context/MeasureFilterContext'
import { describeError } from '../utils/measurementErrors'

/** Checks one typed value in the browser, with the same rules as the server (the server stays the authority). */
function checkValue(field: MeasurementField, raw: string): string | null {
  const text = raw.trim()
  if (text === '') return null
  const n = Number(text)
  if (!/^\d*\.?\d+$/.test(text) || Number.isNaN(n)) return `${field.label}: '${text}' is not a number. Type digits only, like 28 or 28.5.`
  if (n <= 0) return `${field.label} must be more than zero. Leave it empty if not taken.`
  const decimals = text.includes('.') ? text.split('.')[1].replace(/0+$/, '').length : 0
  if (decimals > field.decimalPlaces) return `${field.label}: use at most ${field.decimalPlaces} decimal place${field.decimalPlaces === 1 ? '' : 's'}.`
  if ((field.minValue != null && n < field.minValue) || (field.maxValue != null && n > field.maxValue))
    return `${field.label} ${n} is outside the allowed range (${field.minValue ?? 'any'} to ${field.maxValue ?? 'any'}). Check for a typo.`
  return null
}

export default function CpOverall() {
  const { filters } = useMeasureFilters()
  const [rows, setRows] = useState<StudentValuesRow[]>([])
  const [fields, setFields] = useState<MeasurementField[]>([])
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [rowError, setRowError] = useState<Record<string, ReturnType<typeof describeError>>>({})
  const [loading, setLoading] = useState(false)
  /** Nothing is loaded until the user presses Show students; this holds the filters that were applied. */
  const [applied, setApplied] = useState<StudentFilters | null>(null)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [history, setHistory] = useState<{ name: string; entries: AuditEntry[] } | null>(null)

  const masterFields = useMemo(() => fields.filter(f => f.isMaster && f.active), [fields])

  const load = useCallback(() => {
    if (!applied) return
    setLoading(true); setLoadError('')
    Promise.all([measurementsApi.studentsWithValues(applied), measurementsApi.fields()])
      .then(([r, f]) => { setRows(r); setFields(f); setDrafts({}) })
      .catch((e: Error) => setLoadError(e.message)).finally(() => setLoading(false))
  }, [applied])
  useEffect(load, [load])

  const valueOf = (row: StudentValuesRow, code: string) => drafts[row.student.id]?.[code] ?? row.values[code] ?? ''
  const isChanged = (row: StudentValuesRow, code: string) => {
    const draft = drafts[row.student.id]?.[code]
    return draft !== undefined && draft.trim() !== (row.values[code] ?? '')
  }
  const rowChanges = (row: StudentValuesRow) => masterFields.filter(f => isChanged(row, f.code))
  const rowProblems = (row: StudentValuesRow) =>
    rowChanges(row).map(f => checkValue(f, drafts[row.student.id][f.code])).filter((m): m is string => !!m)

  const edit = (row: StudentValuesRow, code: string, value: string) =>
    setDrafts(d => ({ ...d, [row.student.id]: { ...d[row.student.id], [code]: value } }))

  const save = async (row: StudentValuesRow) => {
    const changed = rowChanges(row)
    if (changed.length === 0 || rowProblems(row).length > 0) return
    setSaving(row.student.id); setNotice('')
    setRowError(e => { const { [row.student.id]: _drop, ...rest } = e; return rest })
    try {
      const body: Record<string, string | null> = {}
      changed.forEach(f => { const v = drafts[row.student.id][f.code].trim(); body[f.code] = v === '' ? null : v })
      const saved = await measurementsApi.saveMeasurements(row.student.id, body, row.student.version)
      setRows(rs => rs.map(r => r.student.id === row.student.id ? { student: saved.student, values: saved.values } : r))
      setDrafts(d => { const { [row.student.id]: _drop, ...rest } = d; return rest })
      setNotice(`Saved ${row.student.studentName}. Shirt, pant, coat and pinafore values were recalculated.`)
    } catch (e) {
      setRowError(er => ({ ...er, [row.student.id]: describeError(e) }))
    } finally { setSaving(null) }
  }

  const showHistory = async (row: StudentValuesRow) => {
    try { setHistory({ name: row.student.studentName, entries: await measurementsApi.audit(row.student.id) }) }
    catch (e) { setRowError(er => ({ ...er, [row.student.id]: describeError(e) })) }
  }

  const rangeHint = (f: MeasurementField) => f.minValue != null || f.maxValue != null ? `${f.description ?? f.label}. Allowed ${f.minValue ?? ''}–${f.maxValue ?? ''} ${f.unit}` : (f.description ?? f.label)

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="page-title">Overall Body Measurements</div>
          <div className="page-subtitle">The original measurements. Garment values are calculated from these and never change them.</div>
        </div>
      </div>
      {notice && <InfoBanner tone="success">{notice}</InfoBanner>}
      {history && (
        <Modal title={`Change history: ${history.name}`} width={760} onClose={() => setHistory(null)}>
          {history.entries.length === 0 ? <div className="empty-state">No calculated value has changed yet.</div> : (
            <table className="cp-table">
              <thead><tr><th>When</th><th>Style</th><th>Measurement</th><th>Was</th><th>Now</th><th>Why</th><th>By</th></tr></thead>
              <tbody>{history.entries.map(a => (
                <tr key={a.id}>
                  <td>{new Date(a.changedAt).toLocaleString()}</td><td>{a.styleName ?? '—'}</td><td>{a.fieldLabel}</td>
                  <td>{a.oldValue ?? '—'}</td><td>{a.newValue ?? '—'}</td>
                  <td>{({ SOURCE_CHANGE: 'Measurement changed', FORMULA_APPLIED: 'Formula applied', MANUAL_OVERRIDE: 'Edited by hand', OVERRIDE_RESET: 'Reset to formula', ASSIGNED: 'Style given' } as Record<string, string>)[a.trigger] ?? a.trigger}{a.formulaVersion ? ` (formula v${a.formulaVersion})` : ''}</td>
                  <td>{a.changedBy ?? '—'}</td>
                </tr>))}</tbody>
            </table>
          )}
        </Modal>
      )}
      <div className="card">
        <MeasureFilters />
        <div style={{ padding: '0 16px 12px' }}>
          <button className="btn btn-primary" disabled={!filters.schoolId} onClick={() => { setNotice(''); setApplied({ ...filters }) }}>Show students</button>
          {!filters.schoolId && <span className="text-muted" style={{ marginLeft: 12, fontSize: 13 }}>Choose a school first. Narrow it with List, Class or Section if you like.</span>}
        </div>
        <div className="cp-legend">
          <span><i style={{ background: '#fff' }} />Original value</span>
          <span><i style={{ background: '#eff6ff', borderColor: '#2563eb' }} />Changed, not saved</span>
          <span><i style={{ background: '#fffbeb' }} />Not entered (stays blank, never zero)</span>
        </div>
        {!applied ? <div className="empty-state">Choose the school and any other filters, then press Show students. No students are loaded until then.</div> : loadError ? <LoadError message={loadError} onRetry={load} /> : loading ? <div className="loading">Loading…</div> : (
          <div className="cp-table-wrap">
            <table className="cp-table">
              <thead><tr>
                <th>Student</th><th>Class</th>
                {masterFields.map(f => <th key={f.code} className="cp-num" title={rangeHint(f)}>{f.label}</th>)}
                <th style={{ width: 130 }}></th>
              </tr></thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={masterFields.length + 3}><div className="empty-state">No students found. Change the filters, or upload a file in Import and Derive.</div></td></tr>
                ) : rows.flatMap(row => {
                  const problems = rowProblems(row)
                  const dirty = rowChanges(row).length > 0
                  const err = rowError[row.student.id]
                  const tr = (
                    <tr key={row.student.id}>
                      <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{row.student.studentName}<div className="text-muted" style={{ fontWeight: 400, fontSize: 12 }}>LIST {row.student.listNo} · S.No {row.student.serialNo}</div></td>
                      <td style={{ whiteSpace: 'nowrap' }}>{row.student.standard}-{row.student.section}</td>
                      {masterFields.map(f => {
                        const text = valueOf(row, f.code)
                        const invalid = isChanged(row, f.code) && checkValue(f, text) !== null
                        return (
                          <td key={f.code} className={`cp-num ${text === '' && !isChanged(row, f.code) ? 'cp-missing' : ''}`}>
                            <input className={`cp-cell-input ${invalid ? 'invalid' : isChanged(row, f.code) ? 'changed' : ''}`}
                              value={text} inputMode="decimal" aria-label={`${f.label} for ${row.student.studentName}`}
                              onChange={e => edit(row, f.code, e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter') save(row) }} />
                          </td>
                        )
                      })}
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className="btn btn-sm btn-primary" disabled={!dirty || problems.length > 0 || saving === row.student.id} onClick={() => save(row)}>
                          {saving === row.student.id ? 'Saving…' : 'Save'}
                        </button>
                        <button className="btn btn-sm btn-secondary" style={{ marginLeft: 6 }} onClick={() => showHistory(row)}>History</button>
                      </td>
                    </tr>
                  )
                  const messages = problems.length > 0 || err ? (
                    <tr key={`${row.student.id}-err`}><td colSpan={masterFields.length + 3} style={{ background: '#fff' }}>
                      {problems.map((m, i) => <div key={i} className="cp-field-error">{m}</div>)}
                      {err && <ErrorBanner message={err.message} fix={err.fix} items={err.items} />}
                    </td></tr>
                  ) : null
                  return messages ? [tr, messages] : [tr]
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
