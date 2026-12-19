import { Download } from 'lucide-react'
import { useState } from 'react'

import { Markdown } from '../../components/Markdown'
import guide from '../../content/guide.md?raw'
import { buttonClass } from '../../ui'

export const WALKTHROUGH_VIDEO = '/media/walkthrough.mp4'

/** A recorded walk through the whole flow. The file is kept next to the server, not inside the app. */
function Walkthrough() {
  const [missing, setMissing] = useState(false)
  return (
    <section aria-labelledby="walkthrough" className="mb-8 rounded-card border border-line bg-surface p-4">
      <h2 id="walkthrough" className="text-title text-ink">
        Watch the walkthrough
      </h2>
      <p className="mt-1 text-body text-ink-soft">
        A recording of the whole flow, from a new project to the PDF report. Watch it first, then follow the steps below.
      </p>
      {missing ? (
        <p role="status" className="mt-3 rounded-control bg-canvas p-3 text-body text-ink-soft">
          The video is not on this server.
        </p>
      ) : (
        <>
          <video
            controls
            preload="metadata"
            className="mt-3 w-full rounded-control border border-line bg-ink"
            onError={() => setMissing(true)}
          >
            <source src={WALKTHROUGH_VIDEO} type="video/mp4" onError={() => setMissing(true)} />
            Your browser cannot play this video.
          </video>
          <a href={WALKTHROUGH_VIDEO} download className={`${buttonClass({ variant: 'secondary' })} mt-3`}>
            <Download className="size-4" aria-hidden="true" />
            Download the video
          </a>
        </>
      )}
    </section>
  )
}

export function GuidePage() {
  return (
    <>
      <Walkthrough />
      <Markdown text={guide} />
    </>
  )
}
