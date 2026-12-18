import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { LabelGuidance } from '../api/guidance'
import type { Material } from '../api/materials'
import type { Part } from '../lib/materials'
import { resetAfterEachTest } from '../test/hooks'
import { MaterialPicker, type MaterialPickerProps } from './MaterialPicker'

resetAfterEachTest()

const material = (over: Partial<Material> = {}): Material => ({
  id: 'm1',
  slug: 'paint',
  name: 'Paint',
  category: 'paint',
  applicable_labels: ['wall', 'railing'],
  calc_method: 'coverage',
  unit: 'L',
  default_coats: 2,
  tile_sizes: [],
  durability_years: 8,
  maintenance: null,
  suitability: 'Good for rain.',
  weight_kg_m2: null,
  swatch_hex: '#EBD9B4',
  colours: [],
  is_sample: true,
  ...over,
})

const part = (label: string): Part => ({
  key: 'r1',
  regionId: 'r1',
  sideId: null,
  label,
  name: `Front: ${label} 1`,
  side: 'Front',
  areaM2: 10,
  lengthM: null,
})

const props = (over: Partial<MaterialPickerProps> = {}): MaterialPickerProps => ({
  part: part('wall'),
  materials: [material()],
  current: undefined,
  sameLabelCount: 1,
  busy: false,
  onApply: vi.fn(),
  onRemove: vi.fn(),
  onClose: vi.fn(),
  ...over,
})

const advice = (over: Partial<LabelGuidance> = {}): LabelGuidance => ({
  label: 'wall',
  label_name: 'Wall',
  climate: 'none',
  climate_name: 'Not chosen',
  climate_about: 'The advice is general.',
  climate_chosen: false,
  storeys: 2,
  note: null,
  materials: [],
  ...over,
})

describe('MaterialPicker', () => {
  it('offers no materials for a window and says why, in the server\'s words', () => {
    render(
      <MaterialPicker
        {...props({
          part: part('window'),
          guidance: advice({ label: 'window', note: 'The catalogue has no finish for windows yet.' }),
        })}
      />,
    )
    const picker = screen.getByRole('region', { name: 'Materials for Front: window 1' })
    expect(within(picker).getByText('The catalogue has no finish for windows yet.')).toBeInTheDocument()
    expect(within(picker).queryByRole('radio')).not.toBeInTheDocument()
    expect(within(picker).queryByRole('button', { name: 'Use this material' })).not.toBeInTheDocument()
  })

  it('says so plainly when there is nothing for a part and no note', () => {
    render(<MaterialPicker {...props({ part: part('gate') })} />)
    expect(screen.getByText('No materials suit this part yet.')).toBeInTheDocument()
  })

  it('nudges towards the climate when it is not chosen, and offers to go and choose it', () => {
    const onChooseClimate = vi.fn()
    render(<MaterialPicker {...props({ guidance: advice(), onChooseClimate })} />)
    expect(screen.getByText('Choose your climate for better advice')).toBeInTheDocument()
    expect(screen.getByText('The advice is general.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Choose your climate' }))
    expect(onChooseClimate).toHaveBeenCalled()
  })

  it('starts on the suggested material, and keeps the colour of the one in use', () => {
    const second = material({ id: 'm2', slug: 'other', name: 'Other paint', colours: [{ name: 'Sage', hex: '#9CAF88' }] })
    const current = { region_id: 'r1', side_id: null, material_id: 'm1', options: { colour_hex: '#B65C3A' } }
    const { unmount } = render(<MaterialPicker {...props({ materials: [material(), second], initialMaterialId: 'm2' })} />)
    expect(screen.getByRole('radio', { name: 'Other paint' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Sage' })).toHaveAttribute('aria-pressed', 'false')
    unmount()
    render(<MaterialPicker {...props({ materials: [material(), second], current })} />)
    expect(screen.getByRole('radio', { name: 'Paint' })).toBeChecked()
  })

  it('sends the options with the material', () => {
    const onApply = vi.fn()
    const coloured = material({ colours: [{ name: 'Terracotta', hex: '#B65C3A' }] })
    render(<MaterialPicker {...props({ materials: [coloured], onApply, sameLabelCount: 3 })} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Paint' }))
    fireEvent.click(screen.getByRole('button', { name: 'Terracotta' }))
    fireEvent.change(screen.getByLabelText('Coats'), { target: { value: '3' } })
    fireEvent.click(screen.getByLabelText('Use this for all 3 walls'))
    fireEvent.click(screen.getByRole('button', { name: 'Use this material' }))
    expect(onApply).toHaveBeenCalledWith(coloured, { colour_hex: '#B65C3A', colour_name: 'Terracotta', coats: 3 }, true)
  })

  it('judges the material in use with the colour (the design\'s answer) rather than in general', () => {
    const current = { region_id: 'r1', side_id: null, material_id: 'm1', options: {} }
    const base = { material_id: 'm1', slug: 'paint', name: 'Paint', category: 'paint', score: 50, verdict: 'ok' as const, verdict_label: 'Fine, with care' }
    render(
      <MaterialPicker
        {...props({
          current,
          guidance: advice({ materials: [{ ...base, pros: ['General pro.'], cons: [], warnings: [] }] }),
          assignedGuidance: {
            ...base,
            pros: [],
            cons: ['Dark colours soak up the sun.'],
            warnings: [{ code: 'DARK_COLOUR_ABSORBS_HEAT', message: 'This dark colour absorbs heat.', severity: 'note' }],
            options: {},
          },
        })}
      />,
    )
    expect(screen.getByRole('list', { name: 'Warnings' })).toHaveTextContent('This dark colour absorbs heat.')
    expect(screen.queryByText('General pro.', { selector: 'li' })).not.toBeInTheDocument()
  })
})
