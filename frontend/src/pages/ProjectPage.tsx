import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'

import {
  getProject,
  updateProject,
  type DisplayUnits,
  type Project,
  type SurfaceCondition,
} from '../api/projects'
import { FormField, inputClass, primaryButtonClass } from '../components/FormField'
import { EstimateStep } from '../components/EstimateStep'
import { GeometryEditor } from '../components/GeometryEditor'
import { MaterialsStep } from '../components/MaterialsStep'
import { PreviewStep } from '../components/PreviewStep'
import { ReportStep } from '../components/ReportStep'
import { UploadStep } from '../components/UploadStep'
import { errorCode } from '../lib/apiError'
import { showErrorToast } from '../lib/toastError'

// The steps of the wizard (plan section 3). Later steps arrive in later phases.
const STEPS = [
  { id: 'details', label: 'Project details', ready: true },
  { id: 'upload', label: 'Upload photos', ready: true },
  { id: 'regions', label: 'Outline the parts', ready: true },
  { id: 'measure', label: 'Measure', ready: true },
  { id: 'materials', label: 'Choose materials', ready: true },
  { id: 'preview', label: 'Preview', ready: true },
  { id: 'estimate', label: 'Estimate', ready: true },
  { id: 'report', label: 'Report', ready: true },
]

const SURFACES: { value: SurfaceCondition; label: string }[] = [
  { value: 'new_plaster', label: 'New plaster, not painted yet' },
  { value: 'painted_good', label: 'Painted, in good condition' },
  { value: 'painted_peeling', label: 'Painted, peeling' },
  { value: 'bare_brick', label: 'Bare brick (needs plastering first)' },
]

const UNITS: { value: DisplayUnits; label: string }[] = [
  { value: 'imperial', label: 'Square feet and feet' },
  { value: 'metric', label: 'Square metres and metres' },
]

function DetailsForm({ project }: { project: Project }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(project.name)
  const [storeys, setStoreys] = useState(project.storeys)
  const [surface, setSurface] = useState<SurfaceCondition>(project.surface_condition)
  const [units, setUnits] = useState<DisplayUnits>(project.display_units)
  const [saved, setSaved] = useState(false)

  const save = useMutation({
    mutationFn: () =>
      updateProject(project.id, project.version, {
        name: name.trim(),
        storeys,
        surface_condition: surface,
        display_units: units,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['project', project.id], updated)
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      setSaved(true)
    },
    onError: (error) => {
      showErrorToast(errorCode(error))
      // Someone changed it elsewhere: load the latest so the next save works.
      void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
    },
  })

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSaved(false)
    if (name.trim()) save.mutate()
  }

  return (
    <form onSubmit={onSubmit} className="max-w-md space-y-4">
      <FormField id="project-name" label="Project name">
        <input
          id="project-name"
          required
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </FormField>
      <FormField id="storeys" label="Number of storeys" hint="Used for scaffolding in the estimate.">
        <select
          id="storeys"
          value={storeys}
          onChange={(e) => setStoreys(Number(e.target.value))}
          className={inputClass}
        >
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </FormField>
      <FormField
        id="surface"
        label="Wall condition today"
        hint="Decides the preparation work in the estimate."
      >
        <select
          id="surface"
          value={surface}
          onChange={(e) => setSurface(e.target.value as SurfaceCondition)}
          className={inputClass}
        >
          {SURFACES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </FormField>
      <FormField id="units" label="Show areas in">
        <select
          id="units"
          value={units}
          onChange={(e) => setUnits(e.target.value as DisplayUnits)}
          className={inputClass}
        >
          {UNITS.map((u) => (
            <option key={u.value} value={u.value}>
              {u.label}
            </option>
          ))}
        </select>
      </FormField>
      <div className="flex items-center gap-3">
        <button type="submit" className={primaryButtonClass} disabled={save.isPending}>
          Save
        </button>
        {saved && (
          <span role="status" className="text-sm text-green-800">
            Saved
          </span>
        )}
      </div>
    </form>
  )
}

export function ProjectPage() {
  const { projectId = '' } = useParams()
  const [step, setStep] = useState('details')
  const project = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => getProject(projectId),
  })

  if (project.isPending) return <p className="text-slate-600">Loading…</p>
  if (project.isError || !project.data) {
    return (
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">Project not found</h1>
        <p className="text-slate-600">It may have been deleted.</p>
        <Link className="text-blue-700 underline" to="/">
          Back to your projects
        </Link>
      </section>
    )
  }

  return (
    <section className="space-y-6">
      <div>
        <Link className="text-sm text-blue-700 underline" to="/">
          All projects
        </Link>
        <h1 className="text-2xl font-semibold">{project.data.name}</h1>
      </div>

      <ol aria-label="Steps" className="flex flex-wrap gap-2">
        {STEPS.map((item, index) => (
          <li key={item.id}>
            <button
              type="button"
              disabled={!item.ready}
              onClick={() => setStep(item.id)}
              aria-current={step === item.id ? 'step' : undefined}
              className={
                !item.ready
                  ? 'cursor-not-allowed rounded border border-slate-300 bg-slate-100 px-3 py-1.5 text-sm text-slate-500'
                  : step === item.id
                    ? 'rounded bg-blue-700 px-3 py-1.5 text-sm text-white'
                    : 'rounded border border-blue-700 bg-white px-3 py-1.5 text-sm text-blue-800 hover:bg-blue-50'
              }
            >
              {index + 1}. {item.label}
            </button>
          </li>
        ))}
      </ol>

      {step === 'upload' ? (
        <UploadStep projectId={project.data.id} />
      ) : step === 'regions' || step === 'measure' ? (
        <GeometryEditor key={step} project={project.data} mode={step} />
      ) : step === 'materials' ? (
        <MaterialsStep project={project.data} />
      ) : step === 'preview' ? (
        <PreviewStep project={project.data} />
      ) : step === 'estimate' ? (
        <EstimateStep project={project.data} />
      ) : step === 'report' ? (
        <ReportStep project={project.data} />
      ) : (
        <DetailsForm key={`${project.data.id}-${project.data.version}`} project={project.data} />
      )}
    </section>
  )
}
