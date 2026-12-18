import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'

import { getMeasurements } from '../api/geometry'
import {
  createVariant,
  deleteVariant,
  getAssignments,
  getQuantities,
  listMaterials,
  listVariants,
  putAssignments,
  renameVariant,
  type Assignment,
  type AssignmentOptions,
  type Material,
  type Quantities,
} from '../api/materials'
import type { Project } from '../api/projects'
import { errorCode } from '../lib/apiError'
import { formatArea, formatLength, labelInfo } from '../lib/geometry'
import {
  applyMaterial,
  formatQty,
  materialsFor,
  partKey,
  warningText,
  withoutPart,
  type Part,
} from '../lib/materials'
import { showErrorToast } from '../lib/toastError'
import { inputClass, secondaryButtonClass } from './FormField'
import { MaterialPicker } from './MaterialPicker'

const SIDE_NAMES: Record<string, string> = { front: 'Front', left: 'Left side', right: 'Right side', rear: 'Back' }

function Swatch({ hex }: { hex: string | null | undefined }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-4 w-4 rounded border border-slate-300 align-middle"
      style={{ backgroundColor: hex ?? '#e2e8f0' }}
    />
  )
}

export function MaterialsStep({ project }: { project: Project }) {
  const queryClient = useQueryClient()
  const units = project.display_units
  const variants = useQuery({ queryKey: ['variants', project.id], queryFn: () => listVariants(project.id) })
  const materials = useQuery({ queryKey: ['materials'], queryFn: listMaterials })
  const measurements = useQuery({
    queryKey: ['measurements', project.id],
    queryFn: () => getMeasurements(project.id),
  })

  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const started = useRef(false)

  const refreshVariants = () => queryClient.invalidateQueries({ queryKey: ['variants', project.id] })

  const create = useMutation({
    mutationFn: (args: { name: string; copyFrom?: string }) =>
      createVariant(project.id, args.name, args.copyFrom),
    onSuccess: (variant) => {
      setSelected(variant.id)
      void refreshVariants()
    },
    onError: (e) => showErrorToast(errorCode(e)),
  })

  // A project starts with one design, so there is always something to put materials on.
  useEffect(() => {
    if (variants.data && variants.data.length === 0 && !started.current) {
      started.current = true
      create.mutate({ name: 'Design 1' })
    }
  }, [variants.data, create])

  const variantId =
    selected && variants.data?.some((v) => v.id === selected) ? selected : (variants.data?.[0]?.id ?? null)
  const variant = variants.data?.find((v) => v.id === variantId)

  const assignments = useQuery({
    queryKey: ['assignments', variantId],
    queryFn: () => getAssignments(variantId as string),
    enabled: variantId != null,
  })
  const quantities = useQuery({
    queryKey: ['quantities', variantId, project.version],
    queryFn: () => getQuantities(variantId as string),
    enabled: variantId != null && assignments.isSuccess,
  })

  const save = useMutation({
    mutationFn: (next: Assignment[]) => putAssignments(variantId as string, project.version, next),
    onSuccess: (result) => {
      queryClient.setQueryData(['assignments', variantId], result)
      queryClient.setQueryData(['project', project.id], { ...project, version: result.project_version })
      void queryClient.invalidateQueries({ queryKey: ['quantities', variantId] })
      void refreshVariants()
      setEditing(null)
    },
    onError: (e) => {
      showErrorToast(errorCode(e))
      void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
      void queryClient.invalidateQueries({ queryKey: ['assignments', variantId] })
    },
  })

  const rename = useMutation({
    mutationFn: (args: { id: string; name: string }) => renameVariant(args.id, args.name),
    onSuccess: () => {
      setRenaming(null)
      void refreshVariants()
    },
    onError: (e) => showErrorToast(errorCode(e)),
  })

  const remove = useMutation({
    mutationFn: (id: string) => deleteVariant(id),
    onSuccess: () => {
      setSelected(null)
      void refreshVariants()
    },
    onError: (e) => showErrorToast(errorCode(e)),
  })

  // Every outlined part that can take a material, in the order of the sides of the house.
  const parts = useMemo<Part[]>(() => {
    if (!measurements.data || !materials.data) return []
    const out: Part[] = []
    for (const side of measurements.data.sides) {
      const sideName = SIDE_NAMES[side.name] ?? side.name
      const counts: Record<string, number> = {}
      for (const plane of side.planes) {
        for (const r of plane.regions) {
          if (materialsFor(materials.data, r.label).length === 0) continue
          counts[r.label] = (counts[r.label] ?? 0) + 1
          out.push({
            key: r.id,
            regionId: r.id,
            sideId: null,
            label: r.label,
            name: `${sideName}: ${labelInfo(r.label).name} ${counts[r.label]}`,
            side: sideName,
            areaM2: r.measured ? r.area_m2 : null,
            lengthM: r.measured ? r.length_m : null,
          })
        }
      }
      if (side.mode === 'manual' && side.totals.wall) {
        out.push({
          key: side.id,
          regionId: null,
          sideId: side.id,
          label: 'wall',
          name: `${sideName}: whole wall (size you typed)`,
          side: sideName,
          areaM2: side.totals.wall.area_m2,
          lengthM: null,
        })
      }
    }
    return out
  }, [measurements.data, materials.data])

  const current = assignments.data?.assignments ?? []
  const byPart = new Map(current.map((a) => [partKey(a), a]))
  const materialById = new Map((materials.data ?? []).map((m) => [m.id, m]))
  const editingPart = parts.find((p) => p.key === editing)
  const copiedSides = (measurements.data?.sides ?? []).filter((s) => s.copy_of)

  function onApply(part: Part, material: Material, options: AssignmentOptions, all: boolean) {
    const targets = all ? parts.filter((p) => p.label === part.label) : [part]
    save.mutate(applyMaterial(current, targets, material, options))
  }

  if (variants.isPending || materials.isPending || measurements.isPending) {
    return <p className="text-slate-600">Loading…</p>
  }
  if (variants.isError || materials.isError || measurements.isError) {
    return <p className="text-red-800">The materials could not be loaded. Try again in a moment.</p>
  }

  return (
    <section aria-label="Choose materials" className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Choose materials</h2>
        <p className="text-sm text-slate-600">
          Pick a material for each part of the house. Make another design to compare a different look.
        </p>
      </div>

      <div role="tablist" aria-label="Designs" className="flex flex-wrap items-center gap-2">
        {variants.data.map((v) => (
          <button
            key={v.id}
            role="tab"
            type="button"
            aria-selected={v.id === variantId}
            onClick={() => {
              setSelected(v.id)
              setEditing(null)
            }}
            className={
              v.id === variantId
                ? 'rounded bg-blue-700 px-3 py-1.5 text-sm text-white'
                : 'rounded border border-blue-700 bg-white px-3 py-1.5 text-sm text-blue-800 hover:bg-blue-50'
            }
          >
            {v.name}
          </button>
        ))}
        <button
          type="button"
          className={secondaryButtonClass}
          disabled={create.isPending}
          onClick={() => create.mutate({ name: `Design ${variants.data.length + 1}` })}
        >
          New design
        </button>
        {variant && (
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={create.isPending}
            onClick={() => create.mutate({ name: `${variant.name} copy`.slice(0, 60), copyFrom: variant.id })}
          >
            Copy this design
          </button>
        )}
      </div>

      {variant && (
        <div className="flex flex-wrap items-center gap-2">
          {renaming === variant.id ? (
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                const name = String(new FormData(e.currentTarget).get('name') ?? '').trim()
                if (name) rename.mutate({ id: variant.id, name })
              }}
            >
              <label htmlFor="design-name" className="sr-only">
                Design name
              </label>
              <input
                id="design-name"
                name="name"
                defaultValue={variant.name}
                maxLength={60}
                className={`${inputClass} w-56 py-1`}
              />
              <button type="submit" className={secondaryButtonClass}>
                Save name
              </button>
            </form>
          ) : (
            <button type="button" className={secondaryButtonClass} onClick={() => setRenaming(variant.id)}>
              Rename
            </button>
          )}
          {variants.data.length > 1 && (
            <button
              type="button"
              className={secondaryButtonClass}
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(`Delete "${variant.name}"? Its materials are lost.`)) remove.mutate(variant.id)
              }}
            >
              Delete this design
            </button>
          )}
        </div>
      )}

      {parts.length === 0 ? (
        <p className="rounded border border-slate-300 bg-white p-4 text-sm text-slate-700">
          Nothing to put materials on yet. Outline the parts of the house in step 3, then measure them in step 4.
        </p>
      ) : (
        <ul aria-label="Parts of the house" className="divide-y divide-slate-200 rounded border border-slate-300 bg-white">
          {parts.map((part) => {
            const a = byPart.get(part.key)
            const m = a ? materialById.get(a.material_id) : undefined
            return (
              <li key={part.key} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{part.name}</p>
                  <p className="text-xs text-slate-600">
                    {part.areaM2 == null
                      ? 'Not measured yet'
                      : part.lengthM != null && part.lengthM > 0
                        ? formatLength(part.lengthM, units)
                        : formatArea(part.areaM2, units)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {m ? (
                    <span className="flex items-center gap-2 text-sm text-slate-800">
                      <Swatch hex={a?.options.colour_hex ?? m.swatch_hex} />
                      {m.name}
                      {a?.options.colour_name && <span className="text-xs text-slate-600">{a.options.colour_name}</span>}
                    </span>
                  ) : (
                    <span className="text-sm text-slate-500">No material</span>
                  )}
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    aria-label={`${m ? 'Change' : 'Choose'} material for ${part.name}`}
                    onClick={() => setEditing(part.key)}
                  >
                    {m ? 'Change' : 'Choose'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {copiedSides.length > 0 && (
        <p className="text-sm text-slate-700">
          {copiedSides.map((s) => `${SIDE_NAMES[s.name] ?? s.name} is the same as ${SIDE_NAMES[s.copy_of ?? ''] ?? s.copy_of}`).join('; ')}
          , so it uses the same materials.
        </p>
      )}

      {editingPart && (
        <MaterialPicker
          key={editingPart.key}
          part={editingPart}
          materials={materials.data}
          current={byPart.get(editingPart.key)}
          sameLabelCount={parts.filter((p) => p.label === editingPart.label).length}
          busy={save.isPending}
          onApply={(m, o, all) => onApply(editingPart, m, o, all)}
          onRemove={() => save.mutate(withoutPart(current, editingPart))}
          onClose={() => setEditing(null)}
        />
      )}

      <ShoppingList data={quantities.data} loading={quantities.isPending && current.length > 0} />
    </section>
  )
}

function ShoppingList({ data, loading }: { data: Quantities | undefined; loading: boolean }) {
  if (loading) return <p className="text-sm text-slate-600">Working out the quantities…</p>
  if (!data || data.purchase_list.length === 0) {
    return (
      <p className="text-sm text-slate-600">
        The list of what to buy appears here once a part has a material.
      </p>
    )
  }
  const mains = data.lines.filter((l) => l.kind !== 'prep_labour')
  return (
    <section aria-label="What to buy" className="space-y-3">
      <h3 className="text-base font-semibold text-slate-900">What to buy</h3>
      <p className="text-xs text-slate-600">
        Includes the usual waste. Packs are rounded up once for the whole house, in the cheapest mix of sizes.
      </p>
      <div className="overflow-x-auto rounded border border-slate-300 bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-600">
              <th className="p-2 font-medium">Material</th>
              <th className="p-2 font-medium">You need</th>
              <th className="p-2 font-medium">Buy</th>
            </tr>
          </thead>
          <tbody>
            {data.purchase_list.map((row, i) => (
              <tr key={`${row.material.slug}-${row.colour_hex ?? ''}-${row.tile_size ?? ''}-${i}`} className="border-t border-slate-200">
                <td className="p-2">
                  <Swatch hex={row.colour_hex ?? row.material.swatch_hex} /> {row.material.name}
                  {row.colour_name && <span className="ml-1 text-xs text-slate-600">{row.colour_name}</span>}
                </td>
                <td className="p-2">{formatQty(row.required.qty, row.required.unit)}</td>
                <td className="p-2 font-medium text-slate-900">{row.purchase_text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data.warnings.length > 0 && (
        <ul className="space-y-1">
          {data.warnings.map((w, i) => (
            <li key={`${w.code}-${i}`} className="text-sm text-amber-900">
              {warningText(w)}
            </li>
          ))}
        </ul>
      )}

      <details className="rounded border border-slate-200 bg-white p-3">
        <summary className="cursor-pointer text-sm font-medium text-slate-800">How this was worked out</summary>
        <ul className="mt-2 space-y-2 text-xs text-slate-700">
          {mains.map((l) => (
            <li key={l.id}>
              <span className="font-medium">
                {l.side ? `${SIDE_NAMES[l.side] ?? l.side}: ` : ''}
                {labelInfo(l.label).name}
                {l.material ? `, ${l.material.name}` : ''}
                {l.copied_from ? ` (same as ${SIDE_NAMES[l.copied_from] ?? l.copied_from})` : ''}
              </span>
              <br />
              {l.working}
              {l.note && <span className="text-slate-500"> ({l.note})</span>}
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}
