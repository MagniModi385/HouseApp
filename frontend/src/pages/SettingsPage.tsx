import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { getAdminSettings, saveAdminSettings, type AdminSettings } from '../api/admin'
import { FormField, inputClass, primaryButtonClass } from '../components/FormField'
import { errorCode } from '../lib/apiError'
import { showErrorToast } from '../lib/toastError'

function SettingsForm({ settings }: { settings: AdminSettings }) {
  const queryClient = useQueryClient()
  const [budget, setBudget] = useState(String(settings.values.ai_daily_budget_usd))
  const [quota, setQuota] = useState(String(settings.values.ai_user_daily_quota))
  const [concurrent, setConcurrent] = useState(String(settings.values.ai_max_concurrent_per_user))
  const [enabled, setEnabled] = useState(settings.values.ai_enabled)
  const [refuseOther, setRefuseOther] = useState(settings.values.reject_other_buildings)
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
    onError: (error) => showErrorToast(errorCode(error)),
  })

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSaved(false)
    save.mutate()
  }

  return (
    <form onSubmit={onSubmit} className="max-w-md space-y-4">
      <FormField
        id="budget"
        label="Daily AI budget, all users (US dollars)"
        hint={`Default ${settings.defaults.ai_daily_budget_usd}. AI checks stop at this limit.`}
      >
        <input
          id="budget"
          type="number"
          min={0}
          step="0.5"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
          className={inputClass}
        />
      </FormField>
      <FormField
        id="quota"
        label="AI calls per user per day"
        hint={`Default ${settings.defaults.ai_user_daily_quota}.`}
      >
        <input
          id="quota"
          type="number"
          min={0}
          step="1"
          value={quota}
          onChange={(e) => setQuota(e.target.value)}
          className={inputClass}
        />
      </FormField>
      <FormField
        id="concurrent"
        label="AI jobs one user can run at the same time"
        hint={`Default ${settings.defaults.ai_max_concurrent_per_user}.`}
      >
        <input
          id="concurrent"
          type="number"
          min={0}
          step="1"
          value={concurrent}
          onChange={(e) => setConcurrent(e.target.value)}
          className={inputClass}
        />
      </FormField>
      <div className="flex items-center gap-2">
        <input
          id="enabled"
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="h-4 w-4"
        />
        <label htmlFor="enabled" className="text-sm font-medium text-slate-800">
          AI features are switched on
        </label>
      </div>
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <input
            id="refuse-other"
            type="checkbox"
            checked={refuseOther}
            onChange={(e) => setRefuseOther(e.target.checked)}
            className="h-4 w-4"
          />
          <label htmlFor="refuse-other" className="text-sm font-medium text-slate-800">
            Refuse buildings the check cannot call a house (temple, school, factory)
          </label>
        </div>
        <p className="text-xs text-slate-600">
          Switch this off if the check turns away real houses it cannot name.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" className={primaryButtonClass} disabled={save.isPending}>
          Save settings
        </button>
        {saved && (
          <span role="status" className="text-sm text-green-800">
            Saved. Changes apply within 30 seconds.
          </span>
        )}
      </div>
    </form>
  )
}

export function SettingsPage() {
  const settings = useQuery({ queryKey: ['admin-settings'], queryFn: getAdminSettings })

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {settings.isPending && <p className="text-slate-600">Loading…</p>}
      {settings.isError && (
        <p role="alert" className="text-red-700">
          The settings could not be loaded.
        </p>
      )}
      {settings.data && <SettingsForm settings={settings.data} />}
    </section>
  )
}
