import { Ellipsis, Hand, Maximize, MousePointer2, Redo2, Undo2, WandSparkles } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'

import { Button, SaveState } from '../../ui'
import type { SaveStateValue } from '../../ui'
import type { Tool } from '../PhotoCanvas'
import { ToolButton } from './ToolButton'

interface EditorToolbarProps {
  /** `regions` can also outline with help; `measure` only moves the wall frames and marks lengths. */
  mode: 'regions' | 'measure'
  tool: Tool
  onTool: (tool: Tool) => void
  /** Whether "Outline with help" can be used for the part now chosen, and why not when it cannot. */
  assistReady: boolean
  assistHint?: string
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onFit: () => void
  saveState: SaveStateValue
  onSave: () => void
}

/**
 * The tools above the photo, and whether the work is saved. A first-time user sees only what is needed:
 * Outline with help (when it can be used), Undo, Save. Drawing starts by choosing a part, and an outline is
 * selected by clicking it, so those have no buttons. The rest is behind "More tools".
 */
export function EditorToolbar(props: EditorToolbarProps) {
  const { mode, tool, onTool, assistReady, assistHint, saveState } = props
  const [more, setMore] = useState(false)
  // while the photo is being moved, its button stays in view so the way back is there
  const open = more || tool === 'pan'

  // Arrow keys move between the buttons, like any toolbar. Tab still reaches each one.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (at < 0) return
    event.preventDefault()
    const step = event.key === 'ArrowRight' ? 1 : -1
    buttons[(at + step + buttons.length) % buttons.length].focus()
  }

  return (
    <div
      role="toolbar"
      aria-label="Tools"
      onKeyDown={onKeyDown}
      className="flex flex-wrap items-center gap-x-1 gap-y-1 rounded-card border border-line bg-surface p-1.5"
    >
      {mode === 'regions' && (
        <ToolButton
          label="Outline with help"
          text="Outline with help"
          textOnPhone
          icon={<WandSparkles />}
          pressed={tool === 'assist'}
          disabled={!assistReady}
          hint={assistReady ? undefined : assistHint}
          onClick={() => onTool('assist')}
        />
      )}
      <ToolButton label="Undo" icon={<Undo2 />} disabled={!props.canUndo} onClick={props.onUndo} />
      <ToolButton
        label="More tools"
        text="More tools"
        textOnPhone
        icon={<Ellipsis />}
        expanded={open}
        onClick={() => setMore(!open)}
      />

      <div className="ml-auto flex items-center gap-3 pr-1">
        <SaveState
          state={saveState}
          label={saveState === 'saved' ? 'Saved' : saveState === 'unsaved' ? 'Unsaved changes' : undefined}
        />
        <Button
          variant="primary"
          size="sm"
          disabled={saveState === 'saved' || saveState === 'saving'}
          onClick={props.onSave}
        >
          Save
        </Button>
      </div>

      {open && (
        <div className="flex w-full flex-wrap items-center gap-x-1 border-t border-line pt-1.5">
          <ToolButton
            label="Select and edit"
            icon={<MousePointer2 />}
            pressed={tool === 'select'}
            onClick={() => onTool('select')}
          />
          <ToolButton label="Move the photo" icon={<Hand />} pressed={tool === 'pan'} onClick={() => onTool('pan')} />
          <ToolButton label="Redo" icon={<Redo2 />} disabled={!props.canRedo} onClick={props.onRedo} />
          <ToolButton label="Fit to screen" icon={<Maximize />} onClick={props.onFit} />
          <span className="px-2 text-small text-ink-soft">Zoom with the scroll wheel or by pinching.</span>
        </div>
      )}
    </div>
  )
}
