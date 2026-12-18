import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { getSegmentationStatus, segmentPart, type Click, type Suggestion } from '../api/segmentation'
import { errorCode } from '../lib/apiError'
import type { Point } from '../lib/geometry'
import { showErrorToast } from '../lib/toastError'

export type AssistMode = 'click' | 'box'

const MIN_BOX_PX = 4

/** "Outline with help": the user clicks a part or draws a box, the segmentation service suggests
 *  an outline, the user accepts it or tries again. Nothing is saved until it is accepted. */
export function useAssist(imageId: string) {
  const queryClient = useQueryClient()
  const status = useQuery({
    queryKey: ['segmentation-status'],
    queryFn: getSegmentationStatus,
    staleTime: 15_000,
    retry: false,
  })
  const [mode, setMode] = useState<AssistMode>('click')
  const [leaveOut, setLeaveOut] = useState(false)
  const [clicks, setClicks] = useState<Click[]>([])
  const [corner, setCorner] = useState<Point | null>(null)
  const [box, setBox] = useState<[number, number, number, number] | null>(null)
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)

  const ask = useMutation({
    mutationFn: (args: { clicks: Click[]; box: [number, number, number, number] | null }) =>
      segmentPart(imageId, args.clicks, args.box),
    onSuccess: setSuggestion,
    onError: (error) => {
      const code = errorCode(error)
      showErrorToast(code)
      if (code === 'DETECTION_UNAVAILABLE') void queryClient.invalidateQueries({ queryKey: ['segmentation-status'] })
    },
  })

  const reset = () => {
    setClicks([])
    setCorner(null)
    setBox(null)
    setSuggestion(null)
    setLeaveOut(false)
  }

  /** The user clicked the photo at `point` while the tool is on. */
  const onPoint = (point: Point) => {
    if (ask.isPending) return
    if (mode === 'box' && !leaveOut) {
      if (!corner) {
        setCorner(point)
        return
      }
      const next: [number, number, number, number] = [
        Math.min(corner[0], point[0]),
        Math.min(corner[1], point[1]),
        Math.max(corner[0], point[0]),
        Math.max(corner[1], point[1]),
      ]
      setCorner(null)
      if (next[2] - next[0] < MIN_BOX_PX || next[3] - next[1] < MIN_BOX_PX) return
      setBox(next)
      ask.mutate({ clicks, box: next })
      return
    }
    if (leaveOut && clicks.every((c) => c.label === 0) && !box) return // nothing to leave out of yet
    const next: Click[] = [...clicks, { x: point[0], y: point[1], label: leaveOut ? 0 : 1 }]
    setClicks(next)
    ask.mutate({ clicks: next, box })
  }

  return {
    status: status.data,
    mode,
    setMode: (m: AssistMode) => {
      setMode(m)
      setCorner(null)
    },
    leaveOut,
    setLeaveOut,
    clicks,
    corner,
    box,
    suggestion,
    busy: ask.isPending,
    onPoint,
    reset,
  }
}
