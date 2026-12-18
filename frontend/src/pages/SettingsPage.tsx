import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { getAdminSettings, saveAdminSettings, type AdminSettings } from '../api/admin'
import { getErrorCopy } from '../i18n/errors'
import { errorCode } from '../lib/apiError'
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  Notice,
  PageHeader,
  SaveState,
  Skeleton,
  Switch,
} from '../ui'

/** A limit must be a number, 0 or more. A whole number where the setting counts things. */
function problemWith(text: string, whole: boolean): string | undefined {
  const value = Number(text)
  if (text.trim() === '' || !Number.isFinite(value) || value < 0) return 'Enter a number that is 0 or more.'
  if (whole && !Number.isInteger(value)) return 'Enter a whole number.'
  return undefined
}

function SettingsForm({ settings }: { settings: AdminSettings }) {
  const queryClient = useQueryClient()
  const { values, defaults } = settings
  const [budget, setBudget] = useState(String(values.ai_daily_budget_usd))
  const [quota, setQuota] = useState(String(values.ai_user_daily_quota))
  const [concurrent, setConcurrent] = useState(String(values.ai_max_concurrent_per_user))
  const [enabled, setEnabled] = useState(values.ai_enabled)
  const [refuseOther, setRefuseOther] = useState(values.reject_other_buildings)
  const [saved, setSaved] = useState(false)

  const save = useMutation({
    mutationFn: () =>
      saveAdminSettings({
        ai_daily_budget_usd: Number(budget),
        ai_user_daily_quota: Number(quota),
        ai_max_concurrent_per_user: Number(concurrent),
        ai_enabled: enabled,
        reject_other_buildings: refuseOther,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin-settings'], updated)
      setSaved(true)
    },
  })

  const errors = {
    budget: problemWith(budget, false),
    quota: problemWith(quota, true),
    concurrent: problemWith(concurrent, true),
  }
  const hasError = Object.values(errors).some(Boolean)
  const dirty =
    Number(budget) !== values.ai_daily_budget_usd ||
    Number(quota) !== values.ai_user_daily_quota ||
    Number(concurrent) !== values.ai_max_concurrent_per_user ||
    enabled !== values.ai_enabled ||
    refuseOther !== values.reject_other_buildings
  const failure = save.isError ? getErrorCopy(errorCode(save.error)) : null

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (hasError) return
    setSaved(false)
    save.mutate()
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <Card>
        <CardHeader
          as="h2"
          title="AI checks"
          description="The automatic photo check and the other AI helpers: when they run and how much they may spend."
        />
        <CardBody className="space-y-6">
          <Switch
            label="AI features are switched on"
            description="Switch this off to stop every automatic check for everyone. People can still draw, measure and preview by hand."
            checked={enabled}
            onCheckedChange={setEnabled}
          />
          <div className="grid gap-x-6 gap-y-5 border-t border-line pt-6 sm:grid-cols-2">
            <Field
              label="Daily AI budget, all users (US dollars)"
              hint={`Default ${defaults.ai_daily_budget_usd}. AI checks stop at this limit.`}
              error={errors.budget}
            >
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                step="0.5"
                prefix="$"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </Field>
            <Field
              label="AI calls per user per day"
              hint={`Default ${defaults.ai_user_daily_quota}. One person cannot use more than this in a day.`}
              error={errors.quota}
            >
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                step="1"
                value={quota}
                onChange={(e) => setQuota(e.target.value)}
              />
            </Field>
            <Field
              label="AI jobs one user can run at the same time"
              hint={`Default ${defaults.ai_max_concurrent_per_user}. Keeps one person from filling the queue.`}
              error={errors.concurrent}
            >
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                step="1"
                value={concurrent}
                onChange={(e) => setConcurrent(e.target.value)}
              />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          as="h2"
          title="Photo rules"
          description="What the photo check does with pictures that are not an ordinary house."
        />
        <CardBody>
          <Switch
            label="Refuse buildings the check cannot call a house (temple, school, factory)"
            description="Switch this off if the check turns away real houses it cannot name."
            checked={refuseOther}
            onCheckedChange={setRefuseOther}
          />
        </CardBody>
      </Card>

      {failure && (
        <Notice tone="bad" role="alert" title="The settings could not be saved">
          {failure.message} {failure.fix}
        </Notice>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-card border border-line bg-surface px-4 py-3 sm:px-6">
        <div className="min-h-6">
          {saved && !dirty ? (
            <p role="status" className="inline-flex items-center gap-2 text-small font-medium text-ok">
              <CircleCheck aria-hidden="true" className="size-4" />
              Saved. Changes apply within 30 seconds.
            </p>
          ) : save.isPending ? (
            <SaveState state="saving" />
          ) : dirty ? (
            <SaveState state="unsaved" />
          ) : (
            <span className="text-small text-ink-soft">No changes to save.</span>
          )}
        </div>
        <Button type="submit" variant="primary" loading={save.isPending} disabled={!dirty || hasError}>
          Save settings
        </Button>
      </div>
    </form>
  )
}

function SettingsSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-72 w-full rounded-card" />
      <Skeleton className="h-32 w-full rounded-card" />
    </div>
  )
}

export function SettingsPage() {
  const settings = useQuery({ queryKey: ['admin-settings'], queryFn: getAdminSettings })

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Settings"
        description="Limits and rules for the whole app. They apply to every person who uses it."
      />
      {settings.isPending && <SettingsSkeleton />}
      {settings.isError && (
        <Notice
          tone="bad"
          role="alert"
          title="The settings could not be loaded"
          action={
            <Button size="sm" loading={settings.isFetching} onClick={() => void settings.refetch()}>
              Try again
            </Button>
          }
        >
          Check your connection and try again in a moment.
        </Notice>
      )}
      {settings.data && <SettingsForm settings={settings.data} />}
    </div>
  )
}
