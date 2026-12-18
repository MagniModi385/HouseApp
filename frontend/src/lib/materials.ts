import type { Assignment, Material } from '../api/materials'

export const CATEGORY_NAMES: Record<string, string> = {
  paint: 'Paint',
  texture: 'Texture finish',
  stone_cladding: 'Stone cladding',
  tiles: 'Tiles',
  panels: 'Panels',
  glass_railing: 'Glass railing',
  metal_railing: 'Metal railing',
}

/** How the sides of the house are called on screen. */
export const SIDE_NAMES: Record<string, string> = { front: 'Front', left: 'Left side', right: 'Right side', rear: 'Back' }

export const categoryName = (category: string) => CATEGORY_NAMES[category] ?? category

/** What the quantities screen says about each warning code (plan appendix A). */
export const QUANTITY_WARNINGS: Record<string, string> = {
  BARE_BRICK_NEEDS_PLASTER:
    'Bare brick needs plastering first. Plastering is not included in this estimate.',
  HEAVY_MATERIAL_CHECK_STRUCTURE:
    'is heavy for a balcony or parapet. Check with a structural engineer before using it.',
  TILES_ON_PARAPET_WATERPROOFING:
    'on a parapet needs waterproofing under it, especially on the top edge.',
  REGION_NOT_MEASURED: 'A part has no scale yet, so it is left out of the list. Measure its wall first.',
  REGION_NOT_ON_A_WALL: 'A part is not on any wall, so it is left out of the list.',
  SIDE_NOT_MANUAL: 'A side has a material but no typed-in size, so it is left out of the list.',
  ACCESSORY_MISSING: 'A helper material (primer, adhesive or grout) is missing from the catalogue.',
  OPTION_INVALID: 'One of the choices (colour, coats or tile size) could not be used.',
  MATERIAL_INCOMPLETE: 'A material in the catalogue is missing information, so it is left out.',
}

export function warningText(w: { code: string; material?: string }): string {
  const text = QUANTITY_WARNINGS[w.code] ?? w.code
  return w.material ? `${w.material} ${text}` : text
}

export interface Part {
  key: string // region id, or side id for a typed-in side
  regionId: string | null
  sideId: string | null
  label: string
  name: string
  side: string
  areaM2: number | null
  lengthM: number | null
}

export const partKey = (a: { region_id: string | null; side_id: string | null }) =>
  a.region_id ?? a.side_id ?? ''

/** The materials that suit a part. */
export const materialsFor = (materials: Material[], label: string) =>
  materials.filter((m) => m.applicable_labels.includes(label))

/**
 * The assignments after giving `materialId` to every part in `targets`.
 * Parts outside `targets` keep what they had; a part the material doesn't suit is skipped.
 */
export function applyMaterial(
  current: Assignment[],
  targets: Part[],
  material: Material,
  options: Assignment['options'],
): Assignment[] {
  const suited = targets.filter((p) => material.applicable_labels.includes(p.label))
  const replaced = new Set(suited.map((p) => p.key))
  const kept = current.filter((a) => !replaced.has(partKey(a)))
  return [
    ...kept,
    ...suited.map((p) => ({
      region_id: p.regionId,
      side_id: p.sideId,
      material_id: material.id,
      options,
    })),
  ]
}

export const withoutPart = (current: Assignment[], part: Part): Assignment[] =>
  current.filter((a) => partKey(a) !== part.key)

export function formatQty(qty: number, unit: string): string {
  const rounded = qty >= 100 ? Math.round(qty) : Math.round(qty * 10) / 10
  return `${rounded.toLocaleString('en-IN')} ${unit}`
}

/**
 * How many packs, boxes or sheets a "what to buy" line asks for: "2 × 4 L + 1 × 1 L = 9 L" is 3 packs,
 * "5 boxes" is 5. Null when the line is not counted in packs (metres of railing, for example).
 */
export function countPacks(purchaseText: string): number | null {
  const packs = [...purchaseText.matchAll(/(\d+)\s×\s/g)].reduce((sum, m) => sum + Number(m[1]), 0)
  if (packs > 0) return packs
  const single = /^(\d+)\s+(?:box(?:es)?|sheets?)\b/.exec(purchaseText.trim())
  return single ? Number(single[1]) : null
}

/** The packs to carry home in all, and how many of the lines could be counted that way. */
export function totalPacks(lines: readonly { purchase_text: string }[]): { packs: number; counted: number } {
  let packs = 0
  let counted = 0
  for (const line of lines) {
    const n = countPacks(line.purchase_text)
    if (n != null) {
      packs += n
      counted += 1
    }
  }
  return { packs, counted }
}

/** The colour a part shows: the one picked, otherwise the material's own swatch. */
export const shownColour = (
  assignment: Pick<Assignment, 'options'> | undefined,
  material: Pick<Material, 'swatch_hex'> | undefined,
): string | null => assignment?.options.colour_hex ?? material?.swatch_hex ?? null
