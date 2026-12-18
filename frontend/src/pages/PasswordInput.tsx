import { useState } from 'react'

import { Input, type InputProps } from '../ui'

/**
 * A password box with a "Show" button. The button says only "Show" or "Hide" (no word "password"),
 * so the label "Password" still names exactly one control.
 */
export function PasswordInput(props: Omit<InputProps, 'type' | 'endAdornment'>) {
  const [visible, setVisible] = useState(false)
  return (
    <Input
      {...props}
      type={visible ? 'text' : 'password'}
      endAdornment={
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          className="min-h-9 rounded-control px-3 text-small font-medium text-brand hover:bg-brand-tint"
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      }
    />
  )
}
