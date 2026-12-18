import { describe, expect, it } from 'vitest'

import { calibrationProblem } from './calibration'
import type { CalibrationSpec, EditorPlane } from './editorState'

const plane = (calibration: CalibrationSpec | null): EditorPlane => ({
  id: 'p',
  name: 'Front wall',
  side: 'front',
  corners: [[0, 0], [1, 0], [1, 1], [0, 1]],
  calibration,
})
const ref = (axis: 'horizontal' | 'vertical', length_m: number) => ({
  p1: [0, 0] as [number, number],
  p2: [1, 1] as [number, number],
  axis,
  length_m,
})

describe('calibrationProblem', () => {
  it('has nothing to say about a wall with no scale yet', () => {
    expect(calibrationProblem(plane(null))).toBeNull()
  })

  it('asks for the width and height for method A', () => {
    expect(calibrationProblem(plane({ method: 'A', references: [] }))).toMatch(/width and height/)
    expect(calibrationProblem(plane({ method: 'A', width_m: 8, height_m: 6, references: [] }))).toBeNull()
  })

  it('asks for one length across and one up for method B', () => {
    const across = plane({ method: 'B-measured', references: [ref('horizontal', 1)] })
    expect(calibrationProblem(across)).toMatch(/across and one length up/)
    const both = plane({ method: 'B-measured', references: [ref('horizontal', 1), ref('vertical', 2)] })
    expect(calibrationProblem(both)).toBeNull()
  })

  it('asks for the length of a line that was marked but not typed', () => {
    const untyped = plane({ method: 'B-measured', references: [ref('horizontal', 1), ref('vertical', 0)] })
    expect(calibrationProblem(untyped)).toMatch(/real length/)
  })

  it('needs one marked length for method C', () => {
    expect(calibrationProblem(plane({ method: 'C', references: [] }))).toMatch(/mark one length/)
    expect(calibrationProblem(plane({ method: 'C', references: [ref('horizontal', 2)] }))).toBeNull()
  })
})
