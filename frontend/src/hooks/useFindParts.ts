import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { findParts, type FoundPart } from '../api/segmentation'
import { errorCode } from '../lib/apiError'
import { defaultTicks } from '../lib/foundParts'
import { LABELS } from '../lib/geometry'
import { useSegmentationStatus } from './useSegmentationStatus'

export type FindPhase = 'idle' | 'running' | 'result' | 'failed'

/** What was added the last time: the card says so, in plain words, until the next search. */
export interface FindOutcome {
  added: number
  skipped: number
}

const KNOWN = new Set(LABELS.map((l) => l.id))

/** An answer with a part we cannot draw is not worth showing: a known part with at least a line of points. */
const usable = (part: FoundPart) =>
  KNOWN.has(part.label) && Array.isArray(part.points) && part.points.length >= 2

/**
 * "Find the parts for me": the service looks at the whole photo and suggests the wall, windows and doors.
 * The suggestions (and which are ticked) live here until the user adds them or says "Not now".
 * Nothing is saved, and nothing reaches the outlines, until the editor adds them.
 */
export function useFindParts(imageId: string) {
  const status = useSegmentationStatus()
  const [parts, setParts] = useState<FoundPart[] | null>(null)
  const [ticked, setTicked] = useState<boolean[]>([])
  const [highlight, setHighlight] = useState<number | null>(null)
  const [outcome, setOutcome] = useState<FindOutcome | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  const ask = useMutation({
    mutationFn: () => findParts(imageId),
    onSuccess: (answer) => {
      const found = (answer.parts ?? []).filter(usable)
      setParts(found)
      setTicked(defaultTicks(found))
      setHighlight(null)
      setFailure(null)
    },
    onError: (error) => setFailure(errorCode(error)),
  })

  const phase: FindPhase = ask.isPending ? 'running' : parts ? 'result' : failure ? 'failed' : 'idle'

  return {
    /** Whether the service can find parts at all (the card is not shown when it cannot). */
    available: Boolean(status.data?.find_parts),
    phase,
    parts: parts ?? [],
    ticked,
    highlight,
    outcome,
    failure,
    /** Look at the photo. */
    start: () => {
      if (ask.isPending) return
      setParts(null)
      setOutcome(null)
      setFailure(null)
      setHighlight(null)
      ask.mutate()
    },
    toggle: (index: number) => setTicked((t) => t.map((on, i) => (i === index ? !on : on))),
    setHighlight,
    /** "Not now": the suggestions go away, nothing is added. */
    dismiss: () => {
      setParts(null)
      setHighlight(null)
      setFailure(null)
    },
    /** The ticked parts were added: close the card and remember what happened. */
    finish: (done: FindOutcome) => {
      setParts(null)
      setHighlight(null)
      setOutcome(done)
    },
  }
}
