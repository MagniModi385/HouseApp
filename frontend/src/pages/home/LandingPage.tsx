import { BookOpen, Images } from 'lucide-react'
import { Link } from 'react-router-dom'

import { BRAND, TAGLINE } from '../../brand'
import { BrandMark, buttonClass, Card, Container, useDocumentTitle } from '../../ui'
import { HowItWorks } from './HowItWorks'
import { AUDIENCES, HERO_SAMPLE, HOME_SAMPLES, PROBLEMS, PROMISE, sampleUrl } from './homeContent'

const textLink =
  'inline-flex min-h-11 items-center gap-2 rounded-control text-body font-medium text-brand-strong underline-offset-2 hover:underline sm:min-h-10'

function SectionTitle({ id, title, children }: { id: string; title: string; children?: string }) {
  return (
    <div className="mb-5 max-w-2xl">
      <h2 id={id} className="text-title text-ink">
        {title}
      </h2>
      {children && <p className="mt-1 text-body text-ink-soft">{children}</p>}
    </div>
  )
}

/** What a signed-out visitor sees at "/": what the product is for, how it works, and two ways in. */
export function LandingPage() {
  useDocumentTitle(TAGLINE)

  return (
    <Container className="space-y-12 py-6 sm:space-y-16 sm:py-10">
      <section aria-label={BRAND} className="grid items-center gap-8 rounded-card border border-line bg-brand-tint p-5 sm:p-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12 lg:p-12">
        <div>
          <p className="flex items-center gap-2 text-heading font-semibold text-brand-strong">
            <BrandMark />
            <span>
              {BRAND}
              <span className="font-normal text-ink-soft"> · {TAGLINE}</span>
            </span>
          </p>
          <h1 className="mt-5 max-w-2xl text-[1.75rem] leading-9 text-ink sm:text-[2.25rem] sm:leading-[2.75rem]">{PROMISE}</h1>
          <p className="mt-3 max-w-xl text-body text-ink-soft">
            Upload a photo of your house, outline its walls, windows and doors, try materials on it, and get a first cost you can
            read line by line.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link to="/register" className={buttonClass({ variant: 'primary', size: 'lg' })}>
              Create an account
            </Link>
            <Link to="/login" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
              Sign in
            </Link>
          </div>
          <p className="mt-3 flex flex-wrap gap-x-6">
            <Link to="/help/photos" className={textLink}>
              <Images aria-hidden="true" className="size-4" />
              Try the sample photos
            </Link>
            <Link to="/help" className={textLink}>
              <BookOpen aria-hidden="true" className="size-4" />
              Watch the walkthrough
            </Link>
          </p>
        </div>
        <img
          src={sampleUrl(HERO_SAMPLE)}
          alt={HERO_SAMPLE.title}
          loading="lazy"
          className="hidden aspect-[4/3] w-full rounded-card border border-line bg-line object-cover lg:block"
        />
      </section>

      <section aria-labelledby="home-problems">
        <SectionTitle id="home-problems" title="The three problems it solves">
          Before a renovation, most people are stuck on the same three things.
        </SectionTitle>
        <ul className="grid gap-4 md:grid-cols-3">
          {PROBLEMS.map(({ problem, answer, icon: Icon }) => (
            <Card as="li" key={problem} className="p-5">
              <span
                aria-hidden="true"
                className="flex size-11 items-center justify-center rounded-full bg-brand-tint text-brand [&>svg]:size-5"
              >
                <Icon />
              </span>
              <h3 className="mt-4 text-heading text-ink">{problem}</h3>
              <p className="mt-1 text-body text-ink-soft">{answer}</p>
            </Card>
          ))}
        </ul>
      </section>

      <section aria-labelledby="home-how">
        <SectionTitle id="home-how" title="How it works">
          Six steps, in order. Each one opens when the one before it is done.
        </SectionTitle>
        <HowItWorks />
      </section>

      <section aria-labelledby="home-photos">
        <SectionTitle id="home-photos" title="Works with real photos">
          Three of the sample photos you can try, taken by ordinary people with ordinary cameras.
        </SectionTitle>
        <ul className="grid gap-4 sm:grid-cols-3">
          {HOME_SAMPLES.map((sample) => (
            <li key={sample.file} className="overflow-hidden rounded-card border border-line bg-surface">
              <img
                src={sampleUrl(sample)}
                alt={sample.title}
                loading="lazy"
                className="aspect-[4/3] w-full bg-line object-cover"
              />
              <div className="p-4">
                <p className="text-body font-medium text-ink">{sample.title}</p>
                <p className="mt-0.5 text-small text-ink-soft">
                  Photo: {sample.credit}, {sample.licence}
                </p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3">
          <Link to="/help/photos" className={textLink}>
            See all six sample photos
          </Link>
        </p>
      </section>

      <section aria-labelledby="home-who">
        <SectionTitle id="home-who" title="Who it is for">
          Made for homeowners first. It is also useful to the people who work with them.
        </SectionTitle>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {AUDIENCES.map(({ who, text, icon: Icon }) => (
            <Card as="li" key={who} className="p-5">
              <Icon aria-hidden="true" className="size-6 text-brand" />
              <h3 className="mt-3 text-heading text-ink">{who}</h3>
              <p className="mt-1 text-body text-ink-soft">{text}</p>
            </Card>
          ))}
        </ul>
      </section>

      <footer className="flex flex-col gap-1 border-t border-line pt-6 text-body text-ink-soft sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
        <p className="font-medium text-ink">Estimates are advisory, not quotations.</p>
        <p className="flex flex-wrap gap-x-4">
          <Link to="/help/limitations" className={textLink}>
            Read the limitations
          </Link>
          <Link to="/help" className={textLink}>
            Read the guide
          </Link>
        </p>
      </footer>
    </Container>
  )
}
