import { useQuery } from '@tanstack/react-query'
import { Palette } from 'lucide-react'
import { useContext, type ReactNode } from 'react'

import { listVariants, type Variant } from '../api/materials'
import { Button, EmptyState, Notice } from '../ui'
import { useSelectedDesign, WorkspaceContext } from '../workspace'

interface DesignGateProps {
  projectId: string
  /** Shown while the designs load: shaped like the screen that is coming. */
  skeleton: ReactNode
  /** Shown when the project has no design yet. */
  emptyTitle: string
  /** What the screen is called in "Could not load the …". */
  what: string
  children: (design: Variant, designs: Variant[]) => ReactNode
}

/**
 * The part the estimate and report screens share: wait for the designs, say so when loading failed
 * or there is none, and otherwise hand over the design in use (the one in the header's switcher).
 */
export function DesignGate({ projectId, skeleton, emptyTitle, what, children }: DesignGateProps) {
  const selected = useSelectedDesign(projectId)
  // The same query the workspace runs, so this costs nothing; it is here to learn that it failed.
  const variants = useQuery({ queryKey: ['variants', projectId], queryFn: () => listVariants(projectId) })
  const workspace = useContext(WorkspaceContext)

  if (selected.isPending && !variants.isError) return <>{skeleton}</>
  if (variants.isError && !selected.designs) {
    return (
      <Notice
        tone="bad"
        role="alert"
        title={`The ${what} could not be loaded`}
        action={
          <Button size="sm" loading={variants.isFetching} onClick={() => void variants.refetch()}>
            Try again
          </Button>
        }
      >
        The designs could not be loaded. Check your connection and try again in a moment.
      </Notice>
    )
  }
  if (!selected.design || !selected.designs) {
    return (
      <EmptyState
        icon={<Palette />}
        title={emptyTitle}
        action={
          workspace && (
            <Button variant="primary" onClick={() => workspace.goToStep('materials')}>
              Go to Choose materials
            </Button>
          )
        }
      >
        Make a design and choose materials in step 5 first.
      </EmptyState>
    )
  }
  return <>{children(selected.design, selected.designs)}</>
}
