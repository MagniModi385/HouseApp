import type { EditorPlane, EditorRegion } from '../lib/editorState'
import {
  LABELS,
  defaultAttributes,
  fromDisplayLength,
  labelInfo,
  lengthUnit,
  toDisplayLength,
  type DisplayUnits,
} from '../lib/geometry'
import { inputClass, secondaryButtonClass } from './FormField'

interface Props {
  regions: EditorRegion[]
  planes: EditorPlane[]
  selectedId: string | null
  hiddenLabels: Set<string>
  units: DisplayUnits
  onSelect: (id: string | null) => void
  onPatch: (id: string, patch: Partial<EditorRegion>) => void
  onDelete: (id: string) => void
  onMoveZ: (id: string, delta: number) => void
  onToggleLabel: (label: string) => void
}

function AttributeFields({
  region,
  units,
  onChange,
}: {
  region: EditorRegion
  units: DisplayUnits
  onChange: (attributes: Record<string, unknown>) => void
}) {
  const attrs = region.attributes
  const set = (key: string, value: unknown) => onChange({ ...attrs, [key]: value })
  const lengthField = (key: string, label: string, min = 0) => (
    <div>
      <label htmlFor={`attr-${key}`} className="block text-sm font-medium text-slate-800">
        {label} ({lengthUnit(units)})
      </label>
      <input
        id={`attr-${key}`}
        type="number"
        min={min}
        step="0.1"
        className={inputClass}
        value={Number(toDisplayLength(Number(attrs[key] ?? 0), units).toFixed(2))}
        onChange={(e) => {
          const typed = Number(e.target.value)
          if (Number.isFinite(typed)) set(key, Number(fromDisplayLength(typed, units).toFixed(3)))
        }}
      />
    </div>
  )
  const checkbox = (key: string, label: string) => (
    <label className="flex items-center gap-2 text-sm text-slate-800">
      <input
        type="checkbox"
        checked={Boolean(attrs[key])}
        onChange={(e) => set(key, e.target.checked)}
      />
      {label}
    </label>
  )

  switch (region.label) {
    case 'window':
    case 'door':
    case 'gate':
      return <>{checkbox('treat_as_opening', 'Cut it out of the wall area')}</>
    case 'balcony':
      return <>{lengthField('soffit_depth_m', 'Depth of the underside, if it is painted')}</>
    case 'parapet':
    case 'compound_wall':
      return <>{checkbox('both_sides', 'Count both sides')}</>
    case 'pillar':
      return (
        <>
          <div>
            <label htmlFor="attr-shape" className="block text-sm font-medium text-slate-800">
              Shape
            </label>
            <select
              id="attr-shape"
              className={inputClass}
              value={String(attrs.shape ?? 'square')}
              onChange={(e) => set('shape', e.target.value)}
            >
              <option value="square">Square</option>
              <option value="round">Round</option>
            </select>
          </div>
          {attrs.shape !== 'round' && (
            <div>
              <label htmlFor="attr-faces" className="block text-sm font-medium text-slate-800">
                Faces you can paint
              </label>
              <select
                id="attr-faces"
                className={inputClass}
                value={Number(attrs.exposed_faces ?? 4)}
                onChange={(e) => set('exposed_faces', Number(e.target.value))}
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          )}
        </>
      )
    case 'railing':
      return <>{lengthField('height_m', 'Railing height', 0.1)}</>
    case 'roof_edge':
      return <>{lengthField('fascia_height_m', 'Height of the edge board', 0.05)}</>
    case 'occluder':
      return (
        <div>
          <label htmlFor="attr-kind" className="block text-sm font-medium text-slate-800">
            What is it?
          </label>
          <select
            id="attr-kind"
            className={inputClass}
            value={String(attrs.kind ?? 'tree')}
            onChange={(e) => set('kind', e.target.value)}
          >
            <option value="tree">Tree</option>
            <option value="vehicle">Vehicle</option>
            <option value="person">Person</option>
            <option value="pole">Pole</option>
          </select>
        </div>
      )
    default:
      return null
  }
}

export function RegionPanel(props: Props) {
  const { regions, planes, selectedId, hiddenLabels, units } = props
  const selected = regions.find((r) => r.id === selectedId) ?? null
  const used = LABELS.filter((l) => regions.some((r) => r.label === l.id))
  const sorted = [...regions].sort((a, b) => b.z_order - a.z_order)

  return (
    <div className="space-y-5">
      <section aria-label="Outlines">
        <h3 className="text-sm font-semibold text-slate-900">Outlines on this photo</h3>
        {regions.length === 0 ? (
          <p className="mt-1 text-sm text-slate-600">
            None yet. Choose a part, press Draw, and click around it.
          </p>
        ) : (
          <ul className="mt-2 max-h-56 space-y-1 overflow-auto">
            {sorted.map((region) => {
              const info = labelInfo(region.label)
              return (
                <li key={region.id}>
                  <button
                    type="button"
                    onClick={() => props.onSelect(region.id)}
                    aria-pressed={region.id === selectedId}
                    className={`flex w-full items-center gap-2 rounded border px-2 py-1 text-left text-sm ${
                      region.id === selectedId
                        ? 'border-blue-700 bg-blue-50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span
                      aria-hidden
                      className="inline-block h-3 w-3 shrink-0 rounded-sm"
                      style={{ backgroundColor: info.color }}
                    />
                    <span>{info.name}</span>
                    {hiddenLabels.has(region.label) && (
                      <span className="text-xs text-slate-500">(hidden)</span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {used.length > 0 && (
        <section aria-label="Show or hide">
          <h3 className="text-sm font-semibold text-slate-900">Show</h3>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {used.map((l) => (
              <label key={l.id} className="flex items-center gap-1 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={!hiddenLabels.has(l.id)}
                  onChange={() => props.onToggleLabel(l.id)}
                />
                {l.name}
              </label>
            ))}
          </div>
        </section>
      )}

      {selected && (
        <section aria-label="Selected outline" className="space-y-3 rounded border border-slate-200 bg-white p-3">
          <h3 className="text-sm font-semibold text-slate-900">Selected outline</h3>
          <div>
            <label htmlFor="region-label" className="block text-sm font-medium text-slate-800">
              What is it?
            </label>
            <select
              id="region-label"
              className={inputClass}
              value={selected.label}
              onChange={(e) =>
                props.onPatch(selected.id, {
                  label: e.target.value,
                  attributes: defaultAttributes(e.target.value),
                })
              }
            >
              {LABELS.filter((l) => l.kind === selected.geometry_type).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
          <AttributeFields
            region={selected}
            units={units}
            onChange={(attributes) => props.onPatch(selected.id, { attributes })}
          />
          {planes.length > 0 && (
            <div>
              <label htmlFor="region-plane" className="block text-sm font-medium text-slate-800">
                Which wall is it on?
              </label>
              <select
                id="region-plane"
                className={inputClass}
                value={selected.plane_id ?? ''}
                onChange={(e) => props.onPatch(selected.id, { plane_id: e.target.value || null })}
              >
                <option value="">Decide for me</option>
                {planes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButtonClass} onClick={() => props.onMoveZ(selected.id, 1)}>
              Bring forward
            </button>
            <button type="button" className={secondaryButtonClass} onClick={() => props.onMoveZ(selected.id, -1)}>
              Send back
            </button>
            <button
              type="button"
              className="rounded border border-red-300 bg-white px-3 py-1.5 text-sm text-red-800 hover:bg-red-50"
              onClick={() => props.onDelete(selected.id)}
            >
              Delete outline
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
