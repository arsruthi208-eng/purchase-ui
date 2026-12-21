import { useState } from 'react'
import { measurementsApi, type MeasurementList } from '../../../api/measurements'
import { useAlertDialog } from '../../../hooks/useAlertDialog'
import { describeError } from '../../../utils/measurementErrors'
import { ErrorBanner } from '../ErrorBanner'

/** The lists (LIST 1, LIST 2 ...) already uploaded for the chosen school and year, each with a delete button. */
export default function ListsPanel({ lists, onDeleted }: { lists: MeasurementList[]; onDeleted: () => void }) {
  const { dialog, showConfirm } = useAlertDialog()
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null)

  const remove = (list: MeasurementList) => showConfirm(
    `Delete LIST ${list.listNo}?`,
    `This removes ${list.studentCount} student${list.studentCount === 1 ? '' : 's'}, their original measurements and every calculated value of LIST ${list.listNo}` +
      `${list.fileName ? ` (uploaded from ${list.fileName})` : ''}. Other lists are not touched. This cannot be undone.`,
    async () => {
      try { await measurementsApi.deleteList(list.id); setError(null); onDeleted() } catch (e) { setError(describeError(e)) }
    }, 'Delete list')

  if (lists.length === 0) return null
  return (
    <div style={{ marginBottom: 16 }}>
      {dialog}
      {error && <ErrorBanner message={error.message} fix={error.fix} />}
      <div style={{ fontWeight: 600, marginBottom: 6 }}>Lists already uploaded for this school and year</div>
      <div className="cp-table-wrap" style={{ maxHeight: 220 }}>
        <table className="cp-table">
          <thead><tr><th>List</th><th>File</th><th>Note</th><th className="cp-num">Students</th><th>Uploaded</th><th /></tr></thead>
          <tbody>{lists.map(l => (
            <tr key={l.id}>
              <td style={{ fontWeight: 700 }}>LIST {l.listNo}</td><td>{l.fileName ?? '-'}</td><td>{l.note ?? ''}</td>
              <td className="cp-num">{l.studentCount}</td><td>{new Date(l.createdAt).toLocaleDateString()}{l.importedBy ? ` by ${l.importedBy}` : ''}</td>
              <td><button className="btn btn-sm btn-secondary" onClick={() => remove(l)}>Delete list</button></td>
            </tr>))}</tbody>
        </table>
      </div>
    </div>
  )
}
