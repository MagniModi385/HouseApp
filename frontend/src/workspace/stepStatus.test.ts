import { describe, expect, it } from 'vitest'

import type { Estimate } from '../api/estimates'
import type { Measurements } from '../api/geometry'
import type { ImageItem } from '../api/images'
import type { Variant } from '../api/materials'
import type { PhotoPreview } from '../api/renders'
import type { Report } from '../api/reports'
import {
  computeStepStatuses,
  nextStepToDo,
  projectHeadline,
  regionCount,
  stateWords,
  stepsDone,
  wallAreaM2,
  wallOutlineCount,
  whyLocked,
  type StepInputs,
} from './stepStatus'

const photo = (status: ImageItem['status'] = 'accepted') => ({ id: 'i', status }) as ImageItem

const measured = (over: Partial<Measurements> & { regions?: number } = {}): Measurements => {
  const { regions = 1, ...rest } = over
  return {
    project_version: 1,
    sides: [
      {
        id: 's',
        name: 'front',
        mode: 'photo',
        copy_of: null,
        planes: [
          {
            id: 'p',
            name: 'Front',
            status: 'calibrated',
            method: 'A',
            uncertainty_x: 0,
            oblique: false,
            regions: Array.from({ length: regions }, (_, n) => ({ id: `r${n}`, label: 'wall' })) as never,
          },
        ],
        totals: {},
        warnings: [],
      },
    ],
    totals: { wall: { count: 1, area_m2: 80, area_low_m2: 76, area_high_m2: 84, length_m: 0 } },
    warnings: [],
    ...rest,
  }
}

const empty = (): Measurements => ({ project_version: 1, sides: [], totals: {}, warnings: [] })

const design = (count = 1): Variant => ({
  id: 'v1',
  project_id: 'p',
  name: 'Design 1',
  copied_from_id: null,
  assignment_count: count,
})

const estimate = (stale = false) => ({ id: 'e', stale, totals: { grand_total: 1, low: 1, high: 1 } }) as Estimate
const rendered = (stale = false) =>
  ({ render: { status: 'succeeded', stale } }) as unknown as PhotoPreview
const report = (over: Partial<Report> = {}) => ({ id: 'r', variant_id: 'v1', status: 'succeeded', ...over }) as Report

/** A project that has been all the way through. */
const everything = (over: Partial<StepInputs> = {}): StepInputs => ({
  images: [photo()],
  measurements: measured(),
  variants: [design()],
  design: design(),
  estimate: estimate(),
  previews: [rendered()],
  reports: [report()],
  ...over,
})

