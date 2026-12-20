import type { SaveStatus } from '../store/autosave'
import { useProject } from '../store/project'

function label(status: SaveStatus): string {
  switch (status.state) {
    case 'saved':
      return 'Saved'
    case 'pending':
      return 'Unsaved changes'
    case 'saving':
      return 'Saving…'
    case 'conflict':
      return 'Not saved: changed in another tab'
    case 'invalid':
      return 'Not saved: the document is invalid'
    case 'offline':
      return `Not saved: ${status.message}, retrying`
    case 'failed':
      return `Not saved: ${status.message}`
  }
}

/** A live region, so the state is announced; what to do about a failure is in SaveNotices. */
export function SaveIndicator() {
  const status = useProject((s) => s.status)
  return (
    <span role="status" className={`save save-${status.state}`} data-testid="save-status">
      {label(status)}
    </span>
  )
}
