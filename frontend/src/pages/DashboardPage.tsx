import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FolderPlus, Plus } from 'lucide-react'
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
import { ContinueCard } from './home/ContinueCard'
import { PROMISE } from './home/homeContent'
import { HowItWorks } from './home/HowItWorks'
import { mostRecent } from './home/mostRecent'
import { SampleThumbs } from './home/SampleThumbs'
import { ProjectCard } from './ProjectCard'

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

  const latest = list ? mostRecent(list) : undefined

  return (
    <Container className="space-y-8 py-6 sm:space-y-10 sm:py-8">
      <PageHeader
        title={firstName ? `Hello, ${firstName}` : 'Hello'}
        description={
          list && list.length > 0
            ? 'Pick up where you left off, or start another house.'
            : 'Start your first project: it takes a photo and a few minutes.'
        }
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
        <>
          <section
            aria-labelledby="home-intro"
            className="rounded-card border border-line bg-brand-tint p-5 sm:p-8"
          >
            <h2 id="home-intro" className="max-w-2xl text-title text-ink sm:text-display">
              {PROMISE}
            </h2>
            <p className="mt-2 max-w-2xl text-body text-ink-soft">
              Upload a photo of your house, outline its walls, windows and doors, try materials on it, and get a first cost you can
              read line by line. Estimates are advisory, not quotations.
            </p>
          </section>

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
            Start with a name. Everything else follows in six steps.
          </EmptyState>

          <section aria-labelledby="home-how" className="space-y-3">
            <h2 id="home-how" className="text-title text-ink">
              How it works
            </h2>
            <HowItWorks />
          </section>

          <SampleThumbs />
        </>
      )}

      {list && list.length > 0 && (
        <>
          {latest && <ContinueCard project={latest} />}

          <section aria-labelledby="home-how" className="space-y-3">
            <h2 id="home-how" className="text-heading text-ink">
              How it works
            </h2>
            <HowItWorks variant="compact" />
          </section>

          <SampleThumbs />

          <section aria-labelledby="home-projects" className="space-y-4">
            <h2 id="home-projects" className="text-title text-ink">
              Your projects
            </h2>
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
          </section>
        </>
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
