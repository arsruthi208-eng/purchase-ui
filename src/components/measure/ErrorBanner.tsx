import type { ErrorItem } from '../../utils/measurementErrors'

/** Plain-words error box: what went wrong, and what to do. */
export function ErrorBanner({ message, fix, items, onClose }: {
  message: string; fix?: string; items?: ErrorItem[]; onClose?: () => void
}) {
  if (!message) return null
  const list = (items ?? []).filter(i => i.message !== message)
  return (
    <div role="alert" className="cp-alert cp-alert-error">
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 600 }}>{message}</div>
        {fix && <div style={{ marginTop: 2 }}><b>What to do:</b> {fix}</div>}
        {list.length > 0 && (
          <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
            {list.map((i, n) => (
              <li key={n}>{i.message}{i.fix ? <span className="text-muted"> — {i.fix}</span> : null}</li>
            ))}
          </ul>
        )}
      </div>
      {onClose && <button className="btn-icon" onClick={onClose} aria-label="Dismiss">✕</button>}
    </div>
  )
}

export function InfoBanner({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'warning' | 'success' }) {
  return <div className={`cp-alert cp-alert-${tone}`}><div style={{ flex: 1 }}>{children}</div></div>
}
