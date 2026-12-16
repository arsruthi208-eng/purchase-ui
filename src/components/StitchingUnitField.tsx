import { InfoRow } from './ui/DocumentSummary'
import { SearchableSelect } from './ui/SearchableSelect'
import { stitchingUnitsApi, type StitchingUnit } from '../api/stitchingUnits'
import { useApiList } from '../hooks/useApiData'

interface Props {
  editing: boolean
  /** Current unit name, shown when not editing */
  name: string
  /** Selected stitching unit id while editing */
  value: string
  onChange: (unitId: string) => void
}

/** "Stitching Unit" row of a DC detail page: read-only text, or a unit picker while the draft is being edited. */
export function StitchingUnitField({ editing, name, value, onChange }: Props) {
  const { data: units } = useApiList<StitchingUnit>(() => stitchingUnitsApi.list())
  if (!editing) return <InfoRow label="Stitching Unit" value={name} />
  return (
    <div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>
        Stitching Unit
      </div>
      <SearchableSelect
        value={value}
        onChange={onChange}
        placeholder="Select stitching unit"
        options={units.map(u => ({ value: u.id, label: u.unitName }))}
      />
    </div>
  )
}
