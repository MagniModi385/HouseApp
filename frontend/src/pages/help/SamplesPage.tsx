import { Download, ExternalLink } from 'lucide-react'

import { SAMPLES, type SamplePhoto } from '../../content/samples'
import { Badge, buttonClass } from '../../ui'

const TONE = { Easy: 'ok', Medium: 'warn', Hard: 'bad' } as const

function SampleCard({ photo }: { photo: SamplePhoto }) {
  const url = `/samples/${photo.file}`
  return (
    <li className="overflow-hidden rounded-card border border-line bg-surface">
      <a href={url} target="_blank" rel="noreferrer" aria-label={`Open ${photo.title} full size`}>
        <img src={url} alt={photo.title} loading="lazy" className="aspect-[4/3] w-full bg-line object-cover" />
      </a>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-heading text-ink">{photo.title}</h2>
          <Badge tone={TONE[photo.level]}>{photo.level}</Badge>
          <span className="text-small text-ink-soft">{photo.size} px</span>
        </div>
        <p className="text-body text-ink">
          <span className="font-semibold">Try this: </span>
          {photo.tryThis}
        </p>
        <p className="text-body text-ink-soft">
          <span className="font-semibold text-ink">What to expect: </span>
          {photo.expect}
        </p>
        <p className="text-small text-ink-soft">
          Photo: {photo.credit}, {photo.licence}.{' '}
          <a className="underline" href={photo.source} target="_blank" rel="noreferrer">
            Source
          </a>
        </p>
        <div className="flex flex-wrap gap-2">
          <a href={url} download={photo.file} className={buttonClass({ variant: 'primary' })}>
            <Download className="size-4" aria-hidden="true" />
            Download
          </a>
          <a href={url} target="_blank" rel="noreferrer" className={buttonClass({ variant: 'secondary' })}>
            <ExternalLink className="size-4" aria-hidden="true" />
            Open full size
          </a>
        </div>
      </div>
    </li>
  )
}

export function SamplesPage() {
  return (
    <>
      <h1 className="text-display text-ink">Sample photos</h1>
      <p className="mt-2 text-body text-ink-soft">
        Six real house photos to try the app with. Each one was run through the photo check and Find the parts for me on this
        server. Download one, then add it in step 2 (Upload photos). They are ordered from the easiest to the hardest.
      </p>
      <ul className="mt-6 grid gap-6 sm:grid-cols-2">
        {SAMPLES.map((photo) => (
          <SampleCard key={photo.file} photo={photo} />
        ))}
      </ul>
      <p className="mt-6 text-small text-ink-soft">
        The photos are shared under the licences shown (Creative Commons Attribution-ShareAlike, or public domain) and were only
        made smaller. Credits are also in <a className="underline" href="/samples/ATTRIBUTION.txt">ATTRIBUTION.txt</a>. Use your own
        photos too: a photo from the phone camera, taken across the road in daylight, facing the wall squarely, works best.
      </p>
    </>
  )
}
