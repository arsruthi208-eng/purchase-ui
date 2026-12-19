import { useCallback, useEffect, useState } from 'react'
import { Plus } from '../icons'
import {
  measurementsApi, GARMENT_LABELS, GENDER_LABELS,
  type Formula, type GarmentStyle, type GarmentType, type MeasurementField, type Review, type ReviewColumn, type StyleRequest,
} from '../api/measurements'
import { LoadError, Modal } from '../components/ui'
import { ErrorBanner, InfoBanner } from '../components/measure/ErrorBanner'
import FormulaEditor from '../components/measure/FormulaEditor'
import ReviewConfirmDialog from '../components/measure/ReviewConfirmDialog'
import { describeError, messageForField } from '../utils/measurementErrors'

const GARMENT_ORDER: GarmentType[] = ['SHIRT', 'PANT', 'COAT', 'PINAFORE_SKIRT']
type Described = ReturnType<typeof describeError>

function StyleDialog({ initial, standards, onClose, onSaved }: {
  initial?: GarmentStyle; standards: string[]; onClose: () => void; onSaved: (s: GarmentStyle) => void
}) {
  const [form, setForm] = useState<StyleRequest>(initial
    ? { name: initial.name, garmentType: initial.garmentType, gender: initial.gender, part: initial.part, standardFrom: initial.standardFrom, standardTo: initial.standardTo, active: initial.active }
    : { name: '', garmentType: 'SHIRT', gender: 'BOTH', part: 'WHOLE', active: true })
  const [error, setError] = useState<Described | null>(null)
  const save = async () => {
    setError(null)
    try { onSaved(initial ? await measurementsApi.updateStyle(initial.id, form) : await measurementsApi.createStyle(form)) }
    catch (e) { setError(describeError(e)) }
  }
  const fe = (f: string) => { const m = error && messageForField(error.items, f); return m ? <div className="cp-field-error">{m.message} {m.fix}</div> : null }
  const blank = (v: string) => v || undefined
  return (
    <Modal title={initial ? 'Edit Style' : 'Add Style'} width={560} onClose={onClose}>
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
      <div className="form-group"><label>Style name *</label>
        <input value={form.name} placeholder="e.g. Boys Half Sleeve Shirt" onChange={e => setForm({ ...form, name: e.target.value })} />{fe('name')}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
        <div className="form-group"><label>Garment *</label>
          <select value={form.garmentType} onChange={e => setForm({ ...form, garmentType: e.target.value })}>
            {GARMENT_ORDER.map(g => <option key={g} value={g}>{GARMENT_LABELS[g]}</option>)}</select></div>
        <div className="form-group"><label>For *</label>
          <select value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>
            {Object.entries(GENDER_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="form-group"><label>Part *</label>
          <select value={form.part} onChange={e => setForm({ ...form, part: e.target.value })}>
            <option value="WHOLE">Whole</option><option value="TOP">Top</option><option value="BOTTOM">Bottom</option></select></div>
        <div className="form-group"><label>From class</label>
          <select value={form.standardFrom ?? ''} onChange={e => setForm({ ...form, standardFrom: blank(e.target.value) })}>
            <option value="">Any</option>{standards.map(s => <option key={s}>{s}</option>)}</select>{fe('standardFrom')}</div>
        <div className="form-group"><label>To class</label>
          <select value={form.standardTo ?? ''} onChange={e => setForm({ ...form, standardTo: blank(e.target.value) })}>
            <option value="">Any</option>{standards.map(s => <option key={s}>{s}</option>)}</select>{fe('standardTo')}</div>
      </div>
      {initial && <label className="cp-checkbox"><input type="checkbox" checked={form.active ?? true} onChange={e => setForm({ ...form, active: e.target.checked })} /><span>Style is in use</span></label>}
      <div className="flex gap-2 mt-4" style={{ justifyContent: 'flex-end' }}>
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Save</button>
      </div>
    </Modal>
  )
}

function FieldDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (f: MeasurementField) => void }) {
  const [form, setForm] = useState({ label: '', unit: 'in', min: '', max: '', decimals: '1', isMaster: true })
  const [error, setError] = useState<Described | null>(null)
  const n = (v: string) => (v.trim() === '' ? null : Number(v))
  const save = async () => {
    setError(null)
    try {
      onSaved(await measurementsApi.createField({
        label: form.label, unit: form.unit, minValue: n(form.min), maxValue: n(form.max),
        decimalPlaces: Number(form.decimals), isMaster: form.isMaster,
      }))
    } catch (e) { setError(describeError(e)) }
  }
  return (
    <Modal title="Add Measurement" width={520} onClose={onClose}>
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
      <div className="form-group"><label>Name *</label><input value={form.label} placeholder="e.g. Hip" onChange={e => setForm({ ...form, label: e.target.value })} /></div>
      <label className="cp-checkbox" style={{ marginBottom: 12 }}>
        <input type="checkbox" checked={form.isMaster} onChange={e => setForm({ ...form, isMaster: e.target.checked })} />
        <span>This is a body measurement taken from the student (shown in Overall Measurements). Leave unticked if it is only worked out by a formula.</span></label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
        <div className="form-group"><label>Unit</label><input value={form.unit} onChange={e => setForm({ ...form, unit: e.target.value })} /></div>
        <div className="form-group"><label>Lowest allowed</label><input value={form.min} onChange={e => setForm({ ...form, min: e.target.value })} /></div>
        <div className="form-group"><label>Highest allowed</label><input value={form.max} onChange={e => setForm({ ...form, max: e.target.value })} /></div>
        <div className="form-group"><label>Decimals</label><input value={form.decimals} onChange={e => setForm({ ...form, decimals: e.target.value })} /></div>
      </div>
      <div className="flex gap-2 mt-4" style={{ justifyContent: 'flex-end' }}>
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Add</button>
      </div>
    </Modal>
  )
}

