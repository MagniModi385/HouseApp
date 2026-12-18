import { useState } from 'react'

import type { Assignment, AssignmentOptions, Material } from '../api/materials'
import { labelInfo } from '../lib/geometry'
import { categoryName, materialsFor, type Part } from '../lib/materials'
import { inputClass, primaryButtonClass, secondaryButtonClass } from './FormField'

interface Props {
  part: Part
  materials: Material[]
  current: Assignment | undefined
  sameLabelCount: number
  busy: boolean
  onApply: (material: Material, options: AssignmentOptions, applyToAll: boolean) => void
  onRemove: () => void
  onClose: () => void
}

export function MaterialPicker({
  part,
  materials,
  current,
  sameLabelCount,
  busy,
  onApply,
  onRemove,
  onClose,
}: Props) {
  const choices = materialsFor(materials, part.label)
  const [materialId, setMaterialId] = useState(current?.material_id ?? '')
  const [colour, setColour] = useState<{ hex?: string; name?: string }>({
    hex: current?.options.colour_hex,
    name: current?.options.colour_name,
  })
  const [coats, setCoats] = useState<number | ''>(current?.options.coats ?? '')
  const [tile, setTile] = useState(current?.options.tile_size ?? '')
  const [all, setAll] = useState(false)

  const chosen = choices.find((m) => m.id === materialId)
  const groups = [...new Set(choices.map((m) => m.category))]
  const plural = `${labelInfo(part.label).name.toLowerCase()}s`

  function pick(m: Material) {
    setMaterialId(m.id)
    setColour({})
    setCoats('')
    setTile('')
  }

  function apply() {
    if (!chosen) return
    const options: AssignmentOptions = {}
    if (colour.hex) {
      options.colour_hex = colour.hex
      if (colour.name) options.colour_name = colour.name
    }
    if (coats !== '' && chosen.calc_method === 'coverage') options.coats = coats
    if (tile && chosen.tile_sizes.length > 0) options.tile_size = tile
    onApply(chosen, options, all)
  }

  return (
    <section
      aria-label={`Materials for ${part.name}`}
      className="space-y-4 rounded border border-blue-700 bg-white p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-900">Choose for {part.name}</h3>
        <button type="button" className={secondaryButtonClass} onClick={onClose}>
          Close
        </button>
      </div>

      {choices.length === 0 ? (
        <p className="text-sm text-slate-700">No materials suit this part yet.</p>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <fieldset key={group} className="space-y-2">
              <legend className="text-sm font-medium text-slate-800">{categoryName(group)}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {choices
                  .filter((m) => m.category === group)
                  .map((m) => (
                    <label
                      key={m.id}
                      className={`flex cursor-pointer gap-3 rounded border p-3 text-sm ${
                        m.id === materialId
                          ? 'border-blue-700 bg-blue-50'
                          : 'border-slate-300 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="material"
                        className="mt-1"
                        checked={m.id === materialId}
                        onChange={() => pick(m)}
                      />
                      <span
                        aria-hidden="true"
                        className="mt-0.5 h-8 w-8 shrink-0 rounded border border-slate-300"
                        style={{ backgroundColor: m.swatch_hex ?? '#e2e8f0' }}
                      />
                      <span className="space-y-0.5">
                        <span className="block font-medium text-slate-900">{m.name}</span>
                        {m.durability_years != null && (
                          <span className="block text-xs text-slate-700">
                            Lasts about {m.durability_years} years
                          </span>
                        )}
                        {m.suitability && (
                          <span className="block text-xs text-slate-600">{m.suitability}</span>
                        )}
                      </span>
                    </label>
                  ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}

      {chosen && (
        <div className="space-y-3 rounded border border-slate-200 bg-slate-50 p-3">
          {chosen.maintenance && (
            <p className="text-sm text-slate-700">
              <span className="font-medium">Looking after it: </span>
              {chosen.maintenance}
            </p>
          )}

          {chosen.colours.length > 0 && (
            <div>
              <p className="mb-1 text-sm font-medium text-slate-800">Colour</p>
              <div className="flex flex-wrap items-center gap-2">
                {chosen.colours.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={c.name}
                    aria-pressed={colour.hex === c.hex}
                    title={c.name}
                    onClick={() => setColour({ hex: c.hex, name: c.name })}
                    className={`h-8 w-8 rounded border-2 ${
                      colour.hex === c.hex ? 'border-blue-700' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
                <label className="ml-2 flex items-center gap-1 text-xs text-slate-700">
                  Other
                  <input
                    type="color"
                    aria-label="Pick another colour"
                    value={colour.hex ?? '#ffffff'}
                    onChange={(e) => setColour({ hex: e.target.value.toUpperCase() })}
                    className="h-8 w-10 cursor-pointer rounded border border-slate-300"
                  />
                </label>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {colour.hex ? (colour.name ?? colour.hex) : 'No colour chosen yet'}
              </p>
            </div>
          )}

          {chosen.calc_method === 'coverage' && (
            <div className="max-w-xs">
              <label htmlFor="coats" className="mb-1 block text-sm font-medium text-slate-800">
                Coats
              </label>
              <select
                id="coats"
                className={inputClass}
                value={coats}
                onChange={(e) => setCoats(e.target.value === '' ? '' : Number(e.target.value))}
              >
                <option value="">Usual ({chosen.default_coats})</option>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          )}

          {chosen.tile_sizes.length > 0 && (
            <div className="max-w-xs">
              <label htmlFor="tile-size" className="mb-1 block text-sm font-medium text-slate-800">
                Tile size
              </label>
              <select
                id="tile-size"
                className={inputClass}
                value={tile}
                onChange={(e) => setTile(e.target.value)}
              >
                <option value="">Usual size</option>
                {chosen.tile_sizes.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label || t.key}
                  </option>
                ))}
              </select>
            </div>
          )}

          {sameLabelCount > 1 && (
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
              Use this for all {sameLabelCount} {plural}
            </label>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={primaryButtonClass} disabled={!chosen || busy} onClick={apply}>
          Use this material
        </button>
        {current && (
          <button type="button" className={secondaryButtonClass} disabled={busy} onClick={onRemove}>
            Take the material off
          </button>
        )}
      </div>
    </section>
  )
}
