import { Check, Minus, TriangleAlert, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'

import type { ChosenMaterialGuidance, LabelGuidance, MaterialGuidance } from '../api/guidance'
import type { Assignment, AssignmentOptions, Material } from '../api/materials'
import { labelInfo } from '../lib/geometry'
import { CHOOSE_CLIMATE_NUDGE, oneLineReason } from '../lib/guidance'
import { categoryName, materialsFor, type Part } from '../lib/materials'
import { Button, Checkbox, cn, Field, Notice, Select } from '../ui'
import { VerdictBadge } from './materials/VerdictBadge'

export interface MaterialPickerProps {
  part: Part
  materials: Material[]
  current: Assignment | undefined
  sameLabelCount: number
  busy: boolean
  /** Start on this material (when it was picked from a suggestion). */
  initialMaterialId?: string
  /** The catalogue ranked for this kind of part; undefined while it loads or when it could not be loaded. */
  guidance?: LabelGuidance
  /** What the design's rules say about the material now in use; unlike `guidance` it knows the colour. */
  assignedGuidance?: ChosenMaterialGuidance | null
  /** Takes the person to where the climate is chosen. */
  onChooseClimate?: () => void
  onApply: (material: Material, options: AssignmentOptions, applyToAll: boolean) => void
  onRemove: () => void
  onClose: () => void
}

const FALLBACK_SWATCH = '#e2e8f0'

export function MaterialPicker({
  part,
  materials,
  current,
  sameLabelCount,
  busy,
  initialMaterialId,
  guidance,
  assignedGuidance,
  onChooseClimate,
  onApply,
  onRemove,
  onClose,
}: MaterialPickerProps) {
  const choices = useMemo(() => materialsFor(materials, part.label), [materials, part.label])
  const startId = initialMaterialId ?? current?.material_id ?? ''
  const keepsCurrent = current != null && startId === current.material_id
  const [materialId, setMaterialId] = useState(startId)
  const [colour, setColour] = useState<{ hex?: string; name?: string }>({
    hex: keepsCurrent ? current?.options.colour_hex : undefined,
    name: keepsCurrent ? current?.options.colour_name : undefined,
  })
  const [coats, setCoats] = useState<number | ''>(keepsCurrent ? (current?.options.coats ?? '') : '')
  const [tile, setTile] = useState(keepsCurrent ? (current?.options.tile_size ?? '') : '')
  const [all, setAll] = useState(false)
  const [filter, setFilter] = useState<string>('all')

  const sectionRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const nameId = useId()

  // Opening the picker moves the keyboard to its title and brings it into view (on a phone it sits below the photo).
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
    const box = sectionRef.current?.getBoundingClientRect()
    if (box && (box.top < 0 || box.top > window.innerHeight * 0.5)) {
      sectionRef.current?.scrollIntoView?.({ block: 'start' })
    }
  }, [])

  const chosen = choices.find((m) => m.id === materialId)
  const plural = `${labelInfo(part.label).name.toLowerCase()}s`

  // Best first when the rules have ranked them; otherwise the catalogue's own order.
  const ranked = useMemo(() => {
    const rank = new Map(guidance?.materials.map((g, i) => [g.slug, i]))
    return [...choices].sort((a, b) => (rank.get(a.slug) ?? 999) - (rank.get(b.slug) ?? 999))
  }, [choices, guidance])
  const guidanceOf = (m: Material): MaterialGuidance | undefined => guidance?.materials.find((g) => g.slug === m.slug)

  const categories = [...new Set(ranked.map((m) => m.category))]
  // The group of the material picked always stays on show, so what is chosen never disappears behind a filter.
  const shownGroups = categories.filter((c) => filter === 'all' || c === filter || c === chosen?.category)

  const chosenGuidance: MaterialGuidance | undefined =
    chosen && assignedGuidance && assignedGuidance.slug === chosen.slug ? assignedGuidance : chosen ? guidanceOf(chosen) : undefined

  function pick(m: Material) {
    if (m.id === materialId) return
    setMaterialId(m.id)
    const same = current?.material_id === m.id
    setColour(same ? { hex: current?.options.colour_hex, name: current?.options.colour_name } : {})
    setCoats(same ? (current?.options.coats ?? '') : '')
    setTile(same ? (current?.options.tile_size ?? '') : '')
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
      ref={sectionRef}
      aria-label={`Materials for ${part.name}`}
      className="scroll-mt-[calc(var(--app-bar-h)+var(--ws-header-h)+1rem)] space-y-4 rounded-card border border-brand bg-surface p-3 sm:p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 ref={headingRef} tabIndex={-1} className="text-heading text-ink outline-none">
            Choose for {part.name}
          </h3>
          <p className="text-small text-ink-soft">
            {labelInfo(part.label).name}
            {guidance?.climate_chosen && ` · advice for ${guidance.climate_name.toLowerCase()}, ${guidance.storeys} ${guidance.storeys === 1 ? 'storey' : 'storeys'}`}
          </p>
        </div>
        <Button size="sm" icon={<X className="size-4" />} onClick={onClose}>
          Close
        </Button>
      </div>

      {guidance && !guidance.climate_chosen && (
        <Notice
          tone="info"
          title={CHOOSE_CLIMATE_NUDGE}
          action={
            onChooseClimate && (
              <Button size="sm" onClick={onChooseClimate}>
                Choose your climate
              </Button>
            )
          }
        >
          {guidance.climate_about}
        </Notice>
      )}

      {choices.length === 0 ? (
        <p className="text-body text-ink-soft">{guidance?.note ?? 'No materials suit this part yet.'}</p>
      ) : (
        <div className="space-y-4">
          {categories.length > 1 && (
            <div role="group" aria-label="Kind of material" className="flex flex-wrap gap-2">
              {['all', ...categories].map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={filter === c}
                  onClick={() => setFilter(c)}
                  className={cn(
                    'min-h-11 rounded-full border px-3.5 text-small font-medium transition-colors sm:min-h-8',
                    filter === c
                      ? 'border-brand bg-brand text-white'
                      : 'border-line-strong bg-surface text-ink hover:bg-canvas',
                  )}
                >
                  {c === 'all' ? 'All' : categoryName(c)}
                </button>
              ))}
            </div>
          )}

          {shownGroups.map((group) => (
            <fieldset key={group} className="min-w-0 space-y-2">
              <legend className="mb-2 text-label font-medium text-ink-soft">{categoryName(group)}</legend>
              <div className="space-y-2">
                {ranked
                  .filter((m) => m.category === group)
                  .map((m) => {
                    const on = m.id === materialId
                    const g = guidanceOf(m)
                    const reason = (g && oneLineReason(g)) ?? m.suitability
                    const swatch = (on && colour.hex) || m.swatch_hex || FALLBACK_SWATCH
                    return (
                      <div key={m.id}>
                        <div className="relative">
                          <input
                            type="radio"
                            name="material"
                            aria-label={m.name}
                            aria-describedby={`${nameId}-${m.id}`}
                            checked={on}
                            onChange={() => pick(m)}
                            className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
                          />
                          <div
                            className={cn(
                              'flex gap-3 rounded-card border p-3 transition-colors',
                              'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand',
                              on ? 'border-brand bg-brand-tint' : 'border-line-strong bg-surface hover:border-ink-faint',
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className="size-14 shrink-0 rounded-control border border-ink/25"
                              style={{ backgroundColor: swatch }}
                            />
                            <div id={`${nameId}-${m.id}`} className="min-w-0 flex-1">
                              <p className="text-body font-semibold text-ink">{m.name}</p>
                              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-ink-soft">
                                {m.durability_years != null && <span>Lasts about {m.durability_years} years</span>}
                                {g && <VerdictBadge verdict={g.verdict} label={g.verdict_label} />}
                              </p>
                              {reason && <p className="mt-1 line-clamp-2 text-small text-ink">{reason}</p>}
                            </div>
                            <span
                              aria-hidden="true"
                              className={cn(
                                'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2',
                                on ? 'border-brand bg-brand text-white' : 'border-line-strong bg-surface',
                              )}
                            >
                              {on && <Check className="size-3" strokeWidth={3.5} />}
                            </span>
                          </div>
                        </div>

                        {on && chosen && (
                          <div className="mt-2 space-y-4 rounded-card border border-line bg-canvas p-3 sm:p-4">
                            {chosenGuidance && (chosenGuidance.pros.length > 0 || chosenGuidance.cons.length > 0) && (
                              <div className="space-y-3">
                                {chosenGuidance.pros.length > 0 && (
                                  <div>
                                    <p className="mb-1 text-label font-medium text-ok">In its favour</p>
                                    <ul aria-label={`In favour of ${chosen.name}`} className="space-y-1">
                                      {chosenGuidance.pros.map((text) => (
                                        <li key={text} className="flex items-start gap-2 text-small text-ink">
                                          <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ok" />
                                          {text}
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {chosenGuidance.cons.length > 0 && (
                                  <div>
                                    <p className="mb-1 text-label font-medium text-warn">Keep in mind</p>
                                    <ul aria-label={`Against ${chosen.name}`} className="space-y-1">
                                      {chosenGuidance.cons.map((text) => (
                                        <li key={text} className="flex items-start gap-2 text-small text-ink">
                                          <Minus aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn" />
                                          {text}
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>
                            )}

                            {chosenGuidance && chosenGuidance.warnings.length > 0 && (
                              <ul aria-label="Warnings" className="space-y-2">
                                {chosenGuidance.warnings.map((w) => (
                                  <li
                                    key={w.code}
                                    className={cn(
                                      'flex items-start gap-2 rounded-control border p-2.5 text-small text-ink',
                                      w.severity === 'caution' ? 'border-bad/30 bg-bad-tint' : 'border-warn/30 bg-warn-tint',
                                    )}
                                  >
                                    <TriangleAlert
                                      aria-hidden="true"
                                      className={cn('mt-0.5 size-4 shrink-0', w.severity === 'caution' ? 'text-bad' : 'text-warn')}
                                    />
                                    {w.message}
                                  </li>
                                ))}
                              </ul>
                            )}

                            {chosen.maintenance && (
                              <p className="text-small text-ink-soft">
                                <span className="font-medium text-ink">Looking after it: </span>
                                {chosen.maintenance}
                              </p>
                            )}

                            {chosen.colours.length > 0 && (
                              <div>
                                <p className="mb-1.5 text-label font-medium text-ink">Colour</p>
                                <div className="flex flex-wrap items-center gap-2">
                                  {chosen.colours.map((c) => (
                                    <button
                                      key={c.hex}
                                      type="button"
                                      aria-pressed={colour.hex === c.hex}
                                      onClick={() => setColour({ hex: c.hex, name: c.name })}
                                      className={cn(
                                        'inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pr-3.5 pl-1.5 text-small font-medium transition-colors sm:min-h-9',
                                        colour.hex === c.hex
                                          ? 'border-brand bg-brand-tint text-brand-strong'
                                          : 'border-line-strong bg-surface text-ink hover:bg-canvas',
                                      )}
                                    >
                                      <span
                                        aria-hidden="true"
                                        className="size-6 rounded-full border border-ink/25"
                                        style={{ backgroundColor: c.hex }}
                                      />
                                      {c.name}
                                    </button>
                                  ))}
                                  <label className="ml-1 flex items-center gap-2 text-small text-ink-soft">
                                    Other
                                    <input
                                      type="color"
                                      aria-label="Pick another colour"
                                      value={colour.hex ?? '#ffffff'}
                                      onChange={(e) => setColour({ hex: e.target.value.toUpperCase() })}
                                      className="h-9 w-11 cursor-pointer rounded-control border border-line-strong bg-surface p-0.5"
                                    />
                                  </label>
                                </div>
                                <p className="mt-1.5 text-small text-ink-soft">
                                  {colour.hex ? (colour.name ?? colour.hex) : 'No colour chosen yet'}
                                </p>
                              </div>
                            )}

                            {chosen.calc_method === 'coverage' && (
                              <Field label="Coats" className="max-w-xs">
                                <Select
                                  value={coats}
                                  onChange={(e) => setCoats(e.target.value === '' ? '' : Number(e.target.value))}
                                >
                                  <option value="">Usual ({chosen.default_coats})</option>
                                  {[1, 2, 3, 4].map((n) => (
                                    <option key={n} value={n}>
                                      {n}
                                    </option>
                                  ))}
                                </Select>
                              </Field>
                            )}

                            {chosen.tile_sizes.length > 0 && (
                              <Field label="Tile size" className="max-w-xs">
                                <Select value={tile} onChange={(e) => setTile(e.target.value)}>
                                  <option value="">Usual size</option>
                                  {chosen.tile_sizes.map((t) => (
                                    <option key={t.key} value={t.key}>
                                      {t.label || t.key}
                                    </option>
                                  ))}
                                </Select>
                              </Field>
                            )}

                            {sameLabelCount > 1 && (
                              <Checkbox
                                checked={all}
                                onChange={(e) => setAll(e.target.checked)}
                                label={`Use this for all ${sameLabelCount} ${plural}`}
                              />
                            )}

                            <div className="flex flex-wrap gap-2 pt-1">
                              <Button variant="primary" disabled={busy} onClick={apply}>
                                Use this material
                              </Button>
                              {current && (
                                <Button disabled={busy} onClick={onRemove}>
                                  Take the material off
                                </Button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
              </div>
            </fieldset>
          ))}

          {!chosen && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled onClick={apply}>
                Use this material
              </Button>
              {current && (
                <Button disabled={busy} onClick={onRemove}>
                  Take the material off
                </Button>
              )}
              <p className="text-small text-ink-soft">Pick a material above to see its colours and what to look out for.</p>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
