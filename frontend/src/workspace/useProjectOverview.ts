import { useQuery } from '@tanstack/react-query'

import { getEstimate, type Estimate } from '../api/estimates'
import { getMeasurements, type Measurements } from '../api/geometry'
import { listImages, type ImageItem } from '../api/images'
import { listVariants, type Variant } from '../api/materials'
import type { Project } from '../api/projects'
import { listPreviews, type PhotoPreview } from '../api/renders'
import { listReports, type Report } from '../api/reports'
import { computeStepStatuses, type StepStatus } from './stepStatus'
import type { StepId } from './steps'

export interface ProjectOverview {
  images: ImageItem[] | undefined
  measurements: Measurements | undefined
  /** All designs; undefined until loaded. */
  designs: Variant[] | undefined
  /** The design in use: the one asked for if it exists, otherwise the first. */
  design: Variant | null
  /** undefined: not loaded; null: none made yet. */
  estimate: Estimate | null | undefined
  previews: PhotoPreview[] | undefined
  reports: Report[] | undefined
  statuses: Record<StepId, StepStatus>
  /** True once the photos, measurements and designs have each answered (or failed). */
  ready: boolean
}

/**
 * Everything the project header, the step rail and the project cards need to know, loaded through
 * the same queries (and cache keys) as the step screens, so it follows their changes.
 * A request that fails is simply "unknown": nothing is locked or marked because of it.
 */
export function useProjectOverview(project: Project, designId?: string | null): ProjectOverview {
  const projectId = project.id

  const images = useQuery({
    queryKey: ['images', projectId],
    queryFn: () => listImages(projectId),
    // While a photo is being checked, look again every few seconds.
    refetchInterval: (query) =>
      query.state.data?.some((i) => i.status === 'checking' || i.status === 'check_pending') ? 3000 : false,
  })
  const measurements = useQuery({
    queryKey: ['measurements', projectId],
    queryFn: () => getMeasurements(projectId),
  })
  const variants = useQuery({
    queryKey: ['variants', projectId],
    queryFn: () => listVariants(projectId),
  })

  const design = variants.data
    ? ((designId ? variants.data.find((v) => v.id === designId) : undefined) ?? variants.data[0] ?? null)
    : null
  const designKey = design?.id ?? null

  const estimate = useQuery({
    queryKey: ['estimate', designKey, project.version],
    queryFn: () => getEstimate(designKey as string),
    enabled: designKey != null,
  })
  const previews = useQuery({
    queryKey: ['previews', designKey, 'left', project.version],
    queryFn: () => listPreviews(designKey as string, 'left'),
    enabled: designKey != null && (design?.assignment_count ?? 0) > 0,
  })
  const reports = useQuery({
    queryKey: ['reports', projectId],
    queryFn: () => listReports(projectId),
  })

  // "No design yet" is a known "nothing made", not an unknown.
  const estimateValue: Estimate | null | undefined = designKey == null
    ? variants.data
      ? null
      : undefined
    : estimate.data

  const statuses = computeStepStatuses({
    images: images.data,
    measurements: measurements.data,
    variants: variants.data,
    design,
    estimate: estimateValue,
    previews: previews.data,
    reports: reports.data,
  })

  return {
    images: images.data,
    measurements: measurements.data,
    designs: variants.data,
    design,
    estimate: estimateValue,
    previews: previews.data,
    reports: reports.data,
    statuses,
    ready: !images.isPending && !measurements.isPending && !variants.isPending,
  }
}
