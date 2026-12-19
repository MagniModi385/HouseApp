import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../../test/hooks'
import { countsLine } from '../../lib/outlineCounts'
import { Checklist } from './Checklist'
import { PartButtons } from './PartButtons'

resetAfterEachTest()

function setup(over: Partial<Parameters<typeof PartButtons>[0]> = {}) {
  const onChoose = vi.fn()
  render(<PartButtons label="wall" armed={false} onChoose={onChoose} assistAvailable disabled={false} {...over} />)
  return onChoose
}

const big = () => within(screen.getByRole('group', { name: 'What do you want to outline?' }))
const second = () => within(screen.getByRole('group', { name: 'Other parts of the house' }))
const more = () => within(screen.getByRole('group', { name: 'More parts to outline' }))

describe('Part buttons', () => {
  it('shows the nine parts of the brief as visible buttons: three big ones and six smaller', () => {
    setup()
    expect(big().getAllByRole('button').map((b) => b.textContent)).toEqual(['Wall', 'Window', 'Door'])
    expect(second().getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Balcony',
      'Pillar or column',
      'Gate',
      'Railing',
      'Roof edge',
      'Parapet',
    ])
    // the second row is not inside a folded-away group
    expect(screen.getByRole('group', { name: 'Other parts of the house' }).closest('details')).toBeNull()
  })

  it('keeps the rare parts under More parts, with one line saying what each is for', () => {
    setup()
    const group = screen.getByRole('group', { name: 'More parts to outline' })
    expect(group.closest('details')).not.toHaveAttribute('open')
    expect(more().getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Part of a wall',
      'Compound wall',
      'Tree, car or pole in front',
    ])
    const help = screen.getByText(/Part of a wall: .*Compound wall: .*Tree, car or pole in front: /)
    expect(help.closest('details')).toBe(group.closest('details'))
  })

  it('opens More parts when one of its parts is the one being drawn', () => {
    setup({ label: 'compound_wall', armed: true })
    expect(screen.getByRole('group', { name: 'More parts to outline' }).closest('details')).toHaveAttribute('open')
  })

  it('does not open More parts for a part that is already visible', () => {
    setup({ label: 'railing', armed: true })
    expect(screen.getByRole('group', { name: 'More parts to outline' }).closest('details')).not.toHaveAttribute('open')
  })

  it.each([
    ['Window', 'window'],
    ['Balcony', 'balcony'],
    ['Pillar or column', 'pillar'],
    ['Gate', 'gate'],
    ['Railing', 'railing'],
    ['Roof edge', 'roof_edge'],
    ['Parapet', 'parapet'],
    ['Part of a wall', 'custom_zone'],
    ['Compound wall', 'compound_wall'],
    ['Tree, car or pole in front', 'occluder'],
  ])('arms %s for drawing (%s)', (name, id) => {
    const onChoose = setup()
    fireEvent.click(screen.getByRole('button', { name }))
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(id)
  })

  it('shows which button is pressed, and only that one', () => {
    setup({ label: 'roof_edge', armed: true })
    expect(screen.getByRole('button', { name: 'Roof edge' })).toHaveAttribute('aria-pressed', 'true')
    for (const name of ['Wall', 'Balcony', 'Pillar or column', 'Gate', 'Railing', 'Parapet', 'Compound wall']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false')
    }
  })

  it('shows nothing pressed while no tool is armed', () => {
    setup({ label: 'gate', armed: false })
    expect(screen.getByRole('button', { name: 'Gate' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('has a touch target of at least 44 px (min-h-11) and a colour swatch on every button', () => {
    setup()
    for (const button of screen.getAllByRole('button')) {
      expect(button.className).toMatch(/min-h-(11|14)/)
      expect(button.querySelector('[aria-hidden="true"], span')).not.toBeNull()
    }
  })

  it('says how to draw a line when a line part is armed, and offers no outlining help for it', () => {
    setup({ label: 'railing', armed: true })
    expect(screen.getByText('Click along the railing')).toBeInTheDocument()
    expect(screen.getByText(/Railings and roof edges are drawn by hand/)).toBeInTheDocument()
  })

  it('does not say that about a shape part', () => {
    setup({ label: 'gate', armed: true })
    expect(screen.queryByText(/drawn by hand: click along/)).toBeNull()
    expect(screen.getByText('Cut out of the wall')).toBeInTheDocument()
  })

  it('rests every button while the app looks at the photo', () => {
    setup({ disabled: true })
    for (const button of [...big().getAllByRole('button'), ...second().getAllByRole('button'), ...more().getAllByRole('button')]) {
      expect(button).toBeDisabled()
    }
  })
})

describe('The checklist counts', () => {
  const base = { walls: 1, windows: 2, doors: 1 }

  it('keeps the old line when there are only walls, windows and doors', () => {
    expect(countsLine(base)).toBe('Walls 1, Windows 2, Doors 1')
    expect(countsLine({ walls: 0, windows: 0, doors: 0 })).toBe('Walls 0, Windows 0, Doors 0')
  })

  it('adds the other kinds when present, with the right plural words', () => {
    expect(
      countsLine({ ...base, balconies: 1, pillars: 2, gates: 1, railings: 1, roofEdges: 1, parapets: 1 }),
    ).toBe('Walls 1, Windows 2, Doors 1, Balconies 1, Pillars 2, Gates 1, Railings 1, Roof edges 1, Parapets 1')
  })

  it('leaves out a kind that is not outlined', () => {
    expect(countsLine({ ...base, balconies: 0, pillars: 3, gates: 0, roofEdges: 2 })).toBe(
      'Walls 1, Windows 2, Doors 1, Pillars 3, Roof edges 2',
    )
  })

  it('shows the line in the card', () => {
    render(<Checklist counts={{ ...base, gates: 2, balconies: 1 }} ready={false} />)
    expect(screen.getByText('Walls 1, Windows 2, Doors 1, Balconies 1, Gates 2')).toBeInTheDocument()
  })
})