describe('step statuses', () => {
  it('knows nothing yet: nothing is locked or marked, only the details are done', () => {
    const s = computeStepStatuses({})
    expect(s.details.state).toBe('done')
    for (const id of ['upload', 'regions', 'measure', 'materials', 'preview', 'estimate', 'report'] as const) {
      expect(s[id].state).toBe('todo')
    }
  })

  it('a new project: it needs a photo, and every step after it is locked until there is one', () => {
    const s = computeStepStatuses({
      images: [],
      measurements: empty(),
      variants: [],
      design: null,
      estimate: null,
      reports: [],
    })
    expect(s.upload).toEqual({ state: 'todo', needs: 'Add at least one photo of the house.' })
    for (const id of ['regions', 'measure', 'materials', 'preview', 'estimate', 'report'] as const) {
      expect(s[id]).toEqual({ state: 'locked', reason: 'Finish step 2 first', fix: 'upload' })
    }
  })

  it('a photo that can be used finishes step 2; one being checked does not worry anyone', () => {
    expect(computeStepStatuses({ images: [photo('accepted_with_warnings')] }).upload.state).toBe('done')
    expect(computeStepStatuses({ images: [photo('checking')] }).upload.state).toBe('todo')
    // a delayed check does not hold the person up: they can carry on and press Check again later
    expect(computeStepStatuses({ images: [photo('check_pending')] }).upload.state).toBe('done')
  })

  it('photos that were all turned away need attention', () => {
    const s = computeStepStatuses({ images: [photo('rejected')] })
    expect(s.upload.state).toBe('attention')
    expect(s.upload.reason).toMatch(/no photo can be used/i)
    expect(s.upload.blocking).toBe(true)
    expect(s.regions).toMatchObject({ state: 'locked', fix: 'upload' })
  })

  it('a wall outline finishes step 3 and opens measuring; a window alone does not', () => {
    const wall = computeStepStatuses({
      images: [photo()],
      measurements: { ...empty(), warnings: [{ code: 'REGION_NOT_ON_A_WALL', label: 'wall' }] },
    })
    expect(wall.regions.state).toBe('done')
    expect(wall.measure.state).toBe('todo')
    expect(wall.measure.needs).toMatch(/type the wall.s width and height/i)

    const windowOnly = computeStepStatuses({
      images: [photo()],
      measurements: { ...empty(), warnings: [{ code: 'REGION_NOT_ON_A_WALL', label: 'window' }] },
    })
    expect(windowOnly.regions.state).toBe('todo')
    expect(windowOnly.regions.needs).toMatch(/outline at least one wall/i)
    expect(windowOnly.measure).toEqual({ state: 'locked', reason: 'Finish step 3 first', fix: 'regions' })
  })

  it('without an outline, measuring waits for step 3', () => {
    const noOutline = computeStepStatuses({ images: [photo()], measurements: empty() })
    expect(noOutline.regions.state).toBe('todo')
    expect(noOutline.measure).toEqual({ state: 'locked', reason: 'Finish step 3 first', fix: 'regions' })
  })

  it('a measured wall is done; a wall that looks wrong needs attention with the reason', () => {
    expect(computeStepStatuses(everything()).measure).toEqual({ state: 'done' })
    const s = computeStepStatuses(everything({ measurements: measured({ warnings: [{ code: 'WALL_SIZE_IMPLAUSIBLE' }] }) }))
    expect(s.measure.state).toBe('attention')
    expect(s.measure.reason).toMatch(/unusual/)
  })

  it('a wall frame that has no size yet is not finished, and holds everything after it back', () => {
    const s = computeStepStatuses(everything({ measurements: measured({ warnings: [{ code: 'PLANE_NOT_CALIBRATED' }] }) }))
    expect(s.measure.state).toBe('todo')
    expect(s.measure.needs).toMatch(/type the width and height of each wall/i)
    expect(s.materials).toEqual({ state: 'locked', reason: 'Finish step 4 first', fix: 'measure' })
    expect(s.report.state).toBe('locked')
  })

  it('a warning about a side without a photo is not a reason to worry', () => {
    const s = computeStepStatuses(everything({ measurements: measured({ warnings: [{ code: 'SIDE_HAS_NO_MEASUREMENT' }] }) }))
    expect(s.measure.state).toBe('done')
  })

  it('materials are done when the design has any, and unlock the last three steps', () => {
    const s = computeStepStatuses(everything())
    expect(s.materials.state).toBe('done')
    expect(s.preview.state).toBe('done')
    expect(s.estimate.state).toBe('done')
    expect(s.report.state).toBe('done')
    expect(stepsDone(s)).toBe(8)
  })

  it('a design with nothing chosen holds preview, estimate and report back', () => {
    const s = computeStepStatuses(everything({ design: design(0), variants: [design(0)], estimate: null, previews: undefined }))
    expect(s.materials).toEqual({ state: 'todo', needs: 'Choose a material for at least one part.' })
    for (const id of ['preview', 'estimate', 'report'] as const) {
      expect(s[id]).toEqual({ state: 'locked', reason: 'Finish step 5 first', fix: 'materials' })
    }
  })

  it('the preview has to be made before the estimate opens', () => {
    const s = computeStepStatuses(everything({ previews: [], estimate: null, reports: [] }))
    expect(s.preview).toEqual({ state: 'todo', needs: 'Press Make preview.' })
    expect(s.estimate).toEqual({ state: 'locked', reason: 'Finish step 6 first', fix: 'preview' })
  })

  it('a step that is finished on its own data is still locked when an earlier step is not finished', () => {
    // the outlines were all deleted after the estimate had been made
    const s = computeStepStatuses(everything({ measurements: empty() }))
    expect(s.regions.state).toBe('todo')
    for (const id of ['measure', 'materials', 'preview', 'estimate', 'report'] as const) {
      expect(s[id]).toMatchObject({ state: 'locked', fix: 'regions' })
    }
  })

  it('says what is missing for a locked step', () => {
    const s = computeStepStatuses({ images: [], measurements: empty(), variants: [], design: null, estimate: null })
    expect(whyLocked(s, 'estimate')).toBe('Add at least one photo of the house.')
    expect(whyLocked(s, 'upload')).toBeNull()
  })

  it('data that has not loaded never locks anything', () => {
    const s = computeStepStatuses({ images: [photo()] })
    for (const id of ['regions', 'measure', 'materials', 'preview', 'estimate', 'report'] as const) {
      expect(s[id].state).toBe('todo')
    }
  })

  it('an out-of-date estimate or preview needs attention', () => {
    const s = computeStepStatuses(everything({ estimate: estimate(true), previews: [rendered(true)] }))
    expect(s.estimate).toEqual({ state: 'attention', reason: 'Out of date: your choices changed', fix: 'estimate' })
    expect(s.preview.state).toBe('attention')
  })

  it('a report needs the estimate first, and counts when it was made for this design', () => {
    const noEstimate = computeStepStatuses(everything({ estimate: null, reports: [] }))
    expect(noEstimate.estimate).toEqual({ state: 'todo', needs: 'Press Work out the estimate.' })
    expect(noEstimate.report).toEqual({ state: 'locked', reason: 'Finish step 7 first', fix: 'estimate' })
    const waiting = computeStepStatuses(everything({ reports: [] }))
    expect(waiting.report.state).toBe('todo')
    const other = computeStepStatuses(everything({ reports: [report({ variant_id: 'other' })] }))
    expect(other.report.state).toBe('todo')
    const failed = computeStepStatuses(everything({ reports: [report({ status: 'failed' })] }))
    expect(failed.report.state).toBe('todo')
  })

  it('no design yet counts as "nothing made", not as "unknown"', () => {
    const s = computeStepStatuses({ variants: [], design: null, estimate: null })
    expect(s.estimate.state).toBe('locked')
  })

  it('counts outlines inside walls and those not on a wall yet', () => {
    expect(regionCount(measured({ regions: 3 }))).toBe(3)
    expect(regionCount({ ...empty(), warnings: [{ code: 'REGION_NOT_ON_A_WALL' }, { code: 'REGION_NOT_ON_A_WALL' }] })).toBe(2)
    expect(wallOutlineCount(measured({ regions: 2 }))).toBe(2)
    expect(
      wallOutlineCount({
        ...empty(),
        warnings: [
          { code: 'REGION_NOT_ON_A_WALL', label: 'wall' },
          { code: 'REGION_NOT_ON_A_WALL', label: 'window' },
        ],
      }),
    ).toBe(1)
    expect(wallAreaM2(measured())).toBe(80)
    expect(wallAreaM2(empty())).toBe(0)
  })

  it('suggests the first step that still needs you', () => {
    expect(nextStepToDo(computeStepStatuses({ images: [], measurements: empty(), variants: [], design: null, estimate: null }))).toBe('upload')
    expect(nextStepToDo(computeStepStatuses(everything({ estimate: estimate(true) })))).toBe('estimate')
    expect(nextStepToDo(computeStepStatuses(everything()))).toBeNull()
  })

  it('has a short phrase for the project card', () => {
    const phrase = (over: Partial<StepInputs>) => projectHeadline(computeStepStatuses(over)).text
    expect(phrase({})).toBe('Just started')
    expect(phrase({ images: [photo()] })).toBe('Photos added')
    expect(phrase(everything({ reports: [] }))).toBe('Estimate ready')
    expect(phrase(everything())).toBe('Report ready')
    expect(phrase(everything({ estimate: estimate(true) }))).toBe('Estimate out of date')
    expect(projectHeadline(computeStepStatuses(everything({ estimate: estimate(true) }))).tone).toBe('warn')
  })

  it('has words for screen readers', () => {
    expect(stateWords('done')).toBe(', done')
    expect(stateWords('todo')).toBe('')
    expect(stateWords('locked', 'Add a photo first')).toBe(', locked: Add a photo first')
    expect(stateWords('attention', 'Out of date')).toBe(', needs attention: Out of date')
  })
})
