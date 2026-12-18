import type { CostLine } from '../../api/estimates'
import { M2_TO_SQFT } from '../../lib/geometry'
import { categoryName } from '../../lib/materials'
import { shareOf } from '../../lib/money'

/** The name of a part of the cost: a material category, or the two that are not materials. */
export function costCategoryName(category: string): string {
  if (category === 'preparation') return 'Preparation'
  if (category === 'scaffolding') return 'Scaffolding'
  if (category === 'accessory') return 'Helper materials'
  const known = categoryName(category)
  // a category the app has no name for must not show as a code
  return known === category ? category.charAt(0).toUpperCase() + category.slice(1).replace(/_/g, ' ') : known
}

// One solid colour per kind of cost, the same in every design, so "Paint" is the same blue on the
// bars and on the section below. These are data colours, not brand colours.
const FIXED_COLOURS: Record<string, string> = {
  paint: '#2F6DB5',
  texture: '#7E57C2',
  stone_cladding: '#8D6E4A',
  tiles: '#1F8A7A',
  panels: '#C2631C',
  glass_railing: '#2B93B8',
  metal_railing: '#5F6B7A',
  preparation: '#A07C00',
  scaffolding: '#B8446B',
  accessory: '#4C8B3F',
}
const SPARE_COLOURS = ['#3F7D3A', '#A0522D', '#6A5ACD', '#2E8B8B']

/** The colour of a category. A category without its own colour takes a spare one, by its place among `all`. */
export function categoryColour(category: string, all: string[] = []): string {
  const fixed = FIXED_COLOURS[category]
  if (fixed) return fixed
  const unknown = all.filter((c) => !FIXED_COLOURS[c])
  const index = Math.max(0, unknown.indexOf(category))
  return SPARE_COLOURS[index % SPARE_COLOURS.length]
}

export const KIND_LABEL: Record<CostLine['kind'], string> = {
  material: 'Material',
  labour: 'Labour',
  preparation: 'Preparation',
  scaffolding: 'Scaffolding',
}

const KIND_ORDER: CostLine['kind'][] = ['material', 'labour', 'preparation', 'scaffolding']

export interface CategoryGroup {
  category: string
  name: string
  colour: string
  amount: number
  /** 0 to 100, of all the lines together (before extras and GST). */
  share: number
  lines: CostLine[]
}

/** The lines grouped by what they are for, the biggest part first; within a group materials come before labour. */
export function groupByCategory(lines: CostLine[]): CategoryGroup[] {
  const categories = [...new Set(lines.map((l) => l.category))]
  const total = lines.reduce((n, l) => n + l.amount_minor, 0)
  return categories
    .map((category) => {
      const own = lines
        .filter((l) => l.category === category)
        .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
      const amount = own.reduce((n, l) => n + l.amount_minor, 0)
      return {
        category,
        name: costCategoryName(category),
        colour: categoryColour(category, categories),
        amount,
        share: shareOf(amount, total),
        lines: own,
      }
    })
    .sort((a, b) => b.amount - a.amount)
}

/** The area the work covers, in m²: the labour lines that are priced per square metre. 0 when there are none. */
export function finishedAreaM2(lines: CostLine[]): number {
  return lines
    .filter((l) => l.kind === 'labour' && l.unit === 'm²' && l.qty != null)
    .reduce((n, l) => n + (l.qty ?? 0), 0)
}

/** Cost per square foot and per square metre, in paise. null when the area is not known. */
export function costPerArea(totalMinor: number, areaM2: number): { sqft: number; m2: number; areaSqft: number } | null {
  if (!(areaM2 > 0)) return null
  const areaSqft = areaM2 * M2_TO_SQFT
  return { sqft: totalMinor / areaSqft, m2: totalMinor / areaM2, areaSqft }
}

/** The index of the cheapest total, or null when there is nothing to compare or the lowest is tied. */
export function cheapestIndex(totals: number[]): number | null {
  if (totals.length < 2) return null
  const lowest = Math.min(...totals)
  const at = totals.flatMap((t, i) => (t === lowest ? [i] : []))
  return at.length === 1 ? at[0] : null
}
