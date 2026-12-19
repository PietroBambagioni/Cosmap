import { useProject } from '../store/project'

const LABELS = {
  saved: 'Saved',
  pending: 'Unsaved changes',
  saving: 'Saving…',
  conflict: 'Changed in another tab: reload to continue',
  invalid: 'Not saved: the document is invalid',
  offline: 'Not saved: server unreachable, retrying',
} as const

export function SaveIndicator() {
  const status = useProject((s) => s.status)
  const title =
    status.state === 'invalid' ? status.issues.join('\n') : status.state === 'offline' ? status.message : undefined
  return (
    <span className={`save save-${status.state}`} title={title} data-testid="save-status">
      {LABELS[status.state]}
      {status.state === 'conflict' && (
        <button onClick={() => window.location.reload()} className="link">
          Reload
        </button>
      )}
    </span>
  )
}
