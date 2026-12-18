import { Hand, Maximize, MousePointer2, PenTool, Redo2, Undo2, WandSparkles } from 'lucide-react'
import type { KeyboardEvent } from 'react'

import { Button, SaveState } from '../../ui'
import type { SaveStateValue } from '../../ui'
import type { Tool } from '../PhotoCanvas'
import { ToolButton } from './ToolButton'

interface EditorToolbarProps {
  /** `regions` draws and edits outlines; `measure` only moves walls and marks lengths. */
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

const Divider = () => <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-line sm:block" />

/** The tools above the photo, and whether the work is saved. */
export function EditorToolbar(props: EditorToolbarProps) {
  const { mode, tool, onTool, assistReady, assistHint, saveState } = props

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
      <ToolButton
        label="Select and edit"
        icon={<MousePointer2 />}
        pressed={tool === 'select'}
        onClick={() => onTool('select')}
      />
      <ToolButton label="Move the photo" icon={<Hand />} pressed={tool === 'pan'} onClick={() => onTool('pan')} />
      {mode === 'regions' && (
        <>
          <Divider />
          <ToolButton
            label="Draw"
            text="Draw"
            icon={<PenTool />}
            pressed={tool === 'draw'}
            onClick={() => onTool('draw')}
          />
          <ToolButton
            label="Outline with help"
            text="Outline with help"
            icon={<WandSparkles />}
            pressed={tool === 'assist'}
            disabled={!assistReady}
            hint={assistReady ? undefined : assistHint}
            onClick={() => onTool('assist')}
          />
        </>
      )}
      <Divider />
      <ToolButton label="Undo" icon={<Undo2 />} disabled={!props.canUndo} onClick={props.onUndo} />
      <ToolButton label="Redo" icon={<Redo2 />} disabled={!props.canRedo} onClick={props.onRedo} />
      <ToolButton label="Fit to screen" icon={<Maximize />} onClick={props.onFit} />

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
    </div>
  )
}
