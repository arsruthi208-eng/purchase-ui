import { useEffect, useState, useCallback, useRef } from 'react'
import { dcSubline } from '../utils/dcSubline'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2 } from '../icons'
import { SearchableSelect } from '../components/ui/SearchableSelect'
import { cuttingApi, type CuttingOrder, type CreateCuttingRequest, type CreateCuttingItemRequest } from '../api/cutting'
import { type FabricRoll, fabricRollsApi } from '../api/fabricRolls'
import { schoolsApi, type School } from '../api/schools'
import { schoolOrdersApi, type SchoolOrderSummary, type SchoolOrderDetail } from '../api/schoolOrders'
import { stylesApi, type Style } from '../api/styles'
import { fabricsApi, type Fabric } from '../api/fabrics'
import { coloursApi, type Colour } from '../api/colours'
import { stockApi } from '../api/stock'
import { useApiList } from '../hooks/useApiData'
import { Modal, FormError, FormActions, AlertDialog, type StockShortfall, statusBadge, today, LoadError, FilterBar, SortableTh } from '../components/ui'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { shortUnit } from '../utils/units'

/** Sentinel in the school-order dropdown: sample cutting with no linked sales order */
const SAMPLES = '__SAMPLES__'

/** Extended line state that also tracks roll selection */
interface LineState {
  styleId: string
  fabricId: string
  colourId: string
  gender: string
  standard: string
  size: string
  quantity: number
  fabricConsumed: number
  notes?: string
  availableRolls: FabricRoll[]
  selectedRollIds: string[]
}

const emptyLine = (): LineState => ({
  styleId: '', fabricId: '', colourId: '', gender: 'BOYS', standard: '', size: '', quantity: 0,
  fabricConsumed: 0, availableRolls: [], selectedRollIds: [],
})

