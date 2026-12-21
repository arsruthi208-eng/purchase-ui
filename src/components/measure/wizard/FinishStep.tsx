import { useState } from 'react'
import { measurementsApi, type GarmentRow, type GarmentType } from '../../../api/measurements'
import { schoolsApi } from '../../../api/schools'
import { ErrorBanner, InfoBanner } from '../ErrorBanner'
import { describeError } from '../../../utils/measurementErrors'
import { exportGarmentWorkbook, summaryNote } from '../../../utils/measurementExcel'
import { requestOf, type StepProps } from './wizardTypes'

const ALL_GARMENTS: GarmentType[] = ['SHIRT', 'PANT', 'COAT', 'PINAFORE_SKIRT']

/** Step 6: save everything in one go, then build the new Excel file. */
export default function FinishStep({ state, update, back }: StepProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null)
  const [fileMessage, setFileMessage] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null)

  const save = async () => {
    setBusy(true); setError(null)
    try { update({ result: await measurementsApi.commitImport({ ...requestOf(state, true), acknowledged: true }) }) }
    catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }

  /** Builds the workbook for exactly the students of this file (not others already stored for the school). */
  const download = async () => {
    setBusy(true); setError(null); setFileMessage(null)
    try {
      const filter = { schoolId: state.schoolId, academicYear: state.academicYear.trim(), listId: state.result?.listId }
      const [fields, originalRows, school, ...garments] = await Promise.all([
        measurementsApi.fields(), measurementsApi.studentsWithValues(filter), schoolsApi.getById(state.schoolId),
        ...ALL_GARMENTS.map(t => measurementsApi.garment(t, filter)),
      ])
      const byGarment: Partial<Record<GarmentType, GarmentRow[]>> = {}
      ALL_GARMENTS.forEach((t, i) => { byGarment[t] = garments[i] as GarmentRow[] })
      // Saved students are numbered in the order of the rows that passed the check, so S.No tells which sheet of the file a student came from.
      const savedRows = (state.built?.rows ?? []).filter(r => state.preview?.rows.find(p => p.rowNumber === r.rowNumber)?.status !== 'ERROR')
      const sourceOf = (student: { serialNo: number }) => state.built?.origins.get(savedRows[student.serialNo - 1]?.rowNumber ?? -1)?.sheet
      const stamp = new Date().toISOString().slice(0, 10)
      const summary = exportGarmentWorkbook(byGarment, `${school.schoolName.replace(/[^A-Za-z0-9]+/g, '-')}-LIST-${state.listNo}-${stamp}.xlsx`, { rows: originalRows, fields }, sourceOf)
      setFileMessage(summary.sheets === 0
        ? { tone: 'warning', text: 'Nothing to put in the file: no student has a style.' }
        : { tone: summary.studentRows === originalRows.length && summary.skippedInSummaries === 0 && summary.notSummarised.length === 0 ? 'success' : 'warning',
          text: `File created: ${summary.studentRows} of ${originalRows.length} saved students have style sheets, in ${summary.sheets} style sheets, each followed by its summary (${summary.summarySheets} summaries), plus Original Measurements.${summaryNote(summary)}` })
    } catch (e) { setError(describeError(e)) } finally { setBusy(false) }
  }

  return (
    <>
      {error && <ErrorBanner message={error.message} fix={error.fix} items={error.items} />}
      {!state.result ? (
        <>
          <InfoBanner>Pressing Save will store {state.preview ? state.preview.okRows + state.preview.warningRows : 0} students with their original measurements, give them the chosen styles and calculate the values.</InfoBanner>
          <div className="flex gap-2 mt-4">
            <button className="btn btn-secondary" onClick={back} disabled={busy}>Back</button>
            <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving… this can take a few seconds' : 'Save and calculate'}</button>
          </div>
        </>
      ) : (
        <>
          <InfoBanner tone="success">{state.result.message}</InfoBanner>
          {fileMessage && <InfoBanner tone={fileMessage.tone}>{fileMessage.text}</InfoBanner>}
          <div className="text-muted" style={{ fontSize: 14, marginBottom: 12 }}>The new file has the original measurements and one sheet per style with the worked-out values, each followed by a summary sheet counting students per width and length. Calculated values are blue, hand-edited are purple and missing are yellow.</div>
          <div className="flex gap-2">
            <button className="btn btn-primary" onClick={download} disabled={busy}>{busy ? 'Preparing file…' : 'Download Excel file'}</button>
          </div>
        </>
      )}
    </>
  )
}
