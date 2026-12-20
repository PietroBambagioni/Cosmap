import { useEffect, useState, type FormEvent } from 'react'
import { api, describeError } from '../api/client'
import type { ProjectSummary } from '../model/types'
import { projectHref } from '../router'
import { timeAgo } from '../ui/timeAgo'

export function ProjectList() {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const refresh = () =>
    api
      .listProjects()
      .then(setProjects)
      .catch((e: unknown) => setError(`Couldn't load the projects: ${describeError(e)}.`))

  useEffect(() => {
    void refresh()
  }, [])

  const create = async (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    try {
      const project = await api.createProject(trimmed)
      window.location.hash = projectHref(project.id)
    } catch (e) {
      setError(`Couldn't create the project: ${describeError(e)}.`)
    }
  }

  const remove = async (id: string) => {
    setConfirmDelete(null)
    try {
      await api.deleteProject(id)
      await refresh()
    } catch (e) {
      setError(`Couldn't delete the project: ${describeError(e)}.`)
    }
  }

  return (
    <main className="home">
      <header className="home-head">
        <Mark />
        <div>
          <h1>Worldmap</h1>
          <p className="muted">Maps of worlds, the realms they gather in and the ways between them.</p>
        </div>
      </header>
      <form onSubmit={create} className="create">
        <input
          aria-label="New project name"
          placeholder="Name a new map"
          value={name}
          maxLength={200}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="primary" disabled={!name.trim()}>
          Create
        </button>
      </form>
      {error && <p className="error">{error}</p>}
      {projects === null ? (
        !error && <p className="muted">Loading…</p>
      ) : projects.length === 0 ? (
        <p className="muted empty">No maps yet. Name one above to begin.</p>
      ) : (
        <ul className="cards">
          {projects.map((p) => (
            <li key={p.id} className="card">
              <a href={projectHref(p.id)}>{p.name}</a>
              <span className="muted" title={new Date(p.updatedAt).toLocaleString()}>
                Edited {timeAgo(new Date(p.updatedAt))}
              </span>
              <div className="card-actions">
                {confirmDelete === p.id ? (
                  <>
                    <button className="danger" onClick={() => void remove(p.id)}>
                      Delete for good
                    </button>
                    <button onClick={() => setConfirmDelete(null)}>Keep</button>
                  </>
                ) : (
                  <button className="quiet" onClick={() => setConfirmDelete(p.id)}>
                    Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <footer className="muted">
        <a href="#/credits" className="quiet">
          Credits
        </a>
      </footer>
    </main>
  )
}

/** The app's mark: a world on its orbit around a bright core. */
function Mark() {
  return (
    <svg className="mark" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="27" fill="none" stroke="var(--line-strong)" strokeWidth="1.5" />
      <circle cx="32" cy="32" r="17" fill="none" stroke="var(--line-strong)" strokeWidth="1.5" strokeDasharray="2 4" />
      <circle cx="32" cy="32" r="7" fill="var(--accent)" />
      <circle cx="51.1" cy="12.9" r="5" fill="var(--text)" />
      <circle cx="17" cy="45" r="3" fill="var(--muted)" />
    </svg>
  )
}
