import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

import type { Variant } from '../../api/materials'
import { Button, cn, ConfirmDialog, Input } from '../../ui'
import type { DesignActions } from './useDesignActions'

interface DesignBarProps {
  designs: Variant[]
  design: Variant | null
  onSelect: (designId: string) => void
  actions: DesignActions
}

/** The designs of the project as tabs, with what you can do to the one in use. */
export function DesignBar({ designs, design, onSelect, actions }: DesignBarProps) {
  const { create, rename, remove } = actions
  const [renaming, setRenaming] = useState(false)
  const [asking, setAsking] = useState(false)

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Designs" className="flex flex-wrap items-center gap-2">
        {designs.map((v) => {
          const on = v.id === design?.id
          return (
            <button
              key={v.id}
              role="tab"
              type="button"
              aria-selected={on}
              onClick={() => onSelect(v.id)}
              className={cn(
                'min-h-11 rounded-control border px-3.5 text-body font-medium transition-colors sm:min-h-9',
                on
                  ? 'border-brand bg-brand text-white'
                  : 'border-line-strong bg-surface text-ink hover:bg-canvas',
              )}
            >
              {v.name}
            </button>
          )
        })}
        <Button
          size="sm"
          icon={<Plus className="size-4" />}
          loading={create.isPending && !create.variables?.copyFrom}
          disabled={create.isPending}
          onClick={() => create.mutate({ name: `Design ${designs.length + 1}` })}
        >
          New design
        </Button>
      </div>

      {design && (
        <div className="flex flex-wrap items-center gap-2">
          {renaming ? (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                const name = String(new FormData(e.currentTarget).get('name') ?? '').trim()
                if (!name) return
                rename.mutate({ id: design.id, name }, { onSuccess: () => setRenaming(false) })
              }}
            >
              <label htmlFor="design-name" className="sr-only">
                Design name
              </label>
              <Input
                id="design-name"
                name="name"
                defaultValue={design.name}
                maxLength={60}
                autoFocus
                className="w-52"
              />
              <Button type="submit" size="sm" variant="primary" loading={rename.isPending}>
                Save name
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
            </form>
          ) : (
            <>
              <Button
                size="sm"
                variant="ghost"
                icon={<Copy className="size-4" />}
                loading={create.isPending && Boolean(create.variables?.copyFrom)}
                disabled={create.isPending}
                onClick={() => create.mutate({ name: `${design.name} copy`.slice(0, 60), copyFrom: design.id })}
              >
                Copy this design
              </Button>
              <Button size="sm" variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setRenaming(true)}>
                Rename
              </Button>
              {designs.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 className="size-4" />}
                  disabled={remove.isPending}
                  onClick={() => setAsking(true)}
                >
                  Delete this design
                </Button>
              )}
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        open={asking && design != null}
        title={`Delete "${design?.name ?? ''}"?`}
        confirmLabel="Delete design"
        loading={remove.isPending}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          if (!design) return
          remove.mutate(design.id, { onSettled: () => setAsking(false) })
        }}
      >
        Its materials, estimate and previews are lost. The other designs stay as they are.
      </ConfirmDialog>
    </div>
  )
}
