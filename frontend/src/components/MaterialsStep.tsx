import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { CloudSun, ImageOff } from 'lucide-react'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'

import { getDesignGuidance } from '../api/guidance'
import { getMeasurements, getRegions } from '../api/geometry'
import { listImages } from '../api/images'
import {
  getAssignments,
  getQuantities,
  listMaterials,
  listVariants,
  putAssignments,
  type Assignment,
  type AssignmentOptions,
  type Material,
} from '../api/materials'
import type { Project } from '../api/projects'
import { errorCode } from '../lib/apiError'
import { labelInfo } from '../lib/geometry'
import { climateOption } from '../lib/guidance'
import {
  applyMaterial,
  materialsFor,
  partKey,
  SIDE_NAMES,
  shownColour,
  withoutPart,
  type Part,
} from '../lib/materials'
import { showErrorToast } from '../lib/toastError'
import { Badge, Button, EmptyState, Notice, SegmentedControl, Skeleton } from '../ui'
import { SplitWorkspace, useReportSaveState, useSelectedDesign, WorkspaceContext } from '../workspace'
import { DesignBar } from './materials/DesignBar'
import { GuidanceSummary } from './materials/GuidanceSummary'
import { MaterialsPhoto, type PartView } from './materials/MaterialsPhoto'
import { PartPicker } from './materials/PartPicker'
import { PartsList, type PartRow } from './materials/PartsList'
import { useDesignActions } from './materials/useDesignActions'
import { WhatToBuy } from './materials/WhatToBuy'

interface Picking {
  key: string
  /** A material to start on, when it was picked from a suggestion. */
  materialId?: string
}

function LoadingState() {
  return (
    <SplitWorkspace
      photo={<Skeleton className="aspect-[4/3] w-full" />}
      panel={
        <div className="space-y-3">
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      }
    />
  )
}

