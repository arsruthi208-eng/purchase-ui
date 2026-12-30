import { useEffect, useState } from 'react'
import { Plus, Pencil, Trash2, Package, Download, Scale } from '../icons'
import { SearchableSelect } from '../components/ui/SearchableSelect'
import { stockApi, type StockEntry, type StockBalanceSummary, type CreateStockEntryRequest } from '../api/stock'
import { type FabricRoll, type RollEntry, fabricRollsApi } from '../api/fabricRolls'
import { fabricsApi, type Fabric } from '../api/fabrics'
import { accessoriesApi, type Accessory } from '../api/accessories'
import { Modal, FormError, FormActions, statusBadge, today, SortableTh, StockAlertBanner, PresetOrCustomSelect } from '../components/ui'
import { useAlertDialog } from '../hooks/useAlertDialog'
import { isForbiddenError, PERMISSION_DENIED_MSG } from '../utils/permissions'
import { shortUnit, unitWord, UOM_PRESETS } from '../utils/units'
import { useAuth } from '../context/AuthContext'
import { exportStockSummary } from '../utils/exportStockSummary'
import { StockStatementDrawer } from '../components/StockStatementDrawer'
import './stock.css'

const ITEM_TYPES = ['FABRIC', 'ACCESSORY'] as const
const VIEWS = ['balance', 'entries'] as const
type View = typeof VIEWS[number]

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} style={{
      padding: '5px 14px', borderRadius: 20, fontSize: 12.5, fontWeight: 500, cursor: 'pointer',
      border: '1.5px solid ' + (active ? 'var(--navy)' : 'var(--border)'),
      background: active ? 'var(--navy)' : 'var(--white)',
      color: active ? 'var(--white)' : 'var(--text-muted)',
    }}>{children}</button>
  )
}

/** Roll sub-table used inside the stock creation form for FABRIC entries */
function RollSubTable({
  rolls, onChange, startRollNumber, unitOfMeasure,
}: {
  rolls: RollEntry[]
  onChange: (rolls: RollEntry[]) => void
  startRollNumber: number
  unitOfMeasure: string
}) {
  const unit = shortUnit(unitOfMeasure)
  const addRow = () => {
    const used = rolls.map((r, i) => r.rollNumber ?? startRollNumber + i)
    const next = (used.length ? Math.max(...used) : startRollNumber - 1) + 1
    onChange([...rolls, { quantityMeters: 0, unitPrice: 0, rollNumber: next }])
  }
  const remove = (idx: number) => onChange(rolls.filter((_, i) => i !== idx))
  const updateMeters = (idx: number, val: number) =>
    onChange(rolls.map((r, i) => i === idx ? { ...r, quantityMeters: val } : r))

  const totalMeters = rolls.reduce((s, r) => s + r.quantityMeters, 0)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <label style={{ fontWeight: 600, fontSize: 13 }}>Roll Details *</label>
        <button type="button" className="btn btn-sm" onClick={addRow}
          style={{ fontSize: 12, padding: '3px 10px', background: 'var(--navy)', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
          <Plus size={12} style={{ marginRight: 3 }} /> Add Roll
        </button>
      </div>
      {rolls.length === 0
        ? <div style={{ padding: '12px 0', color: 'var(--text-muted)', fontSize: 13 }}>Click "Add Roll" to enter individual roll details.</div>
        : (
          <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
                <th style={{ padding: '6px 8px', textAlign: 'left', width: 60 }}>Roll #</th>
                <th style={{ padding: '6px 8px', textAlign: 'left' }}>{unitWord(unitOfMeasure)} (from label)</th>
                <th style={{ width: 32 }} />
              </tr>
            </thead>
            <tbody>
              {rolls.map((r, i) => (
                <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '6px 8px', color: 'var(--navy)', fontWeight: 700, fontFamily: 'monospace' }}>
                    {r.rollNumber ?? startRollNumber + i}
                  </td>
                  <td style={{ padding: '4px 6px' }}>
                    <input type="number" step="0.01" min="0" placeholder="e.g. 40.80"
                      value={r.quantityMeters || ''}
                      onChange={e => updateMeters(i, Number(e.target.value))}
                      style={{ width: '100%', padding: '4px 6px', border: '1px solid var(--border)', borderRadius: 4 }} />
                  </td>
                  <td style={{ padding: '4px' }}>
                    <button type="button" onClick={() => remove(i)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: 2 }}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ background: 'var(--bg)', fontWeight: 600 }}>
                <td colSpan={3} style={{ padding: '6px 8px', textAlign: 'right', color: 'var(--navy)' }}>
                  Total: {totalMeters.toFixed(2)} {unit}
                </td>
              </tr>
            </tfoot>
          </table>
        )}
    </div>
  )
}

/** Inline roll badge list shown in the entries view */
function RollBadgeList({ rolls, unitOfMeasure }: { rolls: { rollNumber: number; quantityMeters: number; unitPrice: number }[]; unitOfMeasure: string }) {
  const unit = shortUnit(unitOfMeasure)
  const [expanded, setExpanded] = useState(false)

  if (!rolls || rolls.length === 0) return <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>—</span>

  const COLLAPSE_THRESHOLD = 4
  const visible = expanded ? rolls : rolls.slice(0, COLLAPSE_THRESHOLD)
  const hidden  = rolls.length - COLLAPSE_THRESHOLD

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {/* Grid: Roll # | Qty — columns stay fixed across every row */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '40px 1fr',
        gap: '2px 0',
        fontSize: 12,
      }}>
        {visible.map(r => (
          <>
            <span key={`n-${r.rollNumber}`} style={{
              background: 'var(--navy, #1e3a5f)', color: '#fff',
              padding: '2px 6px', borderRadius: '4px 0 0 4px',
              fontFamily: 'monospace', fontWeight: 700, fontSize: 11,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              R{r.rollNumber}
            </span>
            <span key={`q-${r.rollNumber}`} style={{
              background: '#f1f5f9', color: '#1e293b',
              padding: '2px 8px', borderRadius: '0 4px 4px 0',
              fontFamily: 'monospace', fontWeight: 600, fontSize: 14,
              borderLeft: '1px solid #cbd5e1',
              display: 'flex', alignItems: 'center',
            }}>
              {r.quantityMeters.toFixed(2)}&thinsp;{unit}
            </span>
          </>
        ))}
      </div>

      {/* Show all / collapse toggle */}
      {rolls.length > COLLAPSE_THRESHOLD && (
        <button
          type="button"
          onClick={() => setExpanded(p => !p)}
          style={{
            background: 'none', border: 'none', cursor: 'pointer',
            padding: '1px 0', fontSize: 11, color: 'var(--navy)',
            textAlign: 'left', textDecoration: 'underline', width: 'fit-content',
          }}
        >
          {expanded ? 'Show less' : `+${hidden} more roll${hidden !== 1 ? 's' : ''}`}
        </button>
      )}
    </div>
  )
}

