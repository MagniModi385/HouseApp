import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, Undo2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { updateProject, type Climate, type DisplayUnits, type Project, type SurfaceCondition } from '../api/projects'
import { errorCode } from '../lib/apiError'
import { CLIMATES, climateOption } from '../lib/guidance'
import { showErrorToast } from '../lib/toastError'
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  SegmentedControl,
  Select,
} from '../ui'
import {
  changeUnits,
  sameForm,
  toChanges,
  toForm,
  validate,
  type DetailsForm,
  type ScaffoldingMode,
} from './detailsForm'
import { useReportSaveState } from './useSaveState'

const SURFACES: { value: SurfaceCondition; label: string }[] = [
  { value: 'new_plaster', label: 'New plaster, not painted yet' },
  { value: 'painted_good', label: 'Painted, in good condition' },
  { value: 'painted_peeling', label: 'Painted, peeling' },
  { value: 'bare_brick', label: 'Bare brick (needs plastering first)' },
]

const UNITS: { value: DisplayUnits; label: string }[] = [
  { value: 'imperial', label: 'Square feet' },
  { value: 'metric', label: 'Square metres' },
]

const SCAFFOLDING: { value: ScaffoldingMode; label: string }[] = [
  { value: 'none', label: 'Not needed' },
  { value: 'per_m2', label: 'By area' },
  { value: 'lump_sum', label: 'Fixed amount' },
]

const RATE_COPY: Record<Exclude<ScaffoldingMode, 'none'>, (units: DisplayUnits) => { label: string; hint: string }> = {
  per_m2: (units) => ({
    label: units === 'imperial' ? 'Scaffolding rate per square foot' : 'Scaffolding rate per square metre',
    hint: 'Charged on the wall area above the ground floor.',
  }),
  lump_sum: () => ({
    label: 'Scaffolding amount per storey and side',
    hint: 'Multiplied by the number of storeys and the sides of the house you are working on.',
  }),
}

export function DetailsStep({ project }: { project: Project }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<DetailsForm>(() => toForm(project))
  const [seen, setSeen] = useState(project)
  const [saved, setSaved] = useState(false)
  const [showErrors, setShowErrors] = useState(false)

  // The project came back from the server (after a save, or because it changed elsewhere):
  // take its values, unless there are edits that are not saved yet.
  if (seen !== project) {
    setSeen(project)
    if (sameForm(form, toForm(seen))) setForm(toForm(project))
  }

  const dirty = !sameForm(form, toForm(project))
  const errors = validate(form)
  const invalid = Object.keys(errors).length > 0

  const save = useMutation({
    mutationFn: () => updateProject(project.id, project.version, toChanges(form, project)),
    onSuccess: (updated) => {
      queryClient.setQueryData(['project', project.id], updated)
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      // The number of storeys changes which wall sizes look unusual.
      void queryClient.invalidateQueries({ queryKey: ['measurements', project.id] })
      setSaved(true)
    },
    onError: (error) => {
      showErrorToast(errorCode(error))
      // Someone changed it elsewhere: load the latest so the next save works.
      void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
    },
  })

  useReportSaveState(
    save.isPending ? 'saving' : save.isError && dirty ? 'failed' : dirty ? 'unsaved' : 'saved',
  )

  function edit(changes: Partial<DetailsForm>) {
    setSaved(false)
    save.reset()
    setForm((current) => ({ ...current, ...changes }))
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSaved(false)
    setShowErrors(true)
    if (!invalid) save.mutate()
  }

  const shown = showErrors ? errors : {}
  const rate = form.scaffoldingMode === 'none' ? null : RATE_COPY[form.scaffoldingMode](form.units)

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader as="h3" title="Building" description="The basics of the house." />
          <CardBody className="space-y-4">
            <Field label="Project name" error={shown.name}>
              <Input
                required
                maxLength={120}
                value={form.name}
                onChange={(e) => edit({ name: e.target.value })}
              />
            </Field>
            <Field label="Number of storeys" hint="Used for scaffolding in the estimate and for the material advice.">
              <Select
                value={form.storeys}
                onChange={(e) => edit({ storeys: Number(e.target.value) })}
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Climate"
              hint={
                form.climate === 'none'
                  ? 'Choose the one that worries you most: the material advice is sharper when it knows.'
                  : climateOption(form.climate).about
              }
            >
              <Select value={form.climate} onChange={(e) => edit({ climate: e.target.value as Climate })}>
                {CLIMATES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          </CardBody>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader as="h3" title="Wall condition" description="What the walls look like today." />
            <CardBody>
              <Field label="Wall condition today" hint="Decides the preparation work in the estimate.">
                <Select
                  value={form.surface}
                  onChange={(e) => edit({ surface: e.target.value as SurfaceCondition })}
                >
                  {SURFACES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader as="h3" title="Display units" description="How areas are shown. The other unit is always shown beside it." />
            <CardBody>
              <SegmentedControl
                label="Show areas in"
                options={UNITS}
                value={form.units}
                onChange={(units) => {
                  setSaved(false)
                  save.reset()
                  setForm((current) => changeUnits(current, units))
                }}
              />
            </CardBody>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader
          as="h3"
          title="Costs"
          description="These shape the estimate. The usual values are filled in; change them if you know better."
        />
        <CardBody className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Contingency" hint="A buffer for things that cost more than planned." error={shown.contingency}>
              <Input
                inputMode="decimal"
                suffix="%"
                value={form.contingency}
                onChange={(e) => edit({ contingency: e.target.value })}
              />
            </Field>
            <Field label="GST on materials" hint="Tax on paint, tiles and other materials." error={shown.taxMaterial}>
              <Input
                inputMode="decimal"
                suffix="%"
                value={form.taxMaterial}
                onChange={(e) => edit({ taxMaterial: e.target.value })}
              />
            </Field>
            <Field label="GST on labour" hint="Tax on the painter's and mason's work." error={shown.taxLabour}>
              <Input
                inputMode="decimal"
                suffix="%"
                value={form.taxLabour}
                onChange={(e) => edit({ taxLabour: e.target.value })}
              />
            </Field>
          </div>

          <div className="grid items-start gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-label font-medium text-ink">Scaffolding</p>
              <SegmentedControl
                label="Scaffolding"
                options={SCAFFOLDING}
                value={form.scaffoldingMode}
                onChange={(scaffoldingMode) => edit({ scaffoldingMode })}
              />
              <p className="text-small text-ink-soft">
                Needed for the upper floors. Leave it off if you have it already.
              </p>
            </div>
            {rate && (
              <Field label={rate.label} hint={rate.hint} error={shown.scaffoldingRate}>
                <Input
                  inputMode="decimal"
                  prefix="₹"
                  value={form.scaffoldingRate}
                  onChange={(e) => edit({ scaffoldingRate: e.target.value })}
                />
              </Field>
            )}
          </div>
        </CardBody>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={save.isPending}>
          Save
        </Button>
        {dirty && !save.isPending && (
          <Button
            variant="ghost"
            icon={<Undo2 className="size-4" />}
            onClick={() => {
              setForm(toForm(project))
              setShowErrors(false)
              save.reset()
            }}
          >
            Discard changes
          </Button>
        )}
        {saved && !dirty && (
          <span role="status" className="inline-flex items-center gap-1.5 text-body font-medium text-ok">
            <Check aria-hidden="true" className="size-4" />
            Saved
          </span>
        )}
      </div>
    </form>
  )
}