export function MaterialsStep({ project }: { project: Project }) {
  const queryClient = useQueryClient()
  const workspace = useContext(WorkspaceContext)
  const units = project.display_units

  const variants = useQuery({ queryKey: ['variants', project.id], queryFn: () => listVariants(project.id) })
  const materials = useQuery({ queryKey: ['materials'], queryFn: listMaterials })
  const measurements = useQuery({
    queryKey: ['measurements', project.id],
    queryFn: () => getMeasurements(project.id),
  })
  const images = useQuery({ queryKey: ['images', project.id], queryFn: () => listImages(project.id) })

  // The design in use is shared with the header's switcher.
  const { designs, design, designId, setDesignId } = useSelectedDesign(project.id)
  const actions = useDesignActions(project.id, designs, setDesignId)

  const [picking, setPicking] = useState<Picking | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [photoId, setPhotoId] = useState<string | null>(null)
  const started = useRef(false)
  const opener = useRef<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // A project starts with one design, so there is always something to put materials on.
  const { mutate: makeDesign } = actions.create
  useEffect(() => {
    if (variants.data && variants.data.length === 0 && !started.current) {
      started.current = true
      makeDesign({ name: 'Design 1' })
    }
  }, [variants.data, makeDesign])

  const assignments = useQuery({
    queryKey: ['assignments', designId],
    queryFn: () => getAssignments(designId as string),
    enabled: designId != null,
  })
  const quantities = useQuery({
    queryKey: ['quantities', designId, project.version],
    queryFn: () => getQuantities(designId as string),
    enabled: designId != null && assignments.isSuccess,
  })
  const current = useMemo(() => assignments.data?.assignments ?? [], [assignments.data])
  const hasMaterials = current.length > 0

  // What the rules say about the design: a failed or slow answer just means no advice on screen.
  const guidance = useQuery({
    queryKey: ['guidance', designId, project.version],
    queryFn: () => getDesignGuidance(designId as string),
    enabled: designId != null && assignments.isSuccess,
  })

  const save = useMutation({
    mutationFn: (next: Assignment[]) => putAssignments(designId as string, project.version, next),
    onSuccess: (result) => {
      queryClient.setQueryData(['assignments', designId], result)
      queryClient.setQueryData(['project', project.id], { ...project, version: result.project_version })
      void queryClient.invalidateQueries({ queryKey: ['quantities', designId] })
      void queryClient.invalidateQueries({ queryKey: ['guidance', designId] })
      void queryClient.invalidateQueries({ queryKey: ['variants', project.id] })
      setPicking(null)
    },
    onError: (e) => {
      showErrorToast(errorCode(e))
      void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
      void queryClient.invalidateQueries({ queryKey: ['assignments', designId] })
    },
  })
  useReportSaveState(save.isPending ? 'saving' : save.isError ? 'failed' : 'saved')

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

  // The photos and their outlines. A part is drawn on the photo it was outlined on.
  const usable = useMemo(() => (images.data ?? []).filter((i) => i.status !== 'rejected'), [images.data])
  const outlines = useQueries({
    queries: usable.map((i) => ({
      queryKey: ['regions-overlay', i.id, project.version],
      queryFn: () => getRegions(i.id),
    })),
  })
  const imageOfRegion = useMemo(() => {
    const map = new Map<string, string>()
    usable.forEach((image, n) => outlines[n]?.data?.regions.forEach((r) => map.set(r.id, image.id)))
    return map
  }, [usable, outlines])
  const image = usable.find((i) => i.id === photoId) ?? usable[0] ?? null
  const regions = image ? outlines[usable.indexOf(image)]?.data?.regions : undefined

  const byPart = useMemo(() => new Map(current.map((a) => [partKey(a), a])), [current])
  const materialById = useMemo(() => new Map((materials.data ?? []).map((m) => [m.id, m])), [materials.data])
  const guidanceByPart = useMemo(
    () => new Map((guidance.data?.parts ?? []).map((g) => [g.region_id ?? g.side_id ?? '', g])),
    [guidance.data],
  )

  const rows: PartRow[] = parts.map((part) => {
    const assignment = byPart.get(part.key)
    return {
      part,
      assignment,
      material: assignment ? materialById.get(assignment.material_id) : undefined,
      guidance: guidanceByPart.get(part.key),
    }
  })

  const partViews = useMemo(() => {
    const map = new Map<string, PartView>()
    for (const part of parts) {
      if (!part.regionId) continue
      const assignment = byPart.get(part.key)
      const material = assignment ? materialById.get(assignment.material_id) : undefined
      map.set(part.regionId, {
        key: part.key,
        name: part.name,
        label: part.label,
        colour: shownColour(assignment, material),
        materialName: material?.name ?? null,
      })
    }
    return map
  }, [parts, byPart, materialById])

  const pickingPart = picking ? parts.find((p) => p.key === picking.key) : undefined
  const copiedSides = (measurements.data?.sides ?? []).filter((s) => s.copy_of)

  function choose(key: string, materialId?: string) {
    const part = parts.find((p) => p.key === key)
    opener.current = key
    setPicking({ key, materialId })
    // the part is on one of the photos: show that one
    const onPhoto = part?.regionId ? imageOfRegion.get(part.regionId) : undefined
    if (onPhoto) setPhotoId(onPhoto)
  }

  // After a choice is made or the picker is closed, the keyboard returns to the button that opened it.
  const picked = pickingPart != null
  useEffect(() => {
    if (picked || !opener.current) return
    listRef.current?.querySelector<HTMLElement>(`[data-part-button="${opener.current}"]`)?.focus()
    opener.current = null
  }, [picked])

  function onApply(part: Part, material: Material, options: AssignmentOptions, all: boolean) {
    const targets = all ? parts.filter((p) => p.label === part.label) : [part]
    save.mutate(applyMaterial(current, targets, material, options))
  }

  if (variants.isPending || materials.isPending || measurements.isPending) return <LoadingState />
  if (variants.isError || materials.isError || measurements.isError) {
    return (
      <Notice
        tone="bad"
        role="alert"
        title="The materials could not be loaded"
        action={
          <Button
            size="sm"
            onClick={() => {
              void variants.refetch()
              void materials.refetch()
              void measurements.refetch()
            }}
          >
            Try again
          </Button>
        }
      >
        Try again in a moment.
      </Notice>
    )
  }

  const climate = guidance.data ? climateOption(guidance.data.climate) : null

  const photo = image ? (
    <div className="space-y-3">
      {usable.length > 1 && (
        <SegmentedControl
          label="Photo shown"
          size="sm"
          value={image.id}
          onChange={setPhotoId}
          options={usable.map((i) => ({ value: i.id, label: (i.side && SIDE_NAMES[i.side]) || i.filename }))}
        />
      )}
      <MaterialsPhoto
        image={image}
        regions={regions}
        parts={partViews}
        hovered={hovered}
        selected={picking?.key ?? null}
        onHover={setHovered}
        onSelect={(key) => choose(key)}
      />
      <p className="text-small text-ink-soft">
        Coloured parts have a material; dashed parts do not have one yet. Point at a part to see its name, or click it to
        choose.
      </p>
    </div>
  ) : images.isPending ? (
    <Skeleton className="aspect-[4/3] w-full" />
  ) : (
    <EmptyState as="h3" icon={<ImageOff />} title="No photo to show yet">
      Add a photo in step 2 to see your colours on the house.
    </EmptyState>
  )

  const panel = pickingPart ? (
    <PartPicker
      key={pickingPart.key}
      project={project}
      part={pickingPart}
      materials={materials.data}
      current={byPart.get(pickingPart.key)}
      initialMaterialId={picking?.materialId}
      assignedGuidance={guidanceByPart.get(pickingPart.key)?.assigned}
      sameLabelCount={parts.filter((p) => p.label === pickingPart.label).length}
      busy={save.isPending}
      onChooseClimate={workspace ? () => workspace.goToStep('details') : undefined}
      onApply={(m, o, all) => onApply(pickingPart, m, o, all)}
      onRemove={() => save.mutate(withoutPart(current, pickingPart))}
      onClose={() => setPicking(null)}
    />
  ) : (
    <div ref={listRef} className="space-y-4">
      {variants.data.length > 0 && designs && (
        <DesignBar designs={designs} design={design} onSelect={setDesignId} actions={actions} />
      )}
      {variants.data.length > 0 && (
        <p className="-mt-2 text-small text-ink-soft">
          A design is one set of material choices for the house. Copy it to try another and compare what they cost.
        </p>
      )}

      <GuidanceSummary
        guidance={guidance.data}
        hasMaterials={hasMaterials}
        quantityWarnings={quantities.data?.warnings ?? []}
        onChooseClimate={workspace ? () => workspace.goToStep('details') : undefined}
      />

      <section aria-label="Parts" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-heading text-ink">Parts of the house</h3>
          {climate && guidance.data?.climate_chosen && (
            <Badge tone="brand" icon={<CloudSun aria-hidden="true" />}>
              {climate.name}
            </Badge>
          )}
        </div>
        {parts.length === 0 ? (
          <p className="rounded-card border border-line bg-surface p-4 text-body text-ink-soft">
            Nothing to put materials on yet. First use Outline the parts, then Measure.
          </p>
        ) : (
          <PartsList rows={rows} units={units} hovered={hovered} onHover={setHovered} onChoose={choose} />
        )}
      </section>

      {copiedSides.length > 0 && (
        <p className="text-small text-ink-soft">
          {copiedSides
            .map((s) => `${SIDE_NAMES[s.name] ?? s.name} is the same as ${SIDE_NAMES[s.copy_of ?? ''] ?? s.copy_of}`)
            .join('; ')}
          , so it uses the same materials.
        </p>
      )}

      <WhatToBuy data={quantities.data} loading={quantities.isPending && hasMaterials} />
    </div>
  )

  return (
    <section aria-label="Choose materials">
      <SplitWorkspace photo={photo} panel={panel} photoLabel="House photo" panelLabel="Parts and materials" />
    </section>
  )
}
