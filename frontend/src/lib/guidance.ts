import type { DesignWarning, GuidanceWarning, MaterialGuidance, Severity, Verdict } from '../api/guidance'
import type { Climate } from '../api/projects'

export interface ClimateOption {
  value: Climate
  /** How it is called on screen. */
  name: string
  /** One plain sentence about it. The advice screens get the same sentence from the server. */
  about: string
}

/** The project's climate, in plain words. Same names and sentences as the server's rules file. */
export const CLIMATES: ClimateOption[] = [
  { value: 'none', name: 'Not chosen', about: 'The advice is general. Choose a climate for sharper notes.' },
  { value: 'coastal', name: 'Near the sea', about: 'Salty air, damp and strong sun.' },
  { value: 'heavy_rain', name: 'Heavy rain', about: 'Long wet seasons: damp walls, moss and mould.' },
  { value: 'hot_dry', name: 'Hot and dry', about: 'Strong sun, dust and big swings between day and night.' },
  { value: 'cold', name: 'Cold', about: 'Winter frost. Water that freezes inside a surface can crack it.' },
]

export const climateOption = (climate: Climate | undefined): ClimateOption =>
  CLIMATES.find((c) => c.value === climate) ?? CLIMATES[0]

/** Shown when a project's climate is not chosen. */
export const CHOOSE_CLIMATE_NUDGE = 'Choose your climate for better advice'

export type VerdictTone = 'ok' | 'warn' | 'bad'

/** Green, amber, red; the words always go with the colour. */
export const verdictTone = (verdict: Verdict): VerdictTone =>
  verdict === 'good' ? 'ok' : verdict === 'ok' ? 'warn' : 'bad'

const FALLBACK_LABELS: Record<Verdict, string> = {
  good: 'Good choice',
  ok: 'Fine, with care',
  caution: 'Think twice',
}

/** The server's wording for a verdict, with ours when it is missing. */
export const verdictLabel = (verdict: Verdict, label?: string | null): string =>
  label || FALLBACK_LABELS[verdict]

/** What to say in a few words about a warning's weight. */
export const severityLabel = (severity: Severity): string =>
  severity === 'caution' ? 'Think twice' : 'Look after'

/**
 * One sentence on a material card: the strongest warning for one to think twice about, otherwise
 * the first thing in its favour, otherwise the first thing against it.
 */
export function oneLineReason(material: Pick<MaterialGuidance, 'verdict' | 'pros' | 'cons' | 'warnings'>): string | null {
  if (material.verdict === 'caution') {
    const warning = material.warnings.find((w) => w.severity === 'caution') ?? material.warnings[0]
    return warning?.message ?? material.cons[0] ?? material.pros[0] ?? null
  }
  return material.pros[0] ?? material.warnings[0]?.message ?? material.cons[0] ?? null
}

export interface WarningCounts {
  caution: number
  note: number
  total: number
}

export function countWarnings(warnings: readonly Pick<GuidanceWarning, 'severity'>[]): WarningCounts {
  const caution = warnings.filter((w) => w.severity === 'caution').length
  return { caution, note: warnings.length - caution, total: warnings.length }
}

/** The ones to think twice about first; each group keeps the server's order (part by part). */
export const sortBySeverity = <T extends Pick<GuidanceWarning, 'severity'>>(warnings: readonly T[]): T[] => [
  ...warnings.filter((w) => w.severity === 'caution'),
  ...warnings.filter((w) => w.severity !== 'caution'),
]

const sameName = (a: string | undefined | null, b: string | undefined | null) =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()

/**
 * The quantities answer repeats two warnings the guidance also gives (a heavy material on a
 * balcony or parapet, tiles on a parapet). Where the "What to buy" card already shows one, leave
 * it out of the guidance list: same code, same material. The same material on two parts is still
 * listed once per part by the guidance, so both go.
 */
export function withoutRepeats<T extends Pick<DesignWarning, 'code' | 'material'>>(
  guidance: readonly T[],
  quantityWarnings: readonly { code: string; material?: string }[],
): T[] {
  return guidance.filter(
    (g) => !quantityWarnings.some((q) => q.code === g.code && sameName(q.material, g.material)),
  )
}

/** "1 thing to think twice about, 2 to look after" for the summary line. */
export function summaryText({ caution, note }: WarningCounts): string {
  const parts: string[] = []
  if (caution > 0) parts.push(`${caution} to think twice about`)
  if (note > 0) parts.push(`${note} to look after`)
  return parts.join(', ')
}
