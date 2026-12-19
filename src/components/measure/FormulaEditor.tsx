import { useMemo, useState } from 'react'
import {
  measurementsApi, type Band, type Formula, type FormulaKind, type FormulaRequest, type FormulaTest,
  type GarmentStyle, type MeasurementField, type ReviewColumn,
} from '../../api/measurements'
import { Modal } from '../ui'
import { ErrorBanner, InfoBanner } from './ErrorBanner'
import { describeError } from '../../utils/measurementErrors'

interface BandDraft { from: string; to: string; expression: string; resultText: string }

const ROUNDING_CHOICES = [
  { value: '', label: 'Keep exact value' }, { value: '0', label: 'Round to whole number' },
  { value: '1', label: 'Round to 1 decimal' }, { value: '2', label: 'Round to 2 decimals' },
]

const toBandDraft = (b: Band): BandDraft =>
  ({ from: b.from?.toString() ?? '', to: b.to?.toString() ?? '', expression: b.expression ?? '', resultText: b.resultText ?? '' })

const num = (v: string): number | null => (v.trim() === '' ? null : Number(v))

/** The codes mentioned in an expression, so the tester can ask for just those numbers. */
const codesIn = (text: string): string[] => Array.from(new Set(text.match(/\$?[A-Z][A-Z0-9_]*/g) ?? [])).filter(c => !c.startsWith('$'))

