import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  measurementsApi, GARMENT_LABELS, GENDER_LABELS, type Cell, type GarmentRow, type GarmentStyle, type GarmentType, type StudentFilters,
} from '../api/measurements'
import { LoadError } from '../components/ui'
import MeasureFilters from '../components/measure/MeasureFilters'
import ApplyDialog from '../components/measure/ApplyDialog'
import { ErrorBanner, InfoBanner } from '../components/measure/ErrorBanner'
import { useMeasureFilters } from '../context/MeasureFilterContext'
import { describeError } from '../utils/measurementErrors'

const STATUS_WORDS: Record<string, string> = {
  MISSING_INPUT: 'Missing', FORMULA_NOT_CONFIRMED: 'Not confirmed', NO_BAND: 'Not in table',
  ERROR: 'Error', NOT_CONFIGURED: 'No formula', NOT_CALCULATED: 'Not calculated',
}

/** One value. Original, calculated, edited and missing values each look different, and say why on hover. */
function CellView({ cell, editing, onEdit, onSave, onReset, onCancel, draft, setDraft }: {
  cell: Cell; editing: boolean; draft: string; setDraft: (v: string) => void
  onEdit: () => void; onSave: () => void; onReset: () => void; onCancel: () => void
}) {
  const shown = cell.text ?? cell.value
  const ok = cell.status === 'OK' || cell.status === 'ORIGINAL'
  if (editing) {
    return (
      <td className="cp-edited cp-num" style={{ whiteSpace: 'nowrap' }}>
        <input className="cp-cell-input" autoFocus value={draft} onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') onSave(); if (e.key === 'Escape') onCancel() }} />
        <button className="btn btn-sm btn-primary" style={{ marginLeft: 4 }} onClick={onSave}>Save</button>
        {cell.overridden && <button className="btn btn-sm btn-secondary" style={{ marginLeft: 4 }} onClick={onReset}>Reset to formula</button>}
        <button className="btn-icon" onClick={onCancel} aria-label="Cancel">✕</button>
      </td>
    )
  }
  if (!ok) {
    const css = cell.status === 'MISSING_INPUT' || cell.status === 'NOT_CALCULATED' ? 'cp-missing' : 'cp-error-cell'
    return (
      <td className={css} title={`${cell.message ?? ''} ${cell.fix ?? ''}`.trim()}>
        <b>{STATUS_WORDS[cell.status] ?? cell.status}</b>
        <div style={{ fontSize: 12, fontWeight: 400, maxWidth: 220 }}>{cell.message}</div>
        {cell.fix && <div style={{ fontSize: 12, fontWeight: 400, opacity: .85 }}>{cell.fix}</div>}
      </td>
    )
  }
  const calculated = cell.origin === 'CALCULATED'
  const tooltip = calculated
    ? `Formula${cell.formulaVersion ? ` v${cell.formulaVersion}` : ''}: ${cell.formulaWords ?? ''}${cell.overridden ? `\nFormula gives ${cell.formulaValue}. Edited by hand.` : ''}${cell.lastUpdated ? `\nLast updated ${new Date(cell.lastUpdated).toLocaleString()}` : ''}\nClick to edit`
    : 'Original measurement'
  return (
    <td className={`cp-num ${cell.overridden ? 'cp-edited' : calculated ? 'cp-calculated' : 'cp-original'}`}
      title={tooltip} style={{ cursor: calculated ? 'pointer' : 'default' }} onClick={calculated ? onEdit : undefined}>
      {shown}
      {cell.overridden ? <span className="cp-pill cp-pill-edit">Edited</span> : calculated ? <span className="cp-pill cp-pill-fx">fx</span> : null}
    </td>
  )
}

/** A fresh page for each garment, so the chosen filters never carry over from another garment's page. */
export default function CpGarment({ garmentType }: { garmentType: GarmentType }) {
  return <GarmentPage key={garmentType} garmentType={garmentType} />
}

