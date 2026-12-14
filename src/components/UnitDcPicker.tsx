import { useMemo } from 'react'
import { SearchableSelect } from './ui/SearchableSelect'
import { unitDcApi, type UnitDc } from '../api/unitDc'
import { useApiList } from '../hooks/useApiData'

export type UnitDcLine = UnitDc['items'][number]

/** Lines of a Unit DC grouped per style / gender / standard (sizes merged), ready to prefill a downstream DC. */
export function linesFromUnitDc(dc: UnitDc) {
  const grouped = new Map<string, { styleId: string; gender: string; standard: string; quantity: number }>()
  dc.items.forEach(it => {
    const key = `${it.styleId}|${it.gender}|${it.standard}`
    const g = grouped.get(key)
    if (g) g.quantity += it.quantity
    else grouped.set(key, { styleId: it.styleId, gender: it.gender, standard: it.standard, quantity: it.quantity })
  })
  return Array.from(grouped.values())
}

export function styleNameIn(dc: UnitDc | null, styleId: string): string {
  return dc?.items.find(i => i.styleId === styleId)?.styleName ?? styleId
}

interface Props {
  value: string
  onChange: (dc: UnitDc | null) => void
  disabled?: boolean
}

/** Dropdown of every Unit (stitching) DC, DRAFT and CONFIRMED, newest first. */
export function UnitDcPicker({ value, onChange, disabled }: Props) {
  const { data: dcs } = useApiList<UnitDc>(() => unitDcApi.list())
  const sorted = useMemo(
    () => [...dcs].sort((a, b) => b.deliveryDate.localeCompare(a.deliveryDate) || b.dcNumber.localeCompare(a.dcNumber)),
    [dcs])
  return (
    <SearchableSelect
      value={value}
      disabled={disabled}
      placeholder="Select unit DC…"
      onChange={id => onChange(sorted.find(d => d.id === id) ?? null)}
      options={sorted.map(d => {
        const qty = d.items.reduce((s, i) => s + i.quantity, 0)
        return {
          value: d.id,
          label: `${d.dcNumber} — ${d.schoolName ?? d.stitchingUnitName}`,
          sublabel: [d.stitchingUnitName, d.status === 'CONFIRMED' ? 'Confirmed' : 'Draft', `${qty} pcs`, d.deliveryDate].join(' · '),
        }
      })}
    />
  )
}
