import { useState } from 'react'
import { measurementsApi, type GarmentRow, type GarmentType } from '../api/measurements'
import MeasureFilters from '../components/measure/MeasureFilters'
import { ErrorBanner, InfoBanner } from '../components/measure/ErrorBanner'
import { useMeasureFilters } from '../context/MeasureFilterContext'
import { describeError } from '../utils/measurementErrors'
import { exportGarmentWorkbook, summaryNote } from '../utils/measurementExcel'

type Described = ReturnType<typeof describeError>

const GARMENT_TYPES: GarmentType[] = ['SHIRT', 'PANT', 'COAT', 'PINAFORE_SKIRT']

function ExportSection() {
  const { filters } = useMeasureFilters()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null)
  const [error, setError] = useState<Described | null>(null)

  const run = async () => {
    setBusy(true); setError(null); setMessage(null)
    try {
      const [students, ...garments] = await Promise.all([measurementsApi.students(filters), ...GARMENT_TYPES.map(t => measurementsApi.garment(t, filters))])
      const byGarment: Partial<Record<GarmentType, GarmentRow[]>> = {}
      GARMENT_TYPES.forEach((t, i) => { byGarment[t] = garments[i] })
      const stamp = new Date().toISOString().slice(0, 10)
      const summary = exportGarmentWorkbook(byGarment, `garment-measurements-${stamp}.xlsx`)
      if (summary.studentRows === 0) {
        setMessage({ tone: 'warning', text: `Nothing to export. None of the ${students.length} selected students has a garment style yet.` })
      } else {
        const left = students.length - summary.studentRows
        setMessage({
          tone: left > 0 || summary.skippedInSummaries > 0 || summary.notSummarised.length > 0 ? 'warning' : 'success',
          text: `Exported ${summary.studentRows} of ${students.length} selected students in ${summary.sheets} style sheets, each followed by its summary.${summaryNote(summary)}${left > 0 ? ` ${left} student${left === 1 ? ' has' : 's have'} no garment style yet, so ${left === 1 ? 'is' : 'are'} not in the file.` : ''}`,
        })
      }
    } catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }

  return (
    <div className="card" style={{ padding: 0 }}>
      <div style={{ padding: '20px 20px 0' }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Export to Excel</div>
        <div className="text-muted" style={{ fontSize: 13 }}>Separate sheets for Shirt, Pant, Coat and Pinafore &amp; Skirt, plus the original measurements. Each style sheet is followed by a summary sheet with the number of students for each width and length. Calculated values are blue, edited values are purple, missing values are yellow.</div>
      </div>
      <MeasureFilters showSearch={false} />
      <div style={{ padding: 20 }}>
        {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
        {message && <InfoBanner tone={message.tone}>{message.text}</InfoBanner>}
        <button className="btn btn-primary" onClick={run} disabled={busy}>{busy ? 'Preparing…' : 'Export to Excel'}</button>
      </div>
    </div>
  )
}

export default function CpImportExport() {
  return (
    <div className="page">
      <div className="page-header"><div>
        <div className="page-title">Export</div>
        <div className="page-subtitle">Take saved garment measurements out for the cutting team. New Excel files come in through Import and Derive.</div></div></div>
      <ExportSection />
    </div>
  )
}