function GarmentPage({ garmentType }: { garmentType: GarmentType }) {
  const { filters } = useMeasureFilters()
  /** Students are not loaded until the user presses Show students; this holds the filters that were applied. */
  const [applied, setApplied] = useState<StudentFilters | null>(null)
  const [styles, setStyles] = useState<GarmentStyle[]>([])
  const [rows, setRows] = useState<GarmentRow[]>([])
  const [styleId, setStyleId] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null)
  const [notice, setNotice] = useState('')
  const [applying, setApplying] = useState(false)
  const [editCell, setEditCell] = useState<{ id: string; draft: string } | null>(null)

  const load = useCallback(() => {
    setLoading(true); setLoadError('')
    Promise.all([measurementsApi.styles(garmentType), applied ? measurementsApi.garment(garmentType, applied) : Promise.resolve<GarmentRow[]>([])])
      .then(([s, r]) => { setStyles(s); setRows(r); setStyleId(cur => s.some(x => x.id === cur) ? cur : (s[0]?.id ?? '')) })
      .catch((e: Error) => setLoadError(e.message)).finally(() => setLoading(false))
  }, [garmentType, applied])
  useEffect(() => { setEditCell(null); load() }, [load])

  const style = styles.find(s => s.id === styleId)
  const assigned = useMemo(() => rows.filter(r => r.styles.some(x => x.styleId === styleId)), [rows, styleId])
  const waiting = rows.length - assigned.length

  const act = async (fn: () => Promise<unknown>) => {
    setError(null)
    try { await fn(); setEditCell(null); load() } catch (e) { setError(describeError(e)) }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="page-title">{GARMENT_LABELS[garmentType]} Measurements</div>
          <div className="page-subtitle">Only the measurements this style needs. Calculated from the original body measurements.</div>
        </div>
        {style && <button className="btn btn-primary" onClick={() => setApplying(true)}>Apply {style.name} to students…</button>}
      </div>
      {notice && <InfoBanner tone="success">{notice}</InfoBanner>}
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} onClose={() => setError(null)} />}
      {applying && style && (
        <ApplyDialog style={style} initial={applied ?? filters} onClose={() => setApplying(false)}
          onDone={m => { setApplying(false); setNotice(m); load() }} />
      )}

      <div className="card">
        <MeasureFilters />
        <div style={{ padding: '0 16px 12px' }}>
          <button className="btn btn-primary" disabled={!filters.schoolId} onClick={() => { setNotice(''); setEditCell(null); setApplied({ ...filters }) }}>Show students</button>
          {!filters.schoolId && <span className="text-muted" style={{ marginLeft: 12, fontSize: 13 }}>Choose a school first. Narrow it with List, Class or Section if you like.</span>}
        </div>
        <div className="cp-tabs">
          {styles.map(s => (
            <button key={s.id} className={`cp-tab ${s.id === styleId ? 'active' : ''}`} onClick={() => { setStyleId(s.id); setEditCell(null) }}>
              {s.name}{s.standardFrom ? ` (${s.standardFrom}${s.standardTo && s.standardTo !== s.standardFrom ? '–' + s.standardTo : ''})` : ''}
            </button>
          ))}
        </div>
        {style && style.pendingFormulaCount > 0 && (
          <div style={{ padding: '12px 18px 0' }}>
            <InfoBanner tone="warning">
              {style.pendingFormulaCount} formula{style.pendingFormulaCount === 1 ? ' is' : 's are'} waiting for confirmation, so those values stay blank.{' '}
              <Link to="/cutting-program/formulas">Review and confirm formulas</Link>
            </InfoBanner>
          </div>
        )}
        <div className="cp-legend">
          <span><i style={{ background: '#fff' }} />Original measurement</span>
          <span><i style={{ background: '#eef4ff' }} />Calculated by formula (fx, click to edit)</span>
          <span><i style={{ background: '#f5f3ff' }} />Edited by hand</span>
          <span><i style={{ background: '#fffbeb' }} />Missing</span>
          <span><i style={{ background: '#fef2f2' }} />Could not calculate</span>
        </div>
        {loadError ? <LoadError message={loadError} onRetry={load} /> : loading ? <div className="loading">Loading…</div> : !style ? (
          <div className="empty-state">No styles for {GARMENT_LABELS[garmentType]} yet. Add one in Formula Management.</div>
        ) : !applied ? (
          <div className="empty-state">Choose the school and any other filters, then press Show students. No students are loaded until then.</div>
        ) : (
          <div className="cp-table-wrap">
            <table className="cp-table">
              <thead><tr>
                <th>Student</th><th>Class</th><th>Gender</th>
                {style.columns.map(c => <th key={c.fieldCode} className="cp-num">{c.label}</th>)}
                <th style={{ width: 70 }}></th>
              </tr></thead>
              <tbody>
                {assigned.length === 0 ? (
                  <tr><td colSpan={style.columns.length + 4}><div className="empty-state">
                    No students have {style.name} yet. Use “Apply {style.name} to students…” to give it to a class.
                  </div></td></tr>
                ) : assigned.map(r => {
                  const result = r.styles.find(x => x.styleId === styleId)!
                  return (
                    <tr key={r.student.id}>
                      <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{r.student.studentName}</td>
                      <td>{r.student.standard}-{r.student.section}</td>
                      <td>{GENDER_LABELS[r.student.gender]}</td>
                      {result.cells.map(cell => (
                        <CellView key={cell.fieldCode} cell={cell}
                          editing={!!cell.calculatedId && editCell?.id === cell.calculatedId}
                          draft={editCell?.draft ?? ''} setDraft={v => setEditCell(e => e && { ...e, draft: v })}
                          onEdit={() => cell.calculatedId && setEditCell({ id: cell.calculatedId, draft: cell.value ?? cell.text ?? '' })}
                          onSave={() => editCell && act(() => measurementsApi.setOverride(editCell.id, editCell.draft))}
                          onReset={() => cell.calculatedId && act(() => measurementsApi.resetOverride(cell.calculatedId!))}
                          onCancel={() => setEditCell(null)} />
                      ))}
                      <td><button className="btn-icon" title="Remove this style from the student" onClick={() => act(() => measurementsApi.unassignStyle(r.student.id, styleId))}>✕</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {style && applied && waiting > 0 && !loading && (
          <div className="text-muted" style={{ padding: '10px 18px', fontSize: 13 }}>
            {waiting} other student{waiting === 1 ? '' : 's'} in this filter {waiting === 1 ? 'does' : 'do'} not have {style.name}.
          </div>
        )}
      </div>
    </div>
  )
}
