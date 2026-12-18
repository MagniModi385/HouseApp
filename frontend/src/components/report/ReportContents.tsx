import { Check } from 'lucide-react'

import { Card, CardBody, CardHeader } from '../../ui'

// What the PDF holds, in the order of its pages (backend/app/templates/report.html).
const CONTENTS = [
  { title: 'Photos and the preview', text: 'Your photos, and the same photos with the new materials on them.' },
  { title: 'Numbered parts and materials', text: 'Every wall, window and door with a number, and the material chosen for it.' },
  { title: 'Notes on your choices', text: 'Advice on each material, for example if it is heavy or needs waterproofing.' },
  { title: 'Measurements', text: 'The size of each side of the house, and how the scale was set.' },
  { title: 'What to buy', text: 'How much of each material to buy, and how each figure was worked out.' },
  { title: 'Cost', text: 'The most likely total and the range, part by part, with extras and GST.' },
  { title: 'Rates used', text: 'The price behind every line, and which ones are sample values.' },
  { title: 'Assumptions and limits', text: 'What the figures take for granted, so nobody mistakes them for a quote.' },
  { title: 'A blank page for the contractor', text: 'Room for their own measurements, notes and quote.' },
]

/** A checklist of what the PDF will hold, so nobody has to make one to find out. */
export function ReportContents() {
  return (
    <Card>
      <CardHeader
        as="h3"
        title="What is in the report"
        description="A PDF you can keep or give to a contractor."
      />
      <CardBody>
        <ul className="grid gap-x-6 gap-y-4 @2xl:grid-cols-2">
          {CONTENTS.map((item) => (
            <li key={item.title} className="flex gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-ok-tint text-ok"
              >
                <Check className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-body font-medium text-ink">{item.title}</p>
                <p className="text-small text-ink-soft">{item.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  )
}
