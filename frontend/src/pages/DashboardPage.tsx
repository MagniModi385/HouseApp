import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import {
  createProject,
  deleteProject,
  duplicateProject,
  listProjects,
  updateProject,
  type Project,
} from '../api/projects'
import {
  FormField,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/FormField'
import { errorCode } from '../lib/apiError'
import { showErrorToast } from '../lib/toastError'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function DashboardPage() {
  const queryClient = useQueryClient()
  const projects = useQuery({ queryKey: ['projects'], queryFn: listProjects })
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null)

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['projects'] })
  const onError = (error: unknown) => {
    showErrorToast(errorCode(error))
    void refresh()
  }

  const create = useMutation({
    mutationFn: createProject,
    onSuccess: () => {
      setNewName('')
      void refresh()
    },
    onError,
  })
  const rename = useMutation({
    mutationFn: (p: { project: Project; name: string }) =>
      updateProject(p.project.id, p.project.version, { name: p.name }),
    onSuccess: () => {
      setRenaming(null)
      void refresh()
    },
    onError,
  })
  const duplicate = useMutation({
    mutationFn: duplicateProject,
    onSuccess: () => void refresh(),
    onError,
  })
  const remove = useMutation({
    mutationFn: deleteProject,
    onSuccess: () => {
      setConfirmingDelete(null)
      void refresh()
    },
    onError,
  })

  function onCreate(event: FormEvent) {
    event.preventDefault()
    if (newName.trim()) create.mutate(newName.trim())
  }

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">Your projects</h1>

      <form onSubmit={onCreate} className="flex flex-wrap items-end gap-3">
        <div className="w-full max-w-xs">
          <FormField id="new-project" label="New project name">
            <input
              id="new-project"
              value={newName}
              maxLength={120}
              onChange={(e) => setNewName(e.target.value)}
              className={inputClass}
              placeholder="For example, Our house"
            />
          </FormField>
        </div>
        <button
          type="submit"
          className={primaryButtonClass}
          disabled={create.isPending || !newName.trim()}
        >
          Create project
        </button>
      </form>

      {projects.isPending && <p className="text-slate-600">Loading…</p>}
      {projects.isError && (
        <p role="alert" className="text-red-700">
          Your projects could not be loaded.
        </p>
      )}
      {projects.data && projects.data.length === 0 && (
        <p className="text-slate-600">No projects yet. Create your first one above.</p>
      )}

      <ul className="space-y-3">
        {projects.data?.map((project) => (
          <li
            key={project.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-200 bg-white p-4"
          >
            {renaming?.id === project.id ? (
              <form
                className="flex flex-1 flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (renaming.name.trim()) {
                    rename.mutate({ project, name: renaming.name.trim() })
                  }
                }}
              >
                <label className="sr-only" htmlFor={`rename-${project.id}`}>
                  Project name
                </label>
                <input
                  id={`rename-${project.id}`}
                  autoFocus
                  value={renaming.name}
                  maxLength={120}
                  onChange={(e) => setRenaming({ id: project.id, name: e.target.value })}
                  className={`${inputClass} max-w-xs`}
                />
                <button type="submit" className={primaryButtonClass} disabled={rename.isPending}>
                  Save
                </button>
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={() => setRenaming(null)}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div>
                <Link
                  className="text-lg font-medium text-blue-700 underline"
                  to={`/projects/${project.id}`}
                >
                  {project.name}
                </Link>
                <p className="text-sm text-slate-600">
                  Updated {formatDate(project.updated_at)}
                </p>
              </div>
            )}

            {renaming?.id !== project.id && (
              <div className="flex flex-wrap items-center gap-2">
                {confirmingDelete === project.id ? (
                  <>
                    <span className="text-sm text-slate-800">
                      Delete “{project.name}”?
                    </span>
                    <button
                      type="button"
                      className="rounded bg-red-700 px-3 py-1.5 text-sm text-white hover:bg-red-800"
                      onClick={() => remove.mutate(project.id)}
                      disabled={remove.isPending}
                    >
                      Yes, delete
                    </button>
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      onClick={() => setConfirmingDelete(null)}
                    >
                      Keep it
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      onClick={() => setRenaming({ id: project.id, name: project.name })}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      onClick={() => duplicate.mutate(project.id)}
                      disabled={duplicate.isPending}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      onClick={() => setConfirmingDelete(project.id)}
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