/** Edit one column's formula as a draft. Nothing is used for calculation until it is confirmed. */
export default function FormulaEditor({ style, column, fields, onClose, onSaved }: {
  style: GarmentStyle; column: ReviewColumn; fields: MeasurementField[]; onClose: () => void; onSaved: () => void
}) {
  const current: Formula | undefined = column.draft ?? column.active
  const [kind, setKind] = useState<FormulaKind>(current?.kind ?? (column.isText ? 'BANDED' : 'SIMPLE'))
  const [expression, setExpression] = useState(current?.expression ?? '')
  const [selector, setSelector] = useState(current?.selectorExpression ?? '')
  const [rounding, setRounding] = useState(current?.roundingScale?.toString() ?? '')
  const [bands, setBands] = useState<BandDraft[]>(current?.bands.map(toBandDraft) ?? [{ from: '', to: '', expression: '', resultText: '' }])
  const [inputs, setInputs] = useState<Record<string, string>>({})
  const [target, setTarget] = useState<'expression' | 'selector'>('expression')
  const [test, setTest] = useState<FormulaTest | null>(null)
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null)
  const [busy, setBusy] = useState(false)

  const request = (): FormulaRequest => kind === 'SIMPLE'
    ? { kind, expression: expression.trim(), roundingScale: num(rounding) }
    : {
      kind, selectorExpression: selector.trim(), roundingScale: num(rounding),
      bands: bands.map(b => ({ from: num(b.from), to: num(b.to), expression: b.expression.trim() || null, resultText: b.resultText.trim() || null })),
    }

  const earlierColumns = style.columns.filter(c => c.position < column.position)
  const masterFields = fields.filter(f => f.isMaster && f.active && !f.isText)
  const usedCodes = useMemo(
    () => codesIn(kind === 'SIMPLE' ? expression : [selector, ...bands.map(b => b.expression)].join(' ')).filter(c => masterFields.some(f => f.code === c)),
    [kind, expression, selector, bands, masterFields])

  const insert = (token: string) => {
    if (kind === 'SIMPLE' || target === 'expression') setExpression(e => `${e}${e && !e.endsWith(' ') ? ' ' : ''}${token}`)
    else setSelector(e => `${e}${e && !e.endsWith(' ') ? ' ' : ''}${token}`)
  }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null)
    try { await fn() } catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }
  const runTest = () => run(async () => setTest(await measurementsApi.testFormula(style.id, column.fieldCode, request(), inputs)))
  const save = () => run(async () => { await measurementsApi.saveFormula(style.id, column.fieldCode, request()); onSaved() })
  const updateBand = (i: number, patch: Partial<BandDraft>) => setBands(bs => bs.map((b, n) => n === i ? { ...b, ...patch } : b))

  return (
    <Modal title={`Formula for ${column.label} (${style.name})`} width={780} onClose={onClose}>
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
      <InfoBanner>Write how <b>{column.label}</b> is worked out. Use a measurement code like <span className="cp-code">CH</span> for the student's original value,
        and <span className="cp-code">$CODE</span> for a value already calculated in this style. Saved as a draft until you confirm it.</InfoBanner>

      <div className="flex gap-2" style={{ marginBottom: 12 }}>
        <button className={`btn btn-sm ${kind === 'SIMPLE' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setKind('SIMPLE'); setTest(null) }} disabled={column.isText}>One formula</button>
        <button className={`btn btn-sm ${kind === 'BANDED' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setKind('BANDED'); setTest(null) }}>Different formula by range</button>
      </div>

      {kind === 'SIMPLE' ? (
        <div className="form-group">
          <label>{column.label} =</label>
          <input value={expression} placeholder="e.g. (CH + 5) / 2" onFocus={() => setTarget('expression')} onChange={e => { setExpression(e.target.value.toUpperCase()); setTest(null) }} />
        </div>
      ) : (
        <>
          <div className="form-group">
            <label>Pick the range using</label>
            <input value={selector} placeholder="e.g. SE" onFocus={() => setTarget('selector')} onChange={e => { setSelector(e.target.value.toUpperCase()); setTest(null) }} />
          </div>
          <table className="cp-table" style={{ marginBottom: 8 }}>
            <thead><tr><th>From (included)</th><th>Up to (not included)</th><th>{column.isText ? 'Result text' : 'Formula'}</th><th /></tr></thead>
            <tbody>{bands.map((b, i) => (
              <tr key={i}>
                <td><input value={b.from} style={{ width: 90 }} onChange={e => updateBand(i, { from: e.target.value })} /></td>
                <td><input value={b.to} style={{ width: 90 }} placeholder="no limit" onChange={e => updateBand(i, { to: e.target.value })} /></td>
                <td>{column.isText
                  ? <input value={b.resultText} onChange={e => updateBand(i, { resultText: e.target.value })} />
                  : <input value={b.expression} onFocus={() => setTarget('expression')} onChange={e => updateBand(i, { expression: e.target.value.toUpperCase() })} />}</td>
                <td><button className="btn-icon" title="Remove row" onClick={() => setBands(bs => bs.filter((_, n) => n !== i))}>✕</button></td>
              </tr>))}</tbody>
          </table>
          <button className="btn btn-sm btn-secondary" onClick={() => setBands(bs => [...bs, { from: bands[bands.length - 1]?.to ?? '', to: '', expression: '', resultText: '' }])}>+ Add range</button>
        </>
      )}

      {!column.isText && (
        <>
          <div style={{ margin: '14px 0 4px', fontSize: 13, color: 'var(--text-muted)' }}>Click to add to the formula:</div>
          <div>
            {masterFields.map(f => <span key={f.code} className="cp-chip" title={f.label} onClick={() => insert(f.code)}>{f.code}</span>)}
            {earlierColumns.map(c => <span key={c.fieldCode} className="cp-chip" title={`${c.label} calculated earlier`} onClick={() => insert('$' + c.fieldCode)}>${c.fieldCode}</span>)}
            {['+', '-', '*', '/', '(', ')'].map(o => <span key={o} className="cp-chip" onClick={() => insert(o)}>{o}</span>)}
          </div>
          <div className="form-group" style={{ marginTop: 12, maxWidth: 260 }}>
            <label>Rounding</label>
            <select value={rounding} onChange={e => setRounding(e.target.value)}>{ROUNDING_CHOICES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}</select>
          </div>
        </>
      )}

      <div className="card" style={{ padding: 14, marginTop: 12, background: '#f8fafc' }}>
        <div style={{ fontWeight: 600, marginBottom: 8 }}>Try it with numbers</div>
        <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
          {usedCodes.length === 0 && <span className="text-muted" style={{ fontSize: 13 }}>Write the formula first, then type sample values here.</span>}
          {usedCodes.map(c => (
            <div key={c} className="form-group" style={{ margin: 0 }}>
              <label>{c}</label>
              <input style={{ width: 80 }} value={inputs[c] ?? ''} onChange={e => { setInputs({ ...inputs, [c]: e.target.value }); setTest(null) }} />
            </div>))}
          <button className="btn btn-secondary" style={{ alignSelf: 'flex-end' }} onClick={runTest} disabled={busy}>Check formula</button>
        </div>
        {test && test.problems.length > 0 && <div style={{ marginTop: 10 }}>{test.problems.map((p, i) => (
          <div key={i} className="cp-field-error"><b>{p.message}</b> {p.fix}</div>))}</div>}
        {test && test.problems.length === 0 && (
          <div style={{ marginTop: 10, fontSize: 14 }}>
            {test.result?.status === 'OK' || test.result?.value
              ? <>The formula works. Result: <b>{test.result?.value}</b></>
              : <>The formula is written correctly. {test.result?.message} {test.result?.fix}</>}
          </div>)}
      </div>

      <div className="flex gap-2 mt-4" style={{ justifyContent: 'flex-end' }}>
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={busy}>Save as draft</button>
      </div>
    </Modal>
  )
}
