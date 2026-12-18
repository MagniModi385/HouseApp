import { useQuery } from '@tanstack/react-query'

import { getLabelGuidance } from '../../api/guidance'
import type { Project } from '../../api/projects'
import { MaterialPicker, type MaterialPickerProps } from '../MaterialPicker'

/**
 * The picker for one part, with the rules' ranking of the catalogue for that kind of part. The advice
 * depends on the climate and the number of storeys, so both are in the key; a failed or slow answer
 * just leaves the picker without advice.
 */
export function PartPicker({ project, ...picker }: Omit<MaterialPickerProps, 'guidance'> & { project: Project }) {
  const label = picker.part.label
  const advice = useQuery({
    queryKey: ['guidance-materials', project.id, label, project.climate ?? 'none', project.storeys],
    queryFn: () => getLabelGuidance(project.id, label),
    staleTime: 60_000,
  })
  return <MaterialPicker {...picker} guidance={advice.data} />
}
