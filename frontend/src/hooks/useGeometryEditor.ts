import { useCallback, useEffect, useReducer, useState } from 'react'

import { ApiError } from '../api/client'
import { getPlanes, getRegions, putPlanes, putRegions } from '../api/geometry'
import { errorCode } from '../lib/apiError'
import {
  editorReducer,
  initialState,
  type EditorPlane,
  type EditorRegion,
  type EditorState,
} from '../lib/editorState'
import { frameIsGuess, newFramesForWalls, wallsWithoutFrame } from '../lib/frames'
import { showErrorToast } from '../lib/toastError'

/**
 * Loads one photo's walls and outlines, keeps the edits (with undo) and saves them.
 *
 * `frameSide`: when it is not `false`, every wall outline that is on no wall frame gets a frame as soon as the work
 * has loaded (the side of the house is `frameSide`). It happens on every load, never later: a frame deleted on
 * purpose does not come back by itself.
 */
export function useGeometryEditor(imageId: string | null, onSaved?: () => void, frameSide: string | null | false = false) {
  const [state, dispatch] = useReducer(editorReducer, undefined, initialState)
  const [loading, setLoading] = useState(imageId !== null)
  const [saving, setSaving] = useState(false)
  const [reloads, setReloads] = useState(0)
  // the wall frames were placed from the shape of an outline with more than four corners: a guess
  const [framesGuessed, setFramesGuessed] = useState(false)

  useEffect(() => {
    if (!imageId) return
    let current = true
    ;(async () => {
      try {
        const [regions, planes] = await Promise.all([getRegions(imageId), getPlanes(imageId)])
        if (current) {
          dispatch({
            type: 'load',
            regions: regions.regions,
            planes: planes.planes,
            version: regions.project_version,
          })
          // a wall frame for every wall outline that has none (the Measure step), as how the work starts
          const made = frameSide === false ? [] : newFramesForWalls(regions.regions, planes.planes, frameSide)
          if (made.length > 0) {
            dispatch({ type: 'adoptFrames', planes: made })
            setFramesGuessed(wallsWithoutFrame(regions.regions, planes.planes).some((wall) => frameIsGuess(wall.points)))
          }
        }
      } catch (error) {
        if (current) showErrorToast(errorCode(error))
      } finally {
        if (current) setLoading(false)
      }
    })()
    return () => {
      current = false
    }
  }, [imageId, reloads, frameSide])

  const reload = useCallback(() => setReloads((n) => n + 1), [])

  /** Walls first (outlines may sit on them), then outlines. Returns true when it all saved. */
  const save = useCallback(
    async (from: EditorState): Promise<boolean> => {
      if (!imageId) return false
      const { present, saved, version } = from
      setSaving(true)
      try {
        let latest = version
        let planes: EditorPlane[] = present.planes
        let regions: EditorRegion[] = present.regions
        if (JSON.stringify(present.planes) !== JSON.stringify(saved.planes)) {
          const response = await putPlanes(imageId, latest, present.planes)
          planes = response.planes
          latest = response.project_version
        }
        if (
          JSON.stringify(present.regions) !== JSON.stringify(saved.regions) ||
          planes !== present.planes
        ) {
          const response = await putRegions(imageId, latest, present.regions)
          regions = response.regions
          latest = response.project_version
        }
        dispatch({ type: 'saved', regions, planes, version: latest })
        onSaved?.()
        return true
      } catch (error) {
        showErrorToast(errorCode(error))
        // somebody else changed the project: show the latest so the next save works
        if (error instanceof ApiError && error.error_code === 'VERSION_CONFLICT') reload()
        return false
      } finally {
        setSaving(false)
      }
    },
    [imageId, onSaved, reload],
  )

  const confirmFrames = useCallback(() => setFramesGuessed(false), [])

  return { state, dispatch, loading, saving, save, reload, framesGuessed, confirmFrames }
}