export default function Stock() {
  const { user } = useAuth()
  const role = user?.role ?? ''
  const [view, setView] = useState<View>('balance')
  const [itemType, setItemType] = useState<string>('FABRIC')

  const [balances, setBalances] = useState<StockBalanceSummary[]>([])
  const [balLoading, setBalLoading] = useState(true)
  const [entries, setEntries] = useState<StockEntry[]>([])
  const [entriesLoading, setEntriesLoading] = useState(false)

  const [fabrics, setFabrics] = useState<Fabric[]>([])
  const [accessories, setAccessories] = useState<Accessory[]>([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<Omit<CreateStockEntryRequest, 'rolls'>>({
    itemType: 'FABRIC', referenceId: '', quantity: 0, unitPrice: 0, unitOfMeasure: 'PCS', stockDate: today(), notes: '',
  })
  const [rolls, setRolls] = useState<RollEntry[]>([])
  const [fabricUnitPrice, setFabricUnitPrice] = useState(0)
  const [startRollNo, setStartRollNo] = useState(1)
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const { dialog, showWarning, showError, showConfirm } = useAlertDialog()

  // Godown match — adjust AVAILABLE roll meters
  const [showAdjust, setShowAdjust] = useState(false)
  const [adjustFabricId, setAdjustFabricId] = useState('')
  const [adjustDate, setAdjustDate] = useState(today())
  const [adjustReason, setAdjustReason] = useState('')
  const [adjustRolls, setAdjustRolls] = useState<(FabricRoll & { newMeters: number })[]>([])
  const [adjustLoading, setAdjustLoading] = useState(false)
  const [adjustSaving, setAdjustSaving] = useState(false)
  const [adjustError, setAdjustError] = useState('')

  // Item statement drawer + accessory godown-count adjustment
  const [statementItem, setStatementItem] = useState<StockBalanceSummary | null>(null)
  const [showAccAdjust, setShowAccAdjust] = useState(false)
  const [accAdjId, setAccAdjId] = useState('')
  const [accAdjQty, setAccAdjQty] = useState('')
  const [accAdjDate, setAccAdjDate] = useState(today())
  const [accAdjReason, setAccAdjReason] = useState('')
  const [accAdjSaving, setAccAdjSaving] = useState(false)
  const [accAdjError, setAccAdjError] = useState('')

  const isFabric = itemType === 'FABRIC'
  const unitOf = (referenceId: string) =>
    isFabric
      ? fabrics.find(f => f.id === referenceId)?.unitOfMeasure ?? 'METER'
      : accessories.find(a => a.id === referenceId)?.unitOfMeasure ?? 'PCS'
  /** Fabric: always from master. Accessory: prefer form override (PresetOrCustomSelect). */
  const formUnit = isFabric
    ? (form.referenceId ? unitOf(form.referenceId) : 'METER')
    : (form.unitOfMeasure?.trim() || (form.referenceId ? unitOf(form.referenceId) : 'PCS'))

  const [exporting, setExporting] = useState(false)
  const exportExcel = async () => {
    setExporting(true)
    try {
      const [fabs, accs, fBal, aBal] = await Promise.all([
        fabricsApi.list(), accessoriesApi.list(), stockApi.listBalances('FABRIC'), stockApi.listBalances('ACCESSORY'),
      ])
      exportStockSummary(fabs, accs, fBal, aBal)
    } catch (e: any) {
      if (isForbiddenError(e)) showError('Access Denied', PERMISSION_DENIED_MSG)
      else showError('Export Failed', e.message ?? 'Could not export stock')
    } finally {
      setExporting(false)
    }
  }

  const loadBalances = () => {
    setBalLoading(true)
    stockApi.listBalances(itemType).then(setBalances).finally(() => setBalLoading(false))
  }
  const loadEntries = () => {
    setEntriesLoading(true)
    stockApi.list(itemType).then(setEntries).finally(() => setEntriesLoading(false))
  }

  const deleteStockEntry = (e: StockEntry, evt: React.MouseEvent) => {
    evt.stopPropagation()
    showConfirm(
      'Delete Stock Entry',
      `Permanently delete this stock entry for ${e.referenceName} on ${e.stockDate}? This cannot be undone.`,
      async () => {
        try { await stockApi.deleteEntry(e.id); loadEntries(); loadBalances() }
        catch (err: any) { isForbiddenError(err) ? showError('Access Denied', PERMISSION_DENIED_MSG) : showError('Delete Failed', (err as any).response?.data?.message ?? (err as Error).message) }
      }
    )
  }

  useEffect(() => {
    loadBalances()
    if (view === 'entries') loadEntries()
  }, [itemType])

  useEffect(() => {
    if (view === 'entries' && entries.length === 0) loadEntries()
  }, [view])

  useEffect(() => {
    fabricsApi.list().then(setFabrics)
    accessoriesApi.list().then(setAccessories)
  }, [])

  // When fabric changes in form, fetch next roll number
  const onFabricChange = (fabricId: string) => {
    setForm(p => ({ ...p, referenceId: fabricId }))
    setRolls([])
    setFabricUnitPrice(0)
    if (fabricId) {
      fabricRollsApi.nextRollNumber(fabricId).then(setStartRollNo).catch(() => setStartRollNo(1))
    } else {
      setStartRollNo(1)
    }
  }

  const openCreate = () => {
    setEditingId(null)
    setForm({
      itemType, referenceId: '', quantity: 0, unitPrice: 0,
      unitOfMeasure: isFabric ? 'METER' : 'PCS', stockDate: today(), notes: '',
    })
    setRolls([])
    setFabricUnitPrice(0)
    setStartRollNo(1)
    setError('')
    setShowForm(true)
  }

  const openAdjust = () => {
    setAdjustFabricId(selectedItemId || '')
    setAdjustDate(today())
    setAdjustReason('')
    setAdjustRolls([])
    setAdjustError('')
    setShowAdjust(true)
    if (selectedItemId) loadAdjustRolls(selectedItemId)
  }

  const openAccAdjust = () => {
    setAccAdjId(selectedItemId || ''); setAccAdjQty(''); setAccAdjDate(today()); setAccAdjReason(''); setAccAdjError('')
    setShowAccAdjust(true)
  }
  const accAdjSystem = balances.find(b => b.referenceId === accAdjId)?.balance ?? 0
  const accAdjDelta = accAdjQty === '' ? 0 : Number(accAdjQty) - accAdjSystem
  const saveAccAdjust = async () => {
    if (!accAdjId) { setAccAdjError('Select an accessory'); return }
    if (accAdjQty === '' || Number.isNaN(Number(accAdjQty)) || Number(accAdjQty) < 0) { setAccAdjError('Enter the counted quantity (0 or more)'); return }
    if (!accAdjReason.trim()) { setAccAdjError('Reason is required (e.g. godown recount)'); return }
    if (Math.abs(accAdjDelta) < 0.0005) { setAccAdjError('Counted quantity equals the system stock - nothing to adjust'); return }
    setAccAdjSaving(true); setAccAdjError('')
    try {
      await stockApi.createAccessoryAdjustment({ accessoryId: accAdjId, countedQuantity: Number(accAdjQty), adjustmentDate: accAdjDate, reason: accAdjReason.trim() })
      setShowAccAdjust(false)
      loadBalances()
    } catch (e: any) {
      if (isForbiddenError(e)) setAccAdjError(PERMISSION_DENIED_MSG)
      else setAccAdjError(e?.response?.data?.message ?? e.message ?? 'Adjustment failed')
    } finally { setAccAdjSaving(false) }
  }

  const closeAdjust = () => {
    setShowAdjust(false)
    setAdjustFabricId('')
    setAdjustRolls([])
    setAdjustError('')
  }

  const loadAdjustRolls = (fabricId: string) => {
    if (!fabricId) { setAdjustRolls([]); return }
    setAdjustLoading(true)
    setAdjustError('')
    fabricRollsApi.available(fabricId)
      .then(rolls => setAdjustRolls(rolls.map(r => ({ ...r, newMeters: r.quantityMeters }))))
      .catch((e: any) => {
        setAdjustRolls([])
        setAdjustError(isForbiddenError(e) ? PERMISSION_DENIED_MSG : (e.message ?? 'Failed to load rolls'))
      })
      .finally(() => setAdjustLoading(false))
  }

  const onAdjustFabricChange = (fabricId: string) => {
    setAdjustFabricId(fabricId)
    loadAdjustRolls(fabricId)
  }

  const saveAdjust = async () => {
    if (!adjustFabricId) { setAdjustError('Select a fabric'); return }
    if (!adjustReason.trim()) { setAdjustError('Reason is required (e.g. godown count correction)'); return }
    const changed = adjustRolls.filter(r => Math.abs(r.newMeters - r.quantityMeters) > 0.001)
    if (changed.length === 0) {
      setAdjustError('Change at least one roll to the godown meters before saving')
      return
    }
    if (changed.some(r => r.newMeters < 0 || Number.isNaN(r.newMeters))) {
      setAdjustError('New meters must be 0 or greater')
      return
    }
    setAdjustSaving(true)
    setAdjustError('')
    try {
      await stockApi.createAdjustment({
        fabricId: adjustFabricId,
        adjustmentDate: adjustDate,
        reason: adjustReason.trim(),
        lines: changed.map(r => ({ rollId: r.id, newMeters: r.newMeters })),
      })
      closeAdjust()
      loadBalances()
      if (view === 'entries') loadEntries()
    } catch (e: any) {
      if (isForbiddenError(e)) setAdjustError(PERMISSION_DENIED_MSG)
      else setAdjustError(e.message ?? 'Adjustment failed')
    } finally {
      setAdjustSaving(false)
    }
  }

  const openEdit = (e: StockEntry) => {
    setEditingId(e.id)
    setForm({
      itemType, referenceId: e.referenceId, quantity: e.quantity, unitPrice: e.unitPrice,
      unitOfMeasure: e.unitOfMeasure?.trim() || unitOf(e.referenceId),
      stockDate: e.stockDate, notes: e.notes ?? '',
    })
    if (isFabric) {
      const existing = (e.rolls ?? []).map(r => ({
        id: r.id, rollNumber: r.rollNumber, quantityMeters: Number(r.quantityMeters), unitPrice: Number(r.unitPrice),
      }))
      setRolls(existing)
      setFabricUnitPrice(existing[0]?.unitPrice ?? 0)
      setStartRollNo(existing[0]?.rollNumber ?? 1)
    } else {
      setRolls([])
      setFabricUnitPrice(0)
      setStartRollNo(1)
    }
    setError('')
    setShowForm(true)
  }

  const closeForm = () => { setShowForm(false); setEditingId(null) }

  const doSave = async () => {
    setSaving(true); setError('')
    try {
      const payload: CreateStockEntryRequest = isFabric
        ? {
            ...form, itemType, quantity: 0, unitPrice: 0, unitOfMeasure: formUnit,
            rolls: rolls.map(r => ({ id: r.id, quantityMeters: r.quantityMeters, unitPrice: fabricUnitPrice })),
          }
        : { ...form, itemType, unitOfMeasure: form.unitOfMeasure?.trim() || 'PCS' }
      if (editingId) await stockApi.update(editingId, payload)
      else await stockApi.create(payload)
      closeForm()
      loadBalances()
      if (view === 'entries') loadEntries()
    } catch (e: any) {
      if (isForbiddenError(e)) showError('Access Denied', PERMISSION_DENIED_MSG)
      else setError(e.message)
    } finally { setSaving(false) }
  }

  const save = () => {
    if (!form.referenceId) { setError('Please select an item'); return }
    if (isFabric) {
      if (rolls.length === 0) { setError('Add at least one roll'); return }
      if (rolls.some(r => r.quantityMeters <= 0)) { setError('Every roll must have a quantity greater than 0'); return }
      if (!fabricUnitPrice || fabricUnitPrice <= 0) {
        showWarning('Zero Unit Price', 'Unit price is ₹0. Stock value will not be recorded correctly. Proceed?', doSave)
        return
      }
    } else {
      if (!form.quantity || form.quantity <= 0) { setError('Quantity is required'); return }
      const LARGE_QTY_THRESHOLD = 50000
      if (form.quantity > LARGE_QTY_THRESHOLD) {
        showWarning('Large Quantity Entered',
          `You entered ${form.quantity.toLocaleString()} ${shortUnit(formUnit)}. This seems unusually large.`, doSave)
        return
      }
    }
    doSave()
  }

  // ── Filter state ──────────────────────────────────────────────────────────
  const [selectedItemId, setSelectedItemId] = useState('')   // referenceId for stats cards
  const [search, setSearch]                 = useState('')   // text search for balance table
  const [entriesSearch, setEntriesSearch]   = useState('')   // text search for entries table
  const [selectedEntryItemId, setSelectedEntryItemId] = useState('') // referenceId filter for entries view
  const [fabricTypeFilter, setFabricTypeFilter] = useState('') // fabric type filter for entries view
  const [balanceFabricTypeFilter, setBalanceFabricTypeFilter] = useState('') // fabric type filter for balance view

  // Reset filters whenever item type changes
  useEffect(() => {
    setSelectedItemId(''); setSearch(''); setEntriesSearch(''); setSelectedEntryItemId(''); setFabricTypeFilter(''); setBalanceFabricTypeFilter('')
    setShowForm(false); setEditingId(null)
    setShowAdjust(false); setAdjustFabricId(''); setAdjustRolls([]); setAdjustError('')
  }, [itemType])

  // ── Filtered data ──────────────────────────────────────────────────────────
  const belowMin = balances.filter(
    b => b.minStockMeters != null && b.balance < b.minStockMeters!
  ).map(b => ({ name: b.referenceName, balance: b.balance, minStockMeters: b.minStockMeters!, unit: shortUnit(unitOf(b.referenceId)) }))

  const filteredBalances = balances.filter(b => {
    if (selectedItemId && b.referenceId !== selectedItemId) return false
    if (balanceFabricTypeFilter) {
      const fab = fabrics.find(f => f.id === b.referenceId)
      if (!fab || fab.fabricType !== balanceFabricTypeFilter) return false
    }
    if (search && !b.referenceName.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const fabricTypes = [...new Set(fabrics.map(f => f.fabricType).filter(Boolean))].sort()

  const [sortEntriesDesc, setSortEntriesDesc] = useState(true)
  const [sortByQtyDesc, setSortByQtyDesc]     = useState<boolean | null>(null) // null = not active

  const filteredEntries = entries.filter(e => {
    if (selectedEntryItemId && e.referenceId !== selectedEntryItemId) return false
    if (fabricTypeFilter) {
      const fab = fabrics.find(f => f.id === e.referenceId)
      if (!fab || fab.fabricType !== fabricTypeFilter) return false
    }
    if (entriesSearch && !e.referenceName.toLowerCase().includes(entriesSearch.toLowerCase())) return false
    return true
  })
  const sortedEntries = [...filteredEntries].sort((a, b) => {
    // Qty sort takes priority when active
    if (sortByQtyDesc !== null) return sortByQtyDesc ? b.quantity - a.quantity : a.quantity - b.quantity
    return sortEntriesDesc ? b.stockDate.localeCompare(a.stockDate) : a.stockDate.localeCompare(b.stockDate)
  })

  // Stats for the selected item (shown in summary cards only when one item is picked)
  const selectedItem = selectedItemId ? balances.find(b => b.referenceId === selectedItemId) : null

  return (
    <div className="page stk">
      {dialog}
      <div className="page-header">
        <div>
          <div className="page-title">Stock Inventory</div>
          <div className="page-subtitle">Live balance across all movements. Click any item to see exactly which DC, GRN or order took or added stock.</div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button className="btn btn-secondary" onClick={exportExcel} disabled={exporting}>
            <Download size={16} />{exporting ? 'Exporting…' : 'Export Excel'}
          </button>
          <button className="btn btn-secondary" onClick={isFabric ? openAdjust : openAccAdjust}>
            <Scale size={16} />Adjust Stock
          </button>
          <button className="btn btn-primary" onClick={openCreate}><Plus size={16} />Add Opening Stock</button>
        </div>
      </div>

      <StockAlertBanner items={belowMin} itemLabel={isFabric ? 'fabric' : 'accessory'} />

      {/* Item type + view tabs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6 }}>
          {ITEM_TYPES.map(t => <Pill key={t} active={itemType === t} onClick={() => setItemType(t)}>{t}</Pill>)}
        </div>
        <div style={{ width: 1, height: 20, background: 'var(--border)' }} />
        <div style={{ display: 'flex', gap: 6 }}>
          <Pill active={view === 'balance'} onClick={() => setView('balance')}>Live Balance</Pill>
          <Pill active={view === 'entries'} onClick={() => setView('entries')}>Stock Entries</Pill>
        </div>
      </div>

      {/* ── Filter bar ── */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        {view === 'balance' && (
          <SearchableSelect
            value={selectedItemId}
            onChange={v => { setSelectedItemId(v); setSearch('') }}
            placeholder={`Select ${isFabric ? 'fabric' : 'accessory'} to view stats…`}
            options={balances.map(b => ({ value: b.referenceId, label: b.referenceName }))}
            style={{ minWidth: 280 }}
          />
        )}
        {view === 'balance' && isFabric && (
          <select
            value={balanceFabricTypeFilter}
            onChange={e => setBalanceFabricTypeFilter(e.target.value)}
            style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13 }}
          >
            <option value="">All types</option>
            {fabricTypes.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        {view === 'entries' && (
          <SearchableSelect
            value={selectedEntryItemId}
            onChange={v => { setSelectedEntryItemId(v); setEntriesSearch('') }}
            placeholder={`Filter by ${isFabric ? 'fabric' : 'accessory'}…`}
            options={balances.map(b => ({ value: b.referenceId, label: b.referenceName }))}
            style={{ minWidth: 280 }}
          />
        )}
        {view === 'entries' && isFabric && (
          <select
            value={fabricTypeFilter}
            onChange={e => setFabricTypeFilter(e.target.value)}
            style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13 }}
          >
            <option value="">All types</option>
            {fabricTypes.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <input
          placeholder={`Search ${isFabric ? 'fabric' : 'accessory'} name…`}
          value={view === 'balance' ? search : entriesSearch}
          onChange={e => view === 'balance' ? setSearch(e.target.value) : setEntriesSearch(e.target.value)}
          style={{ flex: 1, minWidth: 180, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13 }}
        />
        <span style={{ fontSize: 13, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {view === 'balance'
            ? `${filteredBalances.length} item${filteredBalances.length !== 1 ? 's' : ''}`
            : `${filteredEntries.length} entr${filteredEntries.length !== 1 ? 'ies' : 'y'}`
          }
        </span>
      </div>

      {/* ── Summary cards ── */}
      {view === 'balance' && !balLoading && (() => {
        const mismatch = isFabric ? balances.filter(b => Math.abs(b.drift ?? 0) > 0.005).length : 0
        const reservedItems = balances.filter(b => (b.reserved ?? 0) > 0.0005).length
        const unitTxt = selectedItem ? shortUnit(unitOf(selectedItem.referenceId)) : ''
        return (
          <div className="stk-cards">
            {selectedItem ? (
              <>
                <div className="stk-card navy"><div className="k">Total received IN</div><div className="v">{selectedItem.totalIn.toLocaleString()}</div><div className="s">{unitTxt}</div></div>
                <div className="stk-card red"><div className="k">Total issued OUT</div><div className="v">{selectedItem.totalOut.toLocaleString()}</div><div className="s">{unitTxt}</div></div>
                <div className="stk-card green"><div className="k">Current balance</div><div className="v">{selectedItem.balance.toLocaleString()}</div><div className="s">{unitTxt}</div></div>
                <div className="stk-card amber"><div className="k">Available for new DCs</div><div className="v">{(selectedItem.available ?? selectedItem.balance).toLocaleString()}</div><div className="s">{(selectedItem.reserved ?? 0) > 0 ? `${selectedItem.reserved!.toLocaleString()} ${unitTxt} reserved by drafts` : 'nothing reserved'}</div></div>
              </>
            ) : (
              <>
                <div className="stk-card navy"><div className="k">Items in stock</div><div className="v">{balances.filter(b => b.balance > 0).length}</div><div className="s">of {balances.length} tracked</div></div>
                <div className="stk-card red"><div className="k">Below minimum</div><div className="v">{belowMin.length}</div><div className="s">need reorder</div></div>
                <div className="stk-card amber"><div className="k">With draft reservations</div><div className="v">{reservedItems}</div><div className="s">stock promised to draft DCs</div></div>
                {isFabric && <div className={`stk-card ${mismatch ? 'red' : 'green'}`}><div className="k">Ledger vs rolls</div><div className="v">{mismatch ? `${mismatch} mismatch` : 'All match'}</div><div className="s">{mismatch ? 'adjust to godown count' : 'rolls agree with ledger'}</div></div>}
              </>
            )}
          </div>
        )
      })()}

      {/* ── CREATE FORM MODAL ── */}
      {showForm && (
        <Modal title={`${editingId ? 'Edit' : 'Add'} Opening ${isFabric ? 'Fabric' : 'Accessory'} Stock`} onClose={closeForm}>
          <FormError message={error} />
          <div className="form-group">
            <label>{isFabric ? 'Fabric' : 'Accessory'} *</label>
            {isFabric
              ? (
                <SearchableSelect
                  value={form.referenceId}
                  onChange={onFabricChange}
                  placeholder="Select fabric…"
                  options={fabrics.map(f => ({ value: f.id, label: `${f.fabricCode} — ${f.fabricName}` }))}
                />
              ) : (
                <SearchableSelect
                  value={form.referenceId}
                  onChange={v => {
                    const acc = accessories.find(a => a.id === v)
                    setForm(p => ({
                      ...p,
                      referenceId: v,
                      unitOfMeasure: acc?.unitOfMeasure ?? 'PCS',
                    }))
                  }}
                  placeholder="Select accessory…"
                  options={accessories.map(a => ({ value: a.id, label: `${a.accessoryCode} — ${a.accessoryName}` }))}
                />
              )}
          </div>

          {/* FABRIC: single price + roll sub-table */}
          {isFabric && form.referenceId && (
            <>
              <div className="form-group">
                <label>Unit Price ₹ / {shortUnit(formUnit)} *
                  <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: 6, fontSize: 12 }}>
                    (same for all rolls of this fabric)
                  </span>
                </label>
                <input
                  type="number" step="0.01" min="0" placeholder="e.g. 75"
                  value={fabricUnitPrice || ''}
                  onChange={e => setFabricUnitPrice(Number(e.target.value))}
                />
              </div>
              <div style={{ margin: '12px 0' }}>
                <RollSubTable rolls={rolls} onChange={setRolls} startRollNumber={startRollNo} unitOfMeasure={formUnit} />
              </div>
            </>
          )}

          {/* ACCESSORY: qty + unit + price */}
          {!isFabric && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, alignItems: 'start' }}>
              <div className="form-group">
                <label>Quantity ({shortUnit(formUnit)}) *</label>
                <input type="number" step="1" value={form.quantity || ''}
                  onChange={e => setForm(p => ({ ...p, quantity: Number(e.target.value) }))} />
              </div>
              <div className="form-group">
                <label>Unit</label>
                <PresetOrCustomSelect
                  value={form.unitOfMeasure ?? ''}
                  onChange={v => setForm(p => ({ ...p, unitOfMeasure: v }))}
                  presets={[...UOM_PRESETS]}
                  placeholder="Unit"
                  customLabel="Enter custom unit…"
                  customPlaceholder="e.g. MTR, DOZEN"
                  maxLength={20}
                  transform={v => v.toUpperCase()}
                />
              </div>
              <div className="form-group">
                <label>Unit Price ₹ <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
                <input type="number" step="0.01" min="0" placeholder="Optional" value={form.unitPrice || ''}
                  onChange={e => setForm(p => ({ ...p, unitPrice: Number(e.target.value) }))} />
              </div>
            </div>
          )}

          <div className="form-group">
            <label>Stock Date *</label>
            <input type="date" value={form.stockDate} onChange={e => setForm(p => ({ ...p, stockDate: e.target.value }))} />
          </div>
          <div className="form-group">
            <label>Notes</label>
            <textarea rows={2} value={form.notes ?? ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
          </div>
          <FormActions onCancel={closeForm} onSave={save} saving={saving} />
        </Modal>
      )}

      {/* ── ADJUST STOCK (godown match) MODAL ── */}
      {showAdjust && (
        <Modal title="Adjust Stock — Match Godown" onClose={closeAdjust}>
          <FormError message={adjustError} />
          <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
            Correct AVAILABLE roll meters to match the physical godown count. Ledger balance updates automatically.
            Rolls already used in a draft cutting DC (IN_USE) or fully consumed cannot be changed here.
          </p>
          <div className="form-group">
            <label>Fabric *</label>
            <SearchableSelect
              value={adjustFabricId}
              onChange={onAdjustFabricChange}
              placeholder="Select fabric…"
              options={fabrics.map(f => ({ value: f.id, label: `${f.fabricCode} — ${f.fabricName}` }))}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-group">
              <label>Adjustment Date *</label>
              <input type="date" value={adjustDate} onChange={e => setAdjustDate(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Reason *</label>
              <input
                type="text"
                placeholder="e.g. Godown recount after cutting"
                value={adjustReason}
                onChange={e => setAdjustReason(e.target.value)}
              />
            </div>
          </div>

          {adjustFabricId && (
            <div style={{ marginTop: 8 }}>
              <label style={{ fontWeight: 600, fontSize: 13, display: 'block', marginBottom: 8 }}>
                AVAILABLE rolls — enter godown meters
              </label>
              {adjustLoading ? (
                <div className="loading">Loading rolls…</div>
              ) : adjustRolls.length === 0 ? (
                <div style={{ padding: '12px 0', color: 'var(--text-muted)', fontSize: 13 }}>
                  No AVAILABLE rolls for this fabric. Add opening stock / GRN, or wait until draft cutting releases rolls.
                </div>
              ) : (
                (() => {
                  const unit = shortUnit(unitOf(adjustFabricId))
                  const netDelta = adjustRolls.reduce((s, r) => s + (r.newMeters - r.quantityMeters), 0)
                  return (
                    <>
                      <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
                            <th style={{ padding: '6px 8px', textAlign: 'left', width: 70 }}>Roll #</th>
                            <th style={{ padding: '6px 8px', textAlign: 'right' }}>System ({unit})</th>
                            <th style={{ padding: '6px 8px', textAlign: 'right' }}>Godown ({unit})</th>
                            <th style={{ padding: '6px 8px', textAlign: 'right', width: 90 }}>Delta</th>
                          </tr>
                        </thead>
                        <tbody>
                          {adjustRolls.map(r => {
                            const delta = r.newMeters - r.quantityMeters
                            const changed = Math.abs(delta) > 0.001
                            return (
                              <tr key={r.id} style={{ borderBottom: '1px solid var(--border)', background: changed ? '#fffbeb' : undefined }}>
                                <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontWeight: 700, color: 'var(--navy)' }}>
                                  R{r.rollNumber}
                                </td>
                                <td style={{ padding: '6px 8px', textAlign: 'right', fontFamily: 'monospace' }}>
                                  {r.quantityMeters.toFixed(2)}
                                </td>
                                <td style={{ padding: '4px 6px', textAlign: 'right' }}>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={Number.isFinite(r.newMeters) ? r.newMeters : ''}
                                    onChange={e => {
                                      const val = e.target.value === '' ? 0 : Number(e.target.value)
                                      setAdjustRolls(prev => prev.map(x => x.id === r.id ? { ...x, newMeters: val } : x))
                                    }}
                                    style={{
                                      width: 100, padding: '4px 6px', textAlign: 'right',
                                      border: '1px solid var(--border)', borderRadius: 4,
                                    }}
                                  />
                                </td>
                                <td style={{
                                  padding: '6px 8px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600,
                                  color: !changed ? 'var(--text-muted)' : delta > 0 ? '#15803d' : '#b91c1c',
                                }}>
                                  {changed ? `${delta > 0 ? '+' : ''}${delta.toFixed(2)}` : '—'}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                        <tfoot>
                          <tr style={{ background: 'var(--bg)', fontWeight: 600 }}>
                            <td colSpan={3} style={{ padding: '6px 8px', textAlign: 'right' }}>Net ledger impact</td>
                            <td style={{
                              padding: '6px 8px', textAlign: 'right', fontFamily: 'monospace',
                              color: Math.abs(netDelta) <= 0.001 ? 'var(--text-muted)' : netDelta > 0 ? '#15803d' : '#b91c1c',
                            }}>
                              {Math.abs(netDelta) <= 0.001 ? '—' : `${netDelta > 0 ? '+' : ''}${netDelta.toFixed(2)} ${unit}`}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                      <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                        Set godown meters to 0 to mark a roll fully consumed (removed from the picker).
                      </p>
                    </>
                  )
                })()
              )}
            </div>
          )}

          <FormActions onCancel={closeAdjust} onSave={saveAdjust} saving={adjustSaving} saveLabel="Save Adjustment" />
        </Modal>
      )}

      {/* ── LIVE BALANCE VIEW ── */}
      {view === 'balance' && (
        <div className="card">
          <div className="card-header">
            <h2>Current {isFabric ? 'Fabric' : 'Accessory'} Stock Levels</h2>
            <span style={{ fontSize: 15, color: 'var(--text-muted)' }}>{filteredBalances.length} item{filteredBalances.length !== 1 ? 's' : ''}</span>
          </div>
          {balLoading ? <div className="loading">Loading…</div> : (
            <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  {isFabric && <th className="stk-num">Rolls</th>}
                  <th className="stk-num">Total IN</th>
                  <th className="stk-num">Total OUT</th>
                  <th className="stk-num">Balance</th>
                  <th className="stk-num" title="Promised to draft DCs, not yet taken out of stock">Reserved</th>
                  <th className="stk-num" title="Balance minus reserved: what a new DC can still take">Available</th>
                  <th style={{ textAlign: 'center' }}>Level</th>
                </tr>
              </thead>
              <tbody>
                {filteredBalances.length === 0 ? (
                  <tr><td colSpan={isFabric ? 8 : 7}><div className="empty-state">{balances.length === 0 ? 'No stock movements recorded yet.' : 'No items match the current filter.'}</div></td></tr>
                ) : filteredBalances.map(b => {
                  const pct = b.totalIn > 0 ? Math.round((b.balance / b.totalIn) * 100) : 0
                  const barColor = pct > 50 ? '#16a34a' : pct > 20 ? '#d97706' : '#dc2626'
                  const isBelowMin = b.minStockMeters != null && b.balance < b.minStockMeters!
                  const rowBorderColor = b.balance < 0 ? '#dc2626' : isBelowMin ? '#dc2626' : '#16a34a'
                  const rowUnit = shortUnit(unitOf(b.referenceId))
                  const reserved = b.reserved ?? 0
                  const available = b.available ?? b.balance
                  const drift = b.drift ?? 0
                  const hasDrift = isFabric && Math.abs(drift) > 0.005
                  return (
                    <tr key={b.referenceId} className="stk-row" style={{ borderLeft: `4px solid ${rowBorderColor}` }}
                      onClick={() => setStatementItem(b)} title="Click to see every movement for this item">
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{
                            width: 36, height: 36, borderRadius: 8, flexShrink: 0,
                            background: isFabric ? '#eff6ff' : '#f0fdf4',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                          }}>
                            <Package size={18} color={isFabric ? '#3b82f6' : '#16a34a'} />
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span className="stk-item-name">{b.referenceName}</span>
                              {isBelowMin && <span className="stk-chip red">● Below minimum</span>}
                              {b.balance < 0 && <span className="stk-chip red">Negative stock</span>}
                              {hasDrift && <span className="stk-chip amber" title={`Ledger ${b.balance.toFixed(2)} vs rolls ${(b.rollTotal ?? 0).toFixed(2)}`}>Rolls differ {drift > 0 ? '+' : ''}{drift.toFixed(2)}</span>}
                            </div>
                            <div className="stk-item-sub">{isFabric ? 'Fabric' : 'Accessory'} · unit {rowUnit}</div>
                          </div>
                        </div>
                      </td>
                      {isFabric && (
                        <td className="stk-num" style={{ color: 'var(--text-muted)' }}>
                          {b.rollCount > 0 ? `${b.rollCount} roll${b.rollCount !== 1 ? 's' : ''}` : '—'}
                        </td>
                      )}
                      <td className="stk-num" style={{ color: 'var(--navy)' }}>+{b.totalIn.toLocaleString()} {rowUnit}</td>
                      <td className="stk-num" style={{ color: '#b91c1c' }}>-{b.totalOut.toLocaleString()} {rowUnit}</td>
                      <td className="stk-num" style={{ fontWeight: 700, fontSize: 18, color: isBelowMin || b.balance < 0 ? '#dc2626' : '#16a34a' }}>
                        {b.balance.toLocaleString()} {rowUnit}
                      </td>
                      <td className="stk-num" style={{ color: reserved > 0 ? '#b45309' : 'var(--text-light)' }}>
                        {reserved > 0 ? `${reserved.toLocaleString()} ${rowUnit}` : '—'}
                      </td>
                      <td className="stk-num" style={{ fontWeight: 700, color: available < 0 ? '#dc2626' : 'var(--text-main)' }}>
                        {available.toLocaleString()} {rowUnit}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
                          <div style={{ width: 80, height: 8, background: 'var(--border)', borderRadius: 4, overflow: 'hidden' }}>
                            <div style={{ width: `${Math.max(0, Math.min(pct, 100))}%`, height: '100%', background: barColor, borderRadius: 4 }} />
                          </div>
                          <span style={{ fontSize: 14, color: 'var(--text-muted)', minWidth: 36 }}>{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </div>
          )}
          <div className="stk-hint">
            <b>Reserved</b> = quantity already promised to draft DCs (not yet confirmed). <b>Available</b> = Balance − Reserved, the quantity a new DC can still take.
            {isFabric && <> A yellow <b>Rolls differ</b> tag means the ledger (passbook) and the rolls disagree. Open the item statement and use <b>Match ledger to rolls</b> when the godown matches the roll total.</>}
          </div>
        </div>
      )}

      {statementItem && (
        <StockStatementDrawer
          itemType={itemType}
          summary={statementItem}
          onClose={() => setStatementItem(null)}
          onReconciled={() => { loadBalances(); setStatementItem(null) }}
        />
      )}

      {/* ── ACCESSORY GODOWN COUNT MODAL ── */}
      {showAccAdjust && (
        <Modal title="Adjust Stock — Match Godown Count" onClose={() => setShowAccAdjust(false)}>
          <FormError message={accAdjError} />
          <p style={{ margin: '0 0 14px', fontSize: 15, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Enter what you actually counted in the godown. The system stock is set to that number and the difference is recorded in the item statement as an adjustment.
          </p>
          <div className="form-group">
            <label>Accessory *</label>
            <SearchableSelect
              value={accAdjId}
              onChange={setAccAdjId}
              placeholder="Select accessory…"
              options={accessories.map(a => ({ value: a.id, label: `${a.accessoryCode} — ${a.accessoryName}` }))}
            />
          </div>
          {accAdjId && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
              <div className="stk-card navy"><div className="k">System stock</div><div className="v">{accAdjSystem.toLocaleString()}</div></div>
              <div className="stk-card amber"><div className="k">Godown count</div><div className="v">{accAdjQty === '' ? '—' : Number(accAdjQty).toLocaleString()}</div></div>
              <div className={`stk-card ${accAdjQty === '' || Math.abs(accAdjDelta) < 0.0005 ? 'navy' : accAdjDelta > 0 ? 'green' : 'red'}`}>
                <div className="k">Difference</div>
                <div className="v">{accAdjQty === '' ? '—' : `${accAdjDelta > 0 ? '+' : ''}${accAdjDelta.toLocaleString()}`}</div>
              </div>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-group">
              <label>Counted quantity *</label>
              <input type="number" min="0" step="1" placeholder="Quantity in godown" value={accAdjQty} onChange={e => setAccAdjQty(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Date *</label>
              <input type="date" value={accAdjDate} onChange={e => setAccAdjDate(e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label>Reason *</label>
            <input type="text" placeholder="e.g. Godown recount after Kaja consumption" value={accAdjReason} onChange={e => setAccAdjReason(e.target.value)} />
          </div>
          <FormActions onCancel={() => setShowAccAdjust(false)} onSave={saveAccAdjust} saving={accAdjSaving} saveLabel="Save Adjustment" />
        </Modal>
      )}

      {/* ── STOCK ENTRIES VIEW ── */}
      {view === 'entries' && (
        <div className="card">
          <div className="card-header">
            <h2>Opening Stock Entries</h2>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{filteredEntries.length} entr{filteredEntries.length !== 1 ? 'ies' : 'y'}</span>
          </div>
          {entriesLoading ? <div className="loading">Loading…</div> : (
            <table style={{ tableLayout: 'fixed', width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ width: '22%' }}>Item</th>
                  {isFabric
                    ? <SortableTh
                        label="Rolls"
                        desc={sortByQtyDesc ?? true}
                        onToggle={() => {
                          setSortByQtyDesc(p => p === null ? true : p === true ? false : null)
                          setSortEntriesDesc(true) // reset date sort
                        }}
                        style={{ width: '42%' }}
                        title={sortByQtyDesc === null ? 'Click to sort by total quantity' : sortByQtyDesc ? 'Largest first — click for smallest first' : 'Smallest first — click to clear'}
                      />
                    : <>
                        <th style={{ width: '12%', textAlign: 'right' }}>Quantity</th>
                        <th style={{ width: '12%', textAlign: 'right' }}>Unit Price</th>
                        <th style={{ width: '14%', textAlign: 'right' }}>Total Value</th>
                      </>
                  }
                  {isFabric && <th style={{ width: '12%', textAlign: 'right' }}>Total Qty</th>}
                  <SortableTh label="Date" desc={sortEntriesDesc} onToggle={() => { setSortEntriesDesc(p => !p); setSortByQtyDesc(null) }} style={{ width: '10%' }} />
                  <th style={{ width: '12%' }}>Notes</th>
                  <th style={{ width: '8%' }}>Status</th>
                  <th style={{ width: 72 }}></th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.length === 0 ? (
                  <tr><td colSpan={isFabric ? 6 : 8}><div className="empty-state">{entries.length === 0 ? `No opening stock entries for ${itemType.toLowerCase()}` : 'No items match the search.'}</div></td></tr>
                ) : sortedEntries.map(e => {
                  const unit = shortUnit(e.unitOfMeasure?.trim() || unitOf(e.referenceId))
                  return (
                    <tr key={e.id} style={{ verticalAlign: 'top' }}>
                      <td style={{ fontWeight: 500, paddingTop: 10 }}>{e.referenceName}</td>
                      {isFabric
                        ? <td style={{ paddingTop: 8, paddingBottom: 8 }}><RollBadgeList rolls={e.rolls ?? []} unitOfMeasure={unitOf(e.referenceId)} /></td>
                        : <>
                            <td style={{ textAlign: 'right', paddingTop: 10 }}>{e.quantity.toLocaleString()} {unit}</td>
                            <td style={{ textAlign: 'right', paddingTop: 10 }}>₹{e.unitPrice.toFixed(2)}</td>
                            <td style={{ textAlign: 'right', fontWeight: 600, paddingTop: 10 }}>₹{e.totalValue.toFixed(2)}</td>
                          </>
                      }
                      {isFabric && (
                        <td style={{ textAlign: 'right', fontWeight: 700, paddingTop: 10, color: 'var(--navy)', fontFamily: 'monospace', fontSize: 13 }}>
                          {e.quantity.toFixed(2)}&thinsp;{unit}
                        </td>
                      )}
                      <td style={{ paddingTop: 10, fontSize: 13, color: 'var(--text-muted)' }}>{e.stockDate}</td>
                      <td style={{ paddingTop: 10, color: 'var(--text-muted)', fontSize: 13 }}>{e.notes ?? '—'}</td>
                      <td style={{ paddingTop: 8 }}><span className={`badge ${statusBadge(e.status)}`}>{e.status}</span></td>
                      <td style={{ textAlign: 'center', paddingTop: 8 }}>
                        <div className="flex gap-2" style={{ justifyContent: 'center' }}>
                          <button className="btn-icon" title="Edit" onClick={() => openEdit(e)}><Pencil size={14} /></button>
                          {role !== 'PURCHASER' && (
                            <button className="btn-icon" title="Delete entry" style={{ color: '#dc2626' }} onClick={evt => deleteStockEntry(e, evt)}>
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}
