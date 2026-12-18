import { createContext, useContext } from 'react'

export interface FieldContextValue {
  id: string
  describedBy?: string
  invalid: boolean
}

export const FieldContext = createContext<FieldContextValue | null>(null)

/** What `Input`, `Select`, `Textarea`, `Checkbox` and `Switch` read from the `Field` around them. */
export function useFieldControl(): FieldContextValue | null {
  return useContext(FieldContext)
}
