export interface OutlineCounts {
  walls: number
  windows: number
  doors: number
  /** The other parts, counted only when there are some. */
  balconies?: number
  pillars?: number
  gates?: number
  railings?: number
  roofs?: number
  roofEdges?: number
  parapets?: number
}

/** The count line: walls, windows and doors always, the other parts only when outlined ("Balconies 1, Gates 2"). */
export function countsLine(counts: OutlineCounts): string {
  const extras: [string, number | undefined][] = [
    ['Balconies', counts.balconies],
    ['Pillars', counts.pillars],
    ['Gates', counts.gates],
    ['Railings', counts.railings],
    ['Roofs', counts.roofs],
    ['Roof edges', counts.roofEdges],
    ['Parapets', counts.parapets],
  ]
  return [
    `Walls ${counts.walls}`,
    `Windows ${counts.windows}`,
    `Doors ${counts.doors}`,
    ...extras.filter(([, n]) => (n ?? 0) > 0).map(([name, n]) => `${name} ${n}`),
  ].join(', ')
}