export default function CpFormulas() {
  const [styles, setStyles] = useState<GarmentStyle[]>([])
  const [fields, setFields] = useState<MeasurementField[]>([])
  const [standards, setStandards] = useState<string[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [review, setReview] = useState<Review | null>(null)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState<Described | null>(null)
  const [notice, setNotice] = useState('')
  const [styleDialog, setStyleDialog] = useState<'new' | 'edit' | null>(null)
  const [fieldDialog, setFieldDialog] = useState(false)
  const [editing, setEditing] = useState<ReviewColumn | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [history, setHistory] = useState<{ label: string; items: Formula[] } | null>(null)
  const [addCode, setAddCode] = useState('')

  const selected = styles.find(s => s.id === selectedId)

  const loadStyles = useCallback(() => {
    setLoadError('')
    Promise.all([measurementsApi.styles(undefined, true), measurementsApi.fields(), measurementsApi.standards()])
      .then(([s, f, st]) => { setStyles(s); setFields(f); setStandards(st); setSelectedId(cur => cur || s[0]?.id || '') })
      .catch((e: Error) => setLoadError(e.message))
  }, [])
  const loadReview = useCallback(() => {
    if (!selectedId) { setReview(null); return }
    measurementsApi.review(selectedId).then(setReview).catch(e => setError(describeError(e)))
  }, [selectedId])
  useEffect(loadStyles, [loadStyles])
  useEffect(loadReview, [loadReview])

  const refresh = () => { loadStyles(); loadReview() }
  const attempt = async (fn: () => Promise<unknown>) => { setError(null); try { await fn(); refresh() } catch (e) { setError(describeError(e)) } }

  const columnCodes = selected?.columns.map(c => c.fieldCode) ?? []
  const moveColumn = (i: number, by: number) => {
    const next = [...columnCodes]; const j = i + by
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    attempt(() => measurementsApi.setColumns(selectedId, next))
  }
  const showHistory = (c: ReviewColumn) =>
    measurementsApi.formulaHistory(selectedId, c.fieldCode).then(items => setHistory({ label: c.label, items })).catch(e => setError(describeError(e)))

  const addable = fields.filter(f => f.active && !columnCodes.includes(f.code))

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="page-title">Formula Management</div>
          <div className="page-subtitle">Add styles, choose their measurements and set how each is calculated. Formulas are used only after you confirm them.</div>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-secondary" onClick={() => setFieldDialog(true)}><Plus size={16} />Add Measurement</button>
          <button className="btn btn-primary" onClick={() => setStyleDialog('new')}><Plus size={16} />Add Style</button>
        </div>
      </div>
      {notice && <InfoBanner tone="success">{notice}</InfoBanner>}
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} onClose={() => setError(null)} />}
      {loadError && <LoadError message={loadError} onRetry={loadStyles} />}

      {styleDialog && <StyleDialog initial={styleDialog === 'edit' ? selected : undefined} standards={standards} onClose={() => setStyleDialog(null)}
        onSaved={s => { setStyleDialog(null); setSelectedId(s.id); refresh() }} />}
      {fieldDialog && <FieldDialog onClose={() => setFieldDialog(false)} onSaved={f => { setFieldDialog(false); setNotice(`Added measurement ${f.label} (${f.code}).`); refresh() }} />}
      {editing && selected && <FormulaEditor style={selected} column={editing} fields={fields} onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); setNotice('Saved as a draft. Review and confirm it to start using it.'); refresh() }} />}
      {confirming && selected && <ReviewConfirmDialog style={selected} onClose={() => setConfirming(false)}
        onConfirmed={m => { setConfirming(false); setNotice(m); refresh() }} />}
      {history && (
        <Modal title={`Formula history: ${history.label}`} width={720} onClose={() => setHistory(null)}>
          <table className="cp-table"><thead><tr><th>Version</th><th>State</th><th>Formula</th><th>Confirmed by</th></tr></thead>
            <tbody>{history.items.map(f => (
              <tr key={f.id}><td>v{f.version}</td><td>{f.status === 'CONFIRMED' ? 'Active' : f.status === 'DRAFT' ? 'Draft' : 'Replaced'}</td>
                <td>{f.plainWords}</td><td>{f.confirmedBy ? `${f.confirmedBy}, ${f.confirmedAt ? new Date(f.confirmedAt).toLocaleDateString() : ''}` : '—'}</td></tr>))}</tbody></table>
        </Modal>)}

      <div className="cp-split">
        <div className="card" style={{ padding: 0 }}>
          {GARMENT_ORDER.map(g => {
            const group = styles.filter(s => s.garmentType === g)
            if (group.length === 0) return null
            return (
              <div key={g}>
                <div className="cp-group-title">{GARMENT_LABELS[g]}</div>
                {group.map(s => (
                  <div key={s.id} className={`cp-style-item ${s.id === selectedId ? 'active' : ''}`} onClick={() => { setSelectedId(s.id); setNotice('') }}>
                    <span style={{ opacity: s.active ? 1 : .5 }}>{s.name}</span>
                    {s.pendingFormulaCount > 0 && <span className="badge badge-warning" title="Formulas waiting for confirmation">{s.pendingFormulaCount}</span>}
                  </div>))}
              </div>)
          })}
        </div>

        {selected && (
          <div className="card">
            <div style={{ padding: '16px 18px', display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', borderBottom: '1px solid var(--border)' }}>
              <div>
                <div style={{ fontSize: 17, fontWeight: 700 }}>{selected.name}</div>
                <div className="text-muted" style={{ fontSize: 13 }}>{GARMENT_LABELS[selected.garmentType]} · {GENDER_LABELS[selected.gender]} · {selected.part.toLowerCase()}
                  {selected.standardFrom ? ` · classes ${selected.standardFrom}${selected.standardTo ? ' to ' + selected.standardTo : ''}` : ''}</div>
              </div>
              <div className="flex gap-2">
                <button className="btn btn-secondary" onClick={() => setStyleDialog('edit')}>Edit style</button>
                <button className="btn btn-primary" onClick={() => setConfirming(true)}>Review and confirm formulas{selected.pendingFormulaCount ? ` (${selected.pendingFormulaCount})` : ''}</button>
              </div>
            </div>
            <div style={{ overflow: 'auto' }}>
              <table className="cp-table">
                <thead><tr><th style={{ width: 70 }}>Order</th><th>Measurement</th><th>How it is worked out</th><th>State</th><th style={{ width: 210 }}></th></tr></thead>
                <tbody>
                  {(review?.columns ?? []).map((c, i) => {
                    const f = c.draft ?? c.active
                    return (
                      <tr key={c.fieldCode}>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button className="btn-icon" disabled={i === 0} onClick={() => moveColumn(i, -1)} aria-label="Move up">↑</button>
                          <button className="btn-icon" disabled={i === (review?.columns.length ?? 0) - 1} onClick={() => moveColumn(i, 1)} aria-label="Move down">↓</button></td>
                        <td style={{ fontWeight: 600 }}>{c.label} <span className="cp-code">{c.fieldCode}</span></td>
                        <td>{f ? f.plainWords : <span className="text-muted">Student's own measurement (no formula)</span>}</td>
                        <td>{!f ? <span className="badge badge-info">Original</span>
                          : <span className={`badge ${f.status === 'CONFIRMED' ? 'badge-success' : 'badge-warning'}`}>{f.status === 'CONFIRMED' ? `Active v${f.version}` : `Draft v${f.version}`}</span>}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button className="btn btn-sm btn-secondary" onClick={() => setEditing(c)}>{f ? 'Edit formula' : 'Add formula'}</button>
                          {f && <button className="btn btn-sm btn-secondary" style={{ marginLeft: 6 }} onClick={() => showHistory(c)}>History</button>}
                          <button className="btn-icon" title="Remove from style" onClick={() => attempt(() => measurementsApi.setColumns(selectedId, columnCodes.filter(x => x !== c.fieldCode)))}>✕</button>
                        </td>
                      </tr>)
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex gap-2" style={{ padding: 16, alignItems: 'flex-end' }}>
              <div className="form-group" style={{ margin: 0, minWidth: 240 }}>
                <label>Add a measurement column</label>
                <select value={addCode} onChange={e => setAddCode(e.target.value)}>
                  <option value="">Choose…</option>{addable.map(f => <option key={f.code} value={f.code}>{f.label} ({f.code})</option>)}</select>
              </div>
              <button className="btn btn-secondary" disabled={!addCode} onClick={() => attempt(async () => { await measurementsApi.setColumns(selectedId, [...columnCodes, addCode]); setAddCode('') })}>Add column</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
