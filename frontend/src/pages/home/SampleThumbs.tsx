import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { HOME_SAMPLES, sampleUrl } from './homeContent'

/** "Need a photo? Try a sample": three thumbnails that open the Sample photos page. */
export function SampleThumbs() {
  return (
    <section aria-labelledby="home-samples" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="home-samples" className="text-title text-ink">
            Need a photo? Try a sample
          </h2>
          <p className="text-body text-ink-soft">Real house photos to practise on, with a note on what to expect from each.</p>
        </div>
        <Link
          to="/help/photos"
          className="inline-flex min-h-11 items-center gap-1 rounded-control text-body font-medium text-brand-strong underline-offset-2 hover:underline sm:min-h-10"
        >
          See all the samples
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      <ul className="grid grid-cols-3 gap-3 sm:gap-4">
        {HOME_SAMPLES.map((sample) => (
          <li key={sample.file}>
            <Link
              to="/help/photos"
              className="block overflow-hidden rounded-card border border-line bg-surface transition-colors hover:border-line-strong focus-visible:border-brand"
            >
              <img
                src={sampleUrl(sample)}
                alt={sample.title}
                loading="lazy"
                className="aspect-[4/3] w-full bg-line object-cover"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
