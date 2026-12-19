import { useQuery } from '@tanstack/react-query'

import { getSegmentationStatus } from '../api/segmentation'

/** What the outlining service can do right now (shared by "Outline with help" and "Find the parts for me"). */
export function useSegmentationStatus() {
  return useQuery({
    queryKey: ['segmentation-status'],
    queryFn: getSegmentationStatus,
    staleTime: 15_000,
    retry: false,
  })
}
