/** The four sides of a house, in plain words. One place, so every screen says the same thing. */
export const SIDE_LABELS: Record<string, string> = {
  front: 'Front',
  left: 'Left side',
  right: 'Right side',
  rear: 'Back',
}

/** The short names used inside narrow controls. */
export const SIDE_SHORT: Record<string, string> = {
  front: 'Front',
  left: 'Left',
  right: 'Right',
  rear: 'Back',
}

export const sideLabel = (name: string): string => SIDE_LABELS[name] ?? name
