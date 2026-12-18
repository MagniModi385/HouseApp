import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, FolderPlus, Palette, PencilRuler, Plus } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'

import {
  createProject,
  deleteProject,
  duplicateProject,
  listProjects,
  updateProject,
  type Project,
} from '../api/projects'
import { errorCode } from '../lib/apiError'
import { showErrorToast } from '../lib/toastError'
import { useAuthStore } from '../store/authStore'
import {
  Button,
  Card,
  ConfirmDialog,
  Container,
  Dialog,
  EmptyState,
  Field,
  Input,
  Notice,
  PageHeader,
  Skeleton,
  useDocumentTitle,
} from '../ui'
import { ProjectCard } from './ProjectCard'

const HOW_IT_WORKS = [
  { icon: <Camera />, title: 'Add photos', text: 'Take a photo of each side of your house, in daylight.' },
  { icon: <PencilRuler />, title: 'Outline and measure', text: 'Mark the walls, windows and doors, then give one length.' },
  { icon: <Palette />, title: 'Pick materials', text: 'Try paints and finishes on your photo and see what it costs.' },
]

function CreateForm({
  id,
  onSubmit,
  name,
  onName,
}: {
  id?: string
  onSubmit: (event: FormEvent) => void
  name: string
  onName: (value: string) => void
}) {
  return (
    <form id={id} onSubmit={onSubmit}>
      <Field label="New project name">
        <Input
          value={name}
          maxLength={120}
          onChange={(e) => onName(e.target.value)}
          placeholder="For example, Our house"
        />
      </Field>
    </form>
  )
}

export function DashboardPage() {
  useDocumentTitle('Your projects')
  const queryClient = useQueryClient()
  const user = useAuthStore((state) => state.user)
  const projects = useQuery({ queryKey: ['projects'], queryFn: listProjects })
  const formId = useId()
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState<{ project: Project; name: string } | null>(null)
  const [deleting, setDeleting] = useState<Project | null>(null)

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['projects'] })
  const onError = (error: unknown) => {
    showErrorToast(errorCode(error))
    void refresh()
  }

  const create = useMutation({
    mutationFn: createProject,
    onSuccess: () => {
      setNewName('')
      setCreating(false)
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
      setDeleting(null)
      void refresh()
    },
    onError: (error) => {
      setDeleting(null)
      onError(error)
    },
  })

  function onCreate(event: FormEvent) {
    event.preventDefault()
    if (newName.trim()) create.mutate(newName.trim())
  }

  const list = projects.data
  const firstName = user?.name.trim().split(/\s+/)[0]

  return (
    <Container className="space-y-6 py-6 sm:py-8">
      <PageHeader
        title="Your projects"
        description={firstName ? `Welcome back, ${firstName}.` : undefined}
        actions={
          list && list.length > 0 ? (
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
              New project
            </Button>
          ) : undefined
        }
      />

      {projects.isPending && (
        <div role="status" aria-label="Loading your projects" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((n) => (
            <Card key={n} className="overflow-hidden">
              <Skeleton className="aspect-[16/10] w-full rounded-none" />
              <div className="space-y-3 p-4">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-2 w-full rounded-full" />
              </div>
            </Card>
          ))}
        </div>
      )}

      {projects.isError && (
        <Notice
          tone="bad"
          role="alert"
          title="Your projects could not be loaded."
          action={
            <Button size="sm" onClick={() => void projects.refetch()}>
              Try again
            </Button>
          }
        >
          Check your connection, then try again.
        </Notice>
      )}

      {list && list.length === 0 && (
        <EmptyState
          icon={<FolderPlus />}
          title="No projects yet"
          className="py-12"
          action={
            <div className="mx-auto flex w-full max-w-sm flex-col gap-3 text-left">
              <CreateForm id={`${formId}-inline`} onSubmit={onCreate} name={newName} onName={setNewName} />
              <Button
                type="submit"
                form={`${formId}-inline`}
                variant="primary"
                loading={create.isPending}
                disabled={!newName.trim()}
                fullWidth
              >
                Create project
              </Button>
            </div>
          }
        >
          Start with a name. Everything else follows in three steps.
        </EmptyState>
      )}

      {list && list.length === 0 && (
        <ol className="grid gap-4 sm:grid-cols-3" aria-label="How it works">
          {HOW_IT_WORKS.map((item, index) => (
            <li key={item.title} className="flex gap-3 rounded-card border border-line bg-surface p-4">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-tint text-brand [&>svg]:size-5"
              >
                {item.icon}
              </span>
              <div>
                <p className="text-heading text-ink">
                  {index + 1}. {item.title}
                </p>
                <p className="text-small text-ink-soft">{item.text}</p>
              </div>
            </li>
          ))}
        </ol>
      )}

      {list && list.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onRename={(p) => setRenaming({ project: p, name: p.name })}
              onDuplicate={(p) => duplicate.mutate(p.id)}
              onDelete={setDeleting}
            />
          ))}
        </ul>
      )}

      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title="New project"
        description="Give it a name you will recognise, like the street or the owner."
        dismissible={!create.isPending}
        footer={
          <>
            <Button onClick={() => setCreating(false)} disabled={create.isPending}>
              Cancel
            </Button>
            <Button
              type="submit"
              form={`${formId}-dialog`}
              variant="primary"
              loading={create.isPending}
              disabled={!newName.trim()}
            >
              Create project
            </Button>
          </>
        }
      >
        <CreateForm id={`${formId}-dialog`} onSubmit={onCreate} name={newName} onName={setNewName} />
      </Dialog>

      <Dialog
        open={renaming != null}
        onClose={() => setRenaming(null)}
        title="Rename project"
        dismissible={!rename.isPending}
        footer={
          <>
            <Button onClick={() => setRenaming(null)} disabled={rename.isPending}>
              Cancel
            </Button>
            <Button
              type="submit"
              form={`${formId}-rename`}
              variant="primary"
              loading={rename.isPending}
              disabled={!renaming?.name.trim()}
            >
              Save
            </Button>
          </>
        }
      >
        <form
          id={`${formId}-rename`}
          onSubmit={(event) => {
            event.preventDefault()
            if (renaming && renaming.name.trim()) {
              rename.mutate({ project: renaming.project, name: renaming.name.trim() })
            }
          }}
        >
          <Field label="Project name">
            <Input
              value={renaming?.name ?? ''}
              maxLength={120}
              onChange={(e) => setRenaming((current) => current && { ...current, name: e.target.value })}
            />
          </Field>
        </form>
      </Dialog>

      <ConfirmDialog
        open={deleting != null}
        title={`Delete “${deleting?.name ?? ''}”?`}
        confirmLabel="Yes, delete"
        cancelLabel="Keep it"
        loading={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      >
        This removes the project with its photos, outlines, designs and estimates. It cannot be undone.
      </ConfirmDialog>
    </Container>
  )
}
