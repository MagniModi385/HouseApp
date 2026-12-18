import { Frame, Plus, Trash } from 'lucide-react'

import { SIDE_NAMES } from '../../api/images'
import { calibrationProblem } from '../../lib/calibration'
import type { EditorPlane } from '../../lib/editorState'
import { SIDE_LABELS, sideLabel } from '../../lib/sides'
import { Badge, Button, Card, CardBody, CardFooter, CardHeader, EmptyState, Field, Input, Notice, Select, cn } from '../../ui'

interface WallsTabProps {
  planes: EditorPlane[]
  selectedId: string | null
  onSelect: (id: string) => void
  onAdd: () => void
  onPatch: (id: string, patch: Partial<EditorPlane>) => void
  onDelete: (id: string) => void
  onGoToScale: () => void
}

/** Whether a wall's scale is there, in a word. Judged from what is on screen, saved or not. */
function ScaleBadge({ plane }: { plane: EditorPlane }) {
  if (!plane.calibration) return <Badge tone="warn">No scale yet</Badge>
  if (calibrationProblem(plane)) return <Badge tone="warn">Scale not finished</Badge>
  return <Badge tone="ok">Scale set</Badge>
}

/** The walls on this photo: add one, drag its corners on the photo, name it, say which side it is. */
export function WallsTab({ planes, selectedId, onSelect, onAdd, onPatch, onDelete, onGoToScale }: WallsTabProps) {
  const selected = planes.find((p) => p.id === selectedId) ?? null

  return (
    <div className="space-y-4">
      <p className="text-body text-ink-soft">
        A wall is a four-cornered frame on the photo. Drag its corners onto the corners of the wall you want to measure.
      </p>

      {planes.length === 0 ? (
        <EmptyState
          as="h3"
          icon={<Frame />}
          title="No walls yet"
          action={
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={onAdd}>
              Add a wall
            </Button>
          }
        >
          Add a wall, then drag its four corners onto the corners of the wall in the photo.
        </EmptyState>
      ) : (
        <>
          <ul aria-label="Walls in this photo" className="space-y-2">
            {planes.map((p) => {
              const isSelected = p.id === selectedId
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelect(p.id)}
                    className={cn(
                      'flex min-h-11 w-full items-center gap-3 rounded-control border p-3 text-left transition-colors',
                      isSelected ? 'border-brand bg-brand-tint' : 'border-line-strong bg-surface hover:bg-canvas',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate font-medium', isSelected ? 'text-brand-strong' : 'text-ink')}>
                        {p.name}
                      </span>
                      <span className="block text-small text-ink-soft">
                        {p.side ? sideLabel(p.side) : 'Side of the photo'}
                      </span>
                    </span>
                    <ScaleBadge plane={p} />
                  </button>
                </li>
              )
            })}
          </ul>
          <Button icon={<Plus className="size-4" />} onClick={onAdd}>
            Add a wall
          </Button>
        </>
      )}

      {selected && (
        <Card as="section" aria-label="Selected wall">
          <CardHeader as="h3" title="Selected wall" description="Its frame is on the photo, with four numbered corners." />
          <CardBody className="space-y-4 sm:pt-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name">
                <Input
                  value={selected.name}
                  maxLength={60}
                  onChange={(e) => onPatch(selected.id, { name: e.target.value })}
                />
              </Field>
              <Field label="Which side?">
                <Select
                  value={selected.side ?? ''}
                  onChange={(e) => onPatch(selected.id, { side: e.target.value || null })}
                >
                  <option value="">Same as the photo</option>
                  {SIDE_NAMES.map((s) => (
                    <option key={s} value={s}>
                      {SIDE_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {!selected.calibration && (
              <Notice
                tone="info"
                title="Next, say how big this wall is"
                action={
                  <Button size="sm" onClick={onGoToScale}>
                    Go to Scale
                  </Button>
                }
              >
                Move the corners onto the wall first. Then give one length on the Scale tab.
              </Notice>
            )}
          </CardBody>
          <CardFooter className="justify-start">
            <Button
              size="sm"
              variant="ghost"
              className="text-bad! hover:bg-bad-tint! hover:text-bad-strong!"
              icon={<Trash className="size-4" />}
              onClick={() => onDelete(selected.id)}
            >
              Delete this wall
            </Button>
          </CardFooter>
        </Card>
      )}
    </div>
  )
}
