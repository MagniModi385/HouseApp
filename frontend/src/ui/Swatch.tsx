import { cn } from './cn'

interface SwatchProps {
  /** A colour such as #B65C3A. */
  hex: string
  /** What the colour is called. Without it the swatch is hidden from screen readers. */
  label?: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const SIZES = { sm: 'size-4', md: 'size-6', lg: 'size-10' }

/** A small square of colour, for materials and parts of the house. */
export function Swatch({ hex, label, size = 'md', className }: SwatchProps) {
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      title={label}
      style={{ backgroundColor: hex }}
      className={cn(
        'inline-block shrink-0 rounded-[0.3rem] border border-ink/25',
        SIZES[size],
        className,
      )}
    />
  )
}
