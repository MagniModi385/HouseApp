import { createContext, useContext, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { listVariants, type Variant } from '../api/materials'
import type { Project } from '../api/projects'
import type { ProjectOverview } from './useProjectOverview'
import type { StepId } from './steps'

export interface WorkspaceValue {
  project: Project
  step: StepId
  goToStep: (id: StepId) => void
  /** What the header and the rail know: designs, the design in use, estimate, step statuses. */
  overview: ProjectOverview
  setDesignId: (id: string) => void
}

export const WorkspaceContext = createContext<WorkspaceValue | null>(null)

/** The open project's workspace. Only works inside the project page. */
export function useWorkspace(): WorkspaceValue {
  const value = useContext(WorkspaceContext)
  if (!value) throw new Error('useWorkspace must be used inside the project workspace')
  return value
}

export interface SelectedDesign {
  /** All designs of the project; undefined while loading. */
  designs: Variant[] | undefined
  /** The design in use: the one chosen, otherwise the first; null when there is none. */
  design: Variant | null
  designId: string | null
  setDesignId: (id: string) => void
  isPending: boolean
}

/**
 * The design in use. Steps 5 to 8 read it from here, so the header's design switcher and every
 * step agree. Inside the workspace it lives in the address (`?design=<id>`), so it survives a
 * reload. Outside it (a step screen rendered alone, for example in a test) it falls back to a
 * local choice.
 */
export function useSelectedDesign(projectId: string): SelectedDesign {
  const workspace = useContext(WorkspaceContext)
  const [local, setLocal] = useState<string | null>(null)
  const variants = useQuery({
    queryKey: ['variants', projectId],
    queryFn: () => listVariants(projectId),
    enabled: workspace == null,
  })

  if (workspace) {
    const { design, designs } = workspace.overview
    return {
      designs,
      design,
      designId: design?.id ?? null,
      setDesignId: workspace.setDesignId,
      isPending: designs === undefined,
    }
  }
  const designs = variants.data
  const design = designs ? ((local ? designs.find((v) => v.id === local) : undefined) ?? designs[0] ?? null) : null
  return {
    designs,
    design,
    designId: design?.id ?? null,
    setDesignId: setLocal,
    isPending: variants.isPending,
  }
}