/** Compact roll picker shown per cutting line */
function RollPicker({
  rolls,
  selectedIds,
  blockedIds = [],
  onToggle,
  requiredMeters,
  unitOfMeasure,
}: {
  rolls: FabricRoll[]
  selectedIds: string[]
  /** Rolls already picked on another line of this form */
  blockedIds?: string[]
  onToggle: (id: string) => void
  requiredMeters?: number
  unitOfMeasure: string
}) {
  const unit = shortUnit(unitOfMeasure)
  const availableRolls = rolls.filter(r => r.status === 'AVAILABLE' && !blockedIds.includes(r.id))
  const reservedRolls  = rolls.filter(r => r.status === 'IN_USE')

  if (rolls.length === 0) return (
    <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '4px 0' }}>
      No rolls for this fabric yet.
    </div>
  )
  const selectedMeters = availableRolls.filter(r => selectedIds.includes(r.id)).reduce((s, r) => s + r.quantityMeters, 0)
  const reservedMeters = reservedRolls.reduce((s, r) => s + r.quantityMeters, 0)
  const shortage = requiredMeters != null && requiredMeters > 0 ? requiredMeters - selectedMeters : 0

  return (
    <div>
      {/* Required vs selected summary bar */}
      {requiredMeters != null && requiredMeters > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          marginBottom: 6, padding: '5px 10px',
          background: selectedMeters >= requiredMeters ? '#dcfce7' : '#fef9c3',
          borderRadius: 6, border: `1px solid ${selectedMeters >= requiredMeters ? '#86efac' : '#fde047'}`,
        }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#92400e' }}>
            Required: <strong style={{ fontSize: 13, color: '#78350f' }}>{requiredMeters.toFixed(2)} {unit}</strong>
          </span>
          <span style={{ fontSize: 11, fontWeight: 700, color: selectedMeters >= requiredMeters ? '#15803d' : '#b45309' }}>
            Selected: {selectedMeters.toFixed(2)} {unit}
            {shortage > 0 && <span style={{ color: '#dc2626', marginLeft: 6 }}>({shortage.toFixed(2)} {unit} short)</span>}
            {shortage <= 0 && selectedMeters > 0 && <span style={{ color: '#15803d', marginLeft: 6 }}>✓</span>}
          </span>
        </div>
      )}

      {/* Reserved rolls notice — only shown if some rolls are IN_USE */}
      {reservedRolls.length > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 6,
          marginBottom: 6, padding: '5px 10px',
          background: '#fef3c7', borderRadius: 6, border: '1px solid #fde68a',
          fontSize: 11, color: '#92400e',
        }}>
          <span style={{ fontWeight: 700 }}>⚠ {reservedRolls.length} roll{reservedRolls.length !== 1 ? 's' : ''} ({reservedMeters.toFixed(2)} {unit}) reserved in a Draft DC</span>
          <span style={{ color: '#b45309' }}>— shown below in grey, not selectable</span>
        </div>
      )}

      {/* Roll count bar */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        marginBottom: 8, padding: '5px 10px',
        background: selectedIds.length > 0 ? '#eff6ff' : '#f8fafc',
        borderRadius: 6, border: '1px solid var(--border)',
      }}>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Tap a roll to select / deselect &nbsp;·&nbsp; {availableRolls.length} available
        </span>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--navy)' }}>
          {selectedIds.length} selected &nbsp;=&nbsp; {selectedMeters.toFixed(2)} {unit}
        </span>
      </div>

      {/* Roll grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 6 }}>
        {/* AVAILABLE rolls — selectable */}
        {availableRolls.map(r => {
          const selected = selectedIds.includes(r.id)
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => onToggle(r.id)}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
                padding: '7px 10px', borderRadius: 7, cursor: 'pointer',
                transition: 'background 0.12s, border-color 0.12s',
                background: selected ? 'var(--navy)' : '#fff',
                color: selected ? '#fff' : 'var(--text)',
                border: `1.5px solid ${selected ? 'var(--navy)' : 'var(--border)'}`,
                textAlign: 'left',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, opacity: selected ? 0.75 : 0.5, letterSpacing: '0.03em' }}>
                ROLL NO: {r.rollNumber}
              </span>
              <span style={{ fontSize: 14, marginTop: 3, opacity: 0.85 }}>
                {r.quantityMeters.toFixed(2)} {unit}
              </span>
            </button>
          )
        })}

        {/* IN_USE rolls — greyed out, not selectable, labelled "Reserved" */}
        {reservedRolls.map(r => (
          <div
            key={r.id}
            title="Reserved in a Draft Cutting DC — confirm or edit that DC to free this roll"
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
              padding: '7px 10px', borderRadius: 7,
              background: '#f3f4f6', color: '#9ca3af',
              border: '1.5px dashed #d1d5db',
              textAlign: 'left', cursor: 'not-allowed',
            }}
          >
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.03em', color: '#d97706' }}>
              RESERVED
            </span>
            <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.03em', marginTop: 1 }}>
              ROLL #{r.rollNumber}
            </span>
            <span style={{ fontSize: 13, marginTop: 3 }}>
              {r.quantityMeters.toFixed(2)} {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function Cutting() {
  const navigate = useNavigate()
  const [orders, setOrders] = useState<CuttingOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [schoolFilter, setSchoolFilter] = useState('')
  const [search, setSearch] = useState('')
  const { data: schools }      = useApiList<School>(() => schoolsApi.list())
  const { data: schoolOrders } = useApiList<SchoolOrderSummary>(() => schoolOrdersApi.list())
  const { data: styles }       = useApiList<Style>(() => stylesApi.list())
  const { data: fabrics }      = useApiList<Fabric>(() => fabricsApi.list())
  const { data: colours }      = useApiList<Colour>(() => coloursApi.list())

  const confirmedOrders = schoolOrders.filter(o => o.status === 'CONFIRMED')

  const [showForm, setShowForm] = useState(false)
  const [schoolOrderId, setSchoolOrderId] = useState('')
  const [lockedSchoolId, setLockedSchoolId] = useState('')
  const [schoolId, setSchoolId] = useState('')
  const [cuttingDate, setCuttingDate] = useState(today())
  const [sentToPersonName, setSentToPersonName] = useState('')
  const [lines, setLines] = useState<LineState[]>([emptyLine()])

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { dialog: alertDialog, showError: showAlertError, showConfirm, showWarning: showAlertWarning } = useAlertDialog()
  const [stockDialog, setStockDialog] = useState<StockShortfall[] | null>(null)

  const styleMap = Object.fromEntries(styles.map(s => [s.id, s]))
  // Keep a stable ref so async callbacks always see the latest styleMap
  const styleMapRef = useRef(styleMap)
  useEffect(() => { styleMapRef.current = styleMap }, [styleMap])

  const load = () => {
    setLoading(true)
    setLoadError('')
    cuttingApi.list()
      .then(setOrders)
      .catch((e: Error) => setLoadError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  const openCreate = () => {
    setSchoolOrderId('')
    setLockedSchoolId('')
    setSchoolId(schools[0]?.id ?? '')
    setCuttingDate(today())
    setSentToPersonName('')
    setLines([emptyLine()])
    setError('')
    setShowForm(true)
  }

  /** Load available rolls whenever a fabric is selected on a line.
   *  Falls back to style.fabricConsumptionRate × qty when no rolls exist yet. */
  const loadRollsForLine = useCallback(async (idx: number, fabricId: string) => {
    if (!fabricId) {
      setLines(prev => prev.map((l, i) => i === idx ? { ...l, fabricId, availableRolls: [], selectedRollIds: [], fabricConsumed: 0 } : l))
      return
    }
    try {
      // Fetch ALL non-consumed rolls (AVAILABLE + IN_USE) so reserved rolls are visible
      const rolls = await fabricRollsApi.allActive(fabricId)
      setLines(prev => prev.map((l, i) => {
        if (i !== idx) return l
        // If rolls exist → let user pick (consumed = 0 until rolls are selected)
        // If no rolls yet → auto-calc from style's rate so the user can still save
        let fabricConsumed = 0
        if (rolls.length === 0) {
          const rate = styleMapRef.current[l.styleId]?.fabricConsumptionRate
          if (rate && l.quantity > 0) {
            fabricConsumed = Math.round(l.quantity * rate * 100) / 100
          }
        }
        return { ...l, fabricId, availableRolls: rolls, selectedRollIds: [], fabricConsumed }
      }))
    } catch {
      setLines(prev => prev.map((l, i) => i === idx ? { ...l, fabricId } : l))
    }
  }, [])

  const toggleRoll = (lineIdx: number, rollId: string) => {
    setLines(prev => prev.map((l, i) => {
      if (i !== lineIdx) return l
      const isSelected = l.selectedRollIds.includes(rollId)
      const selectedRollIds = isSelected
        ? l.selectedRollIds.filter(id => id !== rollId)
        : [...l.selectedRollIds, rollId]
      // fabricConsumed = qty × consumption rate (accurate per-line cut amount).
      // This is correct for both kg-based and meter-based fabrics:
      //   kg  : qty × 0.25 kg/pc  (one roll shared across all size lines)
      //   meter: qty × 1.30 m/pc  (actual metres cut, not full roll length)
      // If no rate is configured on the style, fall back to sum of roll quantities
      // so the user is not blocked when rate is missing.
      const rate = styleMapRef.current[l.styleId]?.fabricConsumptionRate
      let fabricConsumed: number
      if (rate && l.quantity > 0 && selectedRollIds.length > 0) {
        fabricConsumed = Math.round(l.quantity * rate * 100) / 100
      } else if (selectedRollIds.length === 0) {
        fabricConsumed = 0
      } else {
        // Fallback: no rate configured — use sum of selected roll quantities
        fabricConsumed = Math.round(
          l.availableRolls
            .filter(r => selectedRollIds.includes(r.id))
            .reduce((s, r) => s + r.quantityMeters, 0) * 1000
        ) / 1000
      }
      return { ...l, selectedRollIds, fabricConsumed }
    }))
  }

  const isSamples = schoolOrderId === SAMPLES

  const onSchoolOrderChange = async (soId: string) => {
    setSchoolOrderId(soId)
    if (!soId) {
      setLockedSchoolId('')
      setLines([emptyLine()])
      return
    }
    // Sample cutting: no sales order — unlock school and leave lines blank for manual entry
    if (soId === SAMPLES) {
      setLockedSchoolId('')
      setLines([emptyLine()])
      return
    }
    try {
      const detail: SchoolOrderDetail = await schoolOrdersApi.getById(soId)
      setLockedSchoolId(detail.schoolId)
      setSchoolId(detail.schoolId)
      // Group per-size school-order items into one line per style+gender+standard
      const groups = new Map<string, { item: typeof detail.items[number]; qty: number }>()
      detail.items.forEach(item => {
        const key = `${item.styleId}|${item.gender}|${item.standard}`
        const g = groups.get(key)
        if (g) g.qty += item.quantity
        else groups.set(key, { item, qty: item.quantity })
      })
      const autoLines: LineState[] = Array.from(groups.values()).map(({ item, qty }) => {
        const rate = styleMapRef.current[item.styleId]?.fabricConsumptionRate
        const fabricConsumed = rate && qty > 0 ? Math.round(qty * rate * 100) / 100 : 0
        return {
          styleId: item.styleId,
          fabricId: '',
          colourId: '',
          gender: item.gender,
          standard: item.standard,
          size: '',
          quantity: qty,
          fabricConsumed,
          availableRolls: [],
          selectedRollIds: [],
        }
      })
      setLines(autoLines.length > 0 ? autoLines : [emptyLine()])
    } catch {
      // ignore
    }
  }

  const updateLine = (idx: number, patch: Partial<LineState>) => {
    setLines(prev => prev.map((line, i) => {
      if (i !== idx) return line
      const merged = { ...line, ...patch }
      // Auto-recalculate fabric consumed when qty or style changes (only if no rolls selected)
      if (('quantity' in patch || 'styleId' in patch) && merged.selectedRollIds.length === 0) {
        const rate = styleMapRef.current[merged.styleId]?.fabricConsumptionRate
        if (rate && merged.quantity > 0) {
          merged.fabricConsumed = Math.round(merged.quantity * rate * 100) / 100
        }
      }
      return merged
    }))
  }

  const applyFabricToAll = async (fabricId: string, colourId: string) => {
    setLines(prev => prev.map((l, i) => i === 0 ? l : { ...l, colourId }))
    for (let i = 1; i < lines.length; i++) await loadRollsForLine(i, fabricId)
  }

  const removeLine = (idx: number) => setLines(prev => prev.filter((_, i) => i !== idx))

  const checkAndSave = async () => {
    if (!schoolOrderId) { setError('School order is required (or choose SAMPLES)'); return }
    if (!schoolId || !cuttingDate) { setError('School and date are required'); return }
    if (lines.some(l => !l.styleId || !l.fabricId || !l.gender || !l.quantity)) {
      setError('Each line needs style, fabric, gender, and quantity'); return
    }
    if (lines.some(l => !l.fabricConsumed || l.fabricConsumed <= 0)) {
      setError('Each line must have fabric consumed > 0. Select rolls or ensure style has a fabric rate.'); return
    }

    // Selected rolls must physically hold what is being cut (shared rolls counted once)
    {
      const byFabric: Record<string, { need: number; rolls: Map<string, number>; name: string }> = {}
      lines.forEach(l => {
        if (l.selectedRollIds.length === 0) return
        const g = (byFabric[l.fabricId] ??= {
          need: 0, rolls: new Map(), name: fabrics.find(f => f.id === l.fabricId)?.fabricName ?? l.fabricId,
        })
        g.need += l.fabricConsumed
        l.availableRolls.filter(r => l.selectedRollIds.includes(r.id)).forEach(r => g.rolls.set(r.id, r.quantityMeters))
      })
      for (const g of Object.values(byFabric)) {
        const have = [...g.rolls.values()].reduce((s, x) => s + x, 0)
        if (g.need > have + 0.0005) {
          setError(`${g.name}: selected rolls hold only ${have.toFixed(2)} but ${g.need.toFixed(2)} is required — select more rolls.`)
          return
        }
      }
    }

    // Check fabric stock balances
    try {
      const balances = await stockApi.listBalances('FABRIC')
      const balanceMap = Object.fromEntries(balances.map(b => [b.referenceId, b.balance]))
      const required: Record<string, { qty: number; name: string }> = {}
      lines.forEach(l => {
        const fab = fabrics.find(f => f.id === l.fabricId)
        if (!required[l.fabricId]) required[l.fabricId] = { qty: 0, name: fab?.fabricName ?? l.fabricId }
        required[l.fabricId].qty += l.fabricConsumed
      })
      const shortfalls: StockShortfall[] = Object.entries(required)
        .filter(([id, { qty }]) => (balanceMap[id] ?? 0) < qty)
        .map(([id, { qty, name }]) => ({
          name, required: qty, available: balanceMap[id] ?? 0, shortfall: qty - (balanceMap[id] ?? 0),
          unit: shortUnit(fabrics.find(f => f.id === id)?.unitOfMeasure ?? 'METER'),
        }))
      if (shortfalls.length > 0) { setStockDialog(shortfalls); return }

      // Non-blocking: warn if cutting would drop any fabric below its minStockMeters
      const belowMin: string[] = Object.entries(required).filter(([id, { qty }]) => {
        const fab = fabrics.find(f => f.id === id)
        if (!fab?.minStockMeters) return false
        const remaining = (balanceMap[id] ?? 0) - qty
        return remaining < fab.minStockMeters
      }).map(([id, { name }]) => {
        const fab = fabrics.find(f => f.id === id)
        const remaining = (balanceMap[id] ?? 0) - (required[id]?.qty ?? 0)
        const unit = shortUnit(fab?.unitOfMeasure ?? 'METER')
        return `${name} (will have ${remaining.toLocaleString()} ${unit}, min is ${fab!.minStockMeters!.toLocaleString()} ${unit})`
      })
      if (belowMin.length > 0) {
        showAlertWarning(
          'Stock Below Minimum',
          `After this cutting, the following fabrics will drop below minimum stock:\n\n${belowMin.join('\n')}\n\nDo you want to proceed?`,
          doSave
        )
        return   // wait for user's choice — doSave runs only if they click "Proceed anyway"
      }
    } catch { /* allow save if stock check fails */ }

    await doSave()
  }

  const doSave = async () => {
    setSaving(true); setError('')
    try {
      const payload: CreateCuttingRequest = {
        schoolId,
        schoolOrderId: isSamples ? undefined : (schoolOrderId || undefined),
        cuttingDate,
        notes: isSamples ? 'SAMPLES' : undefined,
        sentToPersonName: sentToPersonName || undefined,
        items: lines.map(l => ({
          styleId: l.styleId,
          fabricId: l.fabricId,
          colourId: l.colourId || undefined,
          gender: l.gender,
          standard: l.standard,
          size: l.size || undefined,
          quantity: l.quantity,
          fabricConsumed: l.fabricConsumed,
          notes: l.notes,
          rollIds: l.selectedRollIds.length > 0 ? l.selectedRollIds : undefined,
        }) satisfies CreateCuttingItemRequest),
      }
      await cuttingApi.create(payload)
      setShowForm(false); load()
    } catch (e: any) {
      if (isForbiddenError(e)) showAlertError('Access Denied', PERMISSION_DENIED_MSG)
      else setError(e.message)
    } finally { setSaving(false) }
  }

  const confirmOrder = (id: string) => {
    showConfirm(
      'Confirm Cutting Order',
      'Fabric stock will be deducted and rolls marked as consumed. This cannot be undone.',
      async () => { try { await cuttingApi.confirm(id); load() } catch (e: any) { isForbiddenError(e) ? showAlertError('Access Denied', PERMISSION_DENIED_MSG) : showAlertError('Confirm Failed', e.message) } }
    )
  }

  const deleteOrder = (o: CuttingOrder, e: React.MouseEvent) => {
    e.stopPropagation()
    showConfirm(
      'Delete Cutting Order',
      `Permanently delete ${o.cuttingNumber}? Assigned rolls will be released back to AVAILABLE.`,
      async () => {
        try { await cuttingApi.delete(o.id); load() }
        catch (err: any) { isForbiddenError(err) ? showAlertError('Access Denied', PERMISSION_DENIED_MSG) : showAlertError('Delete Failed', err.response?.data?.message ?? err.message) }
      }
    )
  }

  const [sortDesc, setSortDesc] = useState(true)
  const filtered = orders.filter(r => {
    if (statusFilter && r.status !== statusFilter) return false
    if (schoolFilter && r.schoolName !== schoolFilter) return false
    if (search) {
      const q = search.toLowerCase()
      if (!(r.cuttingNumber.toLowerCase().includes(q) || (r.schoolName ?? '').toLowerCase().includes(q) || (r.sentToPersonName ?? '').toLowerCase().includes(q))) return false
    }
    return true
  })
  const sorted = [...filtered].sort((a, b) =>
    sortDesc ? b.cuttingDate.localeCompare(a.cuttingDate) : a.cuttingDate.localeCompare(b.cuttingDate)
  )

  return (
    <div className="page">
      {alertDialog}
      <div className="page-header">
        <div>
          <div className="page-title">Cutting DC</div>
          <div className="page-subtitle">{orders.length} cutting orders</div>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} />New Cutting</button>
      </div>

      {stockDialog && (
        <AlertDialog
          title="Insufficient Fabric Stock"
          message="The following fabrics do not have enough stock for this cutting order."
          stockShortfalls={stockDialog}
          variant="error"
          onClose={() => setStockDialog(null)}
        />
      )}

      {showForm && (
        <Modal title="New Cutting Order" onClose={() => setShowForm(false)} width={820}>
          <FormError message={error} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
            <div className="form-group">
              <label>School Order *</label>
              <SearchableSelect
                value={schoolOrderId}
                onChange={onSchoolOrderChange}
                placeholder="Select school order…"
                options={[
                  { value: SAMPLES, label: 'SAMPLES', sublabel: 'Manual sample cutting — no sales order' },
                  ...confirmedOrders.map(o => ({ value: o.id, label: `${o.orderNumber} — ${o.schoolName}`, sublabel: o.subject })),
                ]}
              />
            </div>
            <div className="form-group">
              <label>School *</label>
              {lockedSchoolId && !isSamples ? (
                <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 14, fontWeight: 500 }}>
                  {schools.find(s => s.id === lockedSchoolId)?.schoolName ?? lockedSchoolId}
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>from school order</span>
                </div>
              ) : (
                <SearchableSelect
                  value={schoolId}
                  onChange={setSchoolId}
                  placeholder="Select school"
                  options={schools.map(s => ({ value: s.id, label: s.schoolName }))}
                />
              )}
            </div>
            <div className="form-group">
              <label>Cutting Date *</label>
              <input type="date" value={cuttingDate} onChange={e => setCuttingDate(e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label>Received by (optional)</label>
            <input type="text" placeholder="Name of person who received the cutting order…"
              value={sentToPersonName} onChange={e => setSentToPersonName(e.target.value)} />
          </div>

          {/* Line items */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>Items</span>
            {isSamples ? (
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>SAMPLES — fill style, fabric, gender, qty manually</span>
            ) : schoolOrderId ? (
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Auto-filled from school order — select fabric and rolls per line</span>
            ) : null}
          </div>

          <div style={{ maxHeight: 480, overflowY: 'auto' }}>
            {lines.map((line, idx) => (
              <div key={idx} style={{ marginBottom: 14, padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid var(--border)' }}>
                {/* Row 1: Style, Fabric + Delete */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 6, alignItems: 'center', marginBottom: 6 }}>
                  <SearchableSelect
                    value={line.styleId}
                    onChange={v => updateLine(idx, { styleId: v })}
                    placeholder="Style…"
                    options={styles.map(s => ({ value: s.id, label: s.styleName }))}
                  />
                  <SearchableSelect
                    value={line.fabricId}
                    onChange={v => loadRollsForLine(idx, v)}
                    placeholder="Fabric…"
                    options={fabrics.map(f => ({ value: f.id, label: `${f.fabricCode} — ${f.fabricName}` }))}
                  />
                  <button className="btn-icon" style={{ color: '#dc2626' }} title="Remove" disabled={lines.length === 1} onClick={() => removeLine(idx)}>
                    <Trash2 size={14} />
                  </button>
                </div>
                {/* Row 2: Colour | Gender | Std | Size | Qty */}
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(110px, 1.5fr) 90px minmax(80px, 1fr) 90px', gap: 6, alignItems: 'center', marginBottom: 8 }}>
                  <SearchableSelect
                    value={line.colourId ?? ''}
                    onChange={v => updateLine(idx, { colourId: v })}
                    placeholder="Colour"
                    options={colours.map(c => ({ value: c.id, label: c.colourName }))}
                  />
                  <select value={line.gender} onChange={e => updateLine(idx, { gender: e.target.value })}
                    style={{ width: '100%' }}>
                    <option value="BOYS">BOYS</option>
                    <option value="GIRLS">GIRLS</option>
                    <option value="UNISEX">UNISEX</option>
                  </select>
                  <input placeholder="Std" value={line.standard} onChange={e => updateLine(idx, { standard: e.target.value })}
                    style={{ width: '100%', minWidth: 0 }} />
                  <input type="number" placeholder="Qty" value={line.quantity || ''}
                    onChange={e => updateLine(idx, { quantity: Number(e.target.value) })}
                    style={{ width: '100%', minWidth: 0 }} />
                </div>

                {idx === 0 && line.fabricId && lines.length > 1 && (
                  <button type="button" className="btn btn-sm btn-secondary" style={{ marginBottom: 8 }}
                    onClick={() => applyFabricToAll(line.fabricId, line.colourId)}>
                    Use this fabric &amp; colour for all lines
                  </button>
                )}

                {/* Row 2: Roll picker or fabric consumed display */}
                {line.fabricId ? (() => {
                  const rate = styleMap[line.styleId]?.fabricConsumptionRate
                  const requiredMeters = rate && line.quantity > 0
                    ? Math.round(line.quantity * rate * 100) / 100
                    : undefined
                  const lineUnit = fabrics.find(f => f.id === line.fabricId)?.unitOfMeasure ?? 'METER'
                  const unit = shortUnit(lineUnit)
                  return (
                    <div>
                      {requiredMeters != null && line.availableRolls.length > 0 && (
                        <div style={{
                          fontSize: 12, marginBottom: 6, padding: '4px 10px',
                          background: '#f0fdf4', borderRadius: 6, border: '1px solid #bbf7d0',
                          display: 'flex', alignItems: 'center', gap: 6,
                        }}>
                          <span style={{ color: '#15803d', fontWeight: 700 }}>📐 Required fabric:</span>
                          <strong style={{ fontSize: 14, color: '#166534' }}>{requiredMeters.toFixed(2)} {unit}</strong>
                          <span style={{ color: '#6b7280', fontSize: 11 }}>({rate} {unit}/pc × {line.quantity} pcs)</span>
                        </div>
                      )}
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>
                        Select rolls to assign →
                      </div>
                      <RollPicker
                        rolls={line.availableRolls}
                        selectedIds={line.selectedRollIds}
                        blockedIds={lines.flatMap((l, i) => i === idx ? [] : l.selectedRollIds)}
                        onToggle={rollId => toggleRoll(idx, rollId)}
                        requiredMeters={requiredMeters}
                        unitOfMeasure={lineUnit}
                      />
                      <div style={{ marginTop: 6, fontSize: 12 }}>
                        <span style={{ color: 'var(--text-muted)' }}>Fabric consumed: </span>
                        <strong style={{ color: line.fabricConsumed > 0 ? 'var(--navy)' : '#dc2626' }}>
                          {line.fabricConsumed.toFixed(2)} {unit}
                        </strong>
                        {line.availableRolls.length === 0 && rate && line.selectedRollIds.length === 0 && (
                          <span style={{ color: '#92400e', fontSize: 11, marginLeft: 8, background: '#fef3c7', padding: '1px 6px', borderRadius: 4 }}>
                            auto from rate: {rate} {unit}/pc × {line.quantity}
                          </span>
                        )}
                        {line.selectedRollIds.length > 0 && (
                          <span style={{ color: 'var(--text-muted)', fontSize: 11, marginLeft: 8 }}>
                            from {line.selectedRollIds.length} roll{line.selectedRollIds.length !== 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                      {line.fabricId && line.availableRolls.length === 0 && !rate && (
                        <div style={{ marginTop: 6 }}>
                          <label style={{ fontSize: 11, color: '#b45309', fontWeight: 600 }}>
                            No rolls and no rate — enter quantity manually:
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            placeholder={`Fabric consumed (${unit})`}
                            value={line.fabricConsumed || ''}
                            onChange={e => updateLine(idx, { fabricConsumed: Number(e.target.value) })}
                            style={{ marginTop: 4, width: 160, fontSize: 13 }}
                          />
                        </div>
                      )}
                    </div>
                  )
                })() : (
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Select a fabric to see available rolls.</div>
                )}
              </div>
            ))}
          </div>

          <button type="button" className="btn btn-sm btn-secondary" style={{ marginTop: 4 }}
            onClick={() => setLines(prev => [...prev, emptyLine()])}>
            + Add line
          </button>

          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>
            Total: <strong>{lines.reduce((s, l) => s + (l.quantity || 0), 0)} pcs</strong>
            {' · '}Fabric required: <strong>{lines.reduce((s, l) => s + (l.fabricConsumed || 0), 0).toFixed(2)}</strong>
          </div>

          <FormActions onCancel={() => setShowForm(false)} onSave={checkAndSave} saving={saving} />
        </Modal>
      )}

      <div className="card">
        <FilterBar
          filters={[
            { label: 'School', options: Array.from(new Set(orders.map(o => o.schoolName))).sort().map(n => ({ value: n, label: n })), value: schoolFilter, onChange: setSchoolFilter, allLabel: 'All schools' },
            { label: 'Status', options: [{ value: 'DRAFT', label: 'Draft' }, { value: 'CONFIRMED', label: 'Confirmed' }], value: statusFilter, onChange: setStatusFilter, allLabel: 'All statuses' },
          ]}
          search={{ placeholder: 'Cutting #, school, received by…', value: search, onChange: setSearch }}
          count={filtered.length} countLabel="orders"
        />
        {loadError ? (
          <LoadError message={loadError} onRetry={load} />
        ) : loading ? <div className="loading">Loading…</div> : (
          <table>
            <thead>
              <tr>
                <th>Cutting #</th>
                <th>School</th>
                <SortableTh label="Date" desc={sortDesc} onToggle={() => setSortDesc(p => !p)} />
                <th>Received By</th>
                <th style={{ textAlign: 'right' }}>Items</th>
                <th>Status</th>
                <th style={{ width: 120 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={6}><div className="empty-state">No cutting orders yet</div></td></tr>
              ) : sorted.map(o => (
                <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/cutting/${o.id}`)}>
                  <td style={{ fontWeight: 600, color: 'var(--navy)' }}>{o.cuttingNumber}{(dcSubline(o) || (!o.schoolOrderId || o.notes === 'SAMPLES')) && <div style={{ fontWeight: 400, fontSize: 14, color: 'var(--text-muted)', marginTop: 2 }}>{!o.schoolOrderId || o.notes === 'SAMPLES' ? 'SAMPLES' : dcSubline(o)}</div>}</td>
                  <td>{o.schoolName}</td>
                  <td>{o.cuttingDate}</td>
                  <td style={{ color: o.sentToPersonName ? undefined : 'var(--text-muted)', fontSize: 15 }}>{o.sentToPersonName ?? '—'}</td>
                  <td style={{ textAlign: 'right' }}>{o.items?.length ?? 0}</td>
                  <td><span className={`badge ${statusBadge(o.status)}`}>{o.status}</span></td>
                  <td onClick={e => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                    {o.status === 'DRAFT' && (
                      <button className="btn btn-sm btn-secondary" onClick={() => confirmOrder(o.id)}>Confirm</button>
                    )}
                    {o.status === 'DRAFT' ? (
                      <button className="btn-icon" title="Delete draft" style={{ color: '#dc2626', marginLeft: 6 }} onClick={e => deleteOrder(o, e)}>
                        <Trash2 size={14} />
                      </button>
                    ) : (
                      <Trash2 size={14} style={{ color: '#d1d5db', marginLeft: 6, verticalAlign: 'middle' }} aria-label="Cannot delete — already confirmed" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
