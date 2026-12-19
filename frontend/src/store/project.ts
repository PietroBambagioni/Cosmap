import { create } from 'zustand'
import { api } from '../api/client'
import { Autosaver, type SaveStatus } from './autosave'
import { useDocument } from './document'
import { useEditor } from './editor'
import { useExplore } from './explore'

interface ProjectSession {
  projectId: string | null
  status: SaveStatus
}

export const useProject = create<ProjectSession>()(() => ({
  projectId: null,
  status: { state: 'saved' },
}))

let session = 0
let saver: Autosaver | null = null
let unsubscribe: (() => void) | null = null

/** Load a project and start autosaving it. A later open or close supersedes a pending open. */
export async function openProject(projectId: string): Promise<void> {
  const token = ++session
  teardown()
  const project = await api.getProject(projectId)
  if (token !== session) return
  const autosaver = new Autosaver({
    revision: project.revision,
    save: async (doc, baseRevision) => (await api.saveProject(projectId, baseRevision, doc)).revision,
    onStatus: (status) => {
      if (saver === autosaver) useProject.setState({ status })
    },
  })
  autosaver.baseline(project.doc)
  saver = autosaver
  useEditor.getState().reset(project.doc.rootMapId)
  useExplore.getState().reset()
  useDocument.getState().load(project.doc)
  useProject.setState({ projectId, status: { state: 'saved' } })
  unsubscribe = useDocument.subscribe((s) => {
    if (s.history) autosaver.schedule(s.history.present)
  })
}

export function closeProject(): void {
  session++
  teardown()
}

function teardown(): void {
  unsubscribe?.()
  unsubscribe = null
  const previous = saver
  saver = null
  if (previous) void previous.flush().finally(() => previous.dispose())
  useDocument.getState().unload()
  useProject.setState({ projectId: null, status: { state: 'saved' } })
}

export function hasUnsavedChanges(): boolean {
  return saver?.dirty ?? false
}

/** Store pending edits now and wait until the server has them; throws if they cannot be stored. */
export async function saveNow(timeoutMs = 10_000): Promise<void> {
  const autosaver = saver
  if (!autosaver) throw new Error('no project is open')
  const deadline = Date.now() + timeoutMs
  while (autosaver.dirty) {
    await autosaver.flush()
    const { status } = useProject.getState()
    if (status.state === 'conflict' || status.state === 'invalid' || status.state === 'offline') {
      throw new Error(`the latest changes are not saved (${status.state}); fix that first`)
    }
    if (Date.now() > deadline) throw new Error('saving is taking too long; try again')
    // a save already in flight: give it a moment
    if (autosaver.dirty) await new Promise((resolve) => setTimeout(resolve, 100))
  }
}
