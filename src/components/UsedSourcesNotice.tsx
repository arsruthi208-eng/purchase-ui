interface Props {
  error: string | null
  onRetry: () => void
}

/** Shown under a source dropdown when the "already used" check failed; the list is then unfiltered. */
export function UsedSourcesNotice({ error, onRetry }: Props) {
  if (!error) return null
  return (
    <div style={{ marginTop: 4, fontSize: 12, color: '#b45309' }}>
      Could not check which items are already used ({error}). All are shown; a duplicate is rejected when you confirm.{' '}
      <button type="button" className="btn btn-sm btn-secondary" onClick={onRetry}>Retry</button>
    </div>
  )
}
