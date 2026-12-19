import {
  Building2,
  Calculator,
  Camera,
  Eye,
  Hammer,
  House,
  IndianRupee,
  Layers,
  Palette,
  PencilRuler,
  Image as PreviewIcon,
  Ruler,
  Store,
  type LucideIcon,
} from 'lucide-react'

import { SAMPLES, type SamplePhoto } from '../../content/samples'

/** The one sentence the home page makes. */
export const PROMISE = 'See your house renovated, with the quantities and the cost, before you spend a rupee.'

export interface HomeStep {
  title: string
  text: string
  icon: LucideIcon
}

/** The six things a person does, in order. The app's eight steps group into these (the two set-up steps are one: add a photo). */
export const SIX_STEPS: HomeStep[] = [
  { title: 'Upload a photo', text: 'Take a photo of the front of your house, in daylight, from across the road.', icon: Camera },
  { title: 'Find and outline the parts', text: 'The app suggests the walls, windows and doors. You check them and correct what is wrong.', icon: PencilRuler },
  { title: 'Measure', text: 'Type how wide and how tall one wall is. The areas of every part follow from it.', icon: Ruler },
  { title: 'Choose materials', text: 'Pick a paint, tile or finish for each part, with advice for your climate.', icon: Palette },
  { title: 'Preview', text: 'See your own photo with the new colours and finishes on it.', icon: PreviewIcon },
  { title: 'Estimate and report', text: 'Get quantities and a cost with a low and a high figure, and keep it as a PDF.', icon: Calculator },
]

export interface Problem {
  problem: string
  answer: string
  icon: LucideIcon
}

export const PROBLEMS: Problem[] = [
  {
    problem: 'You cannot picture it',
    answer: 'A preview on your own house, not a brochure: the paint or finish you choose is shown on your photo.',
    icon: Eye,
  },
  {
    problem: 'You are not sure which material',
    answer: 'Advice for each part of the house by your climate, with the reasons, and what to ask your contractor.',
    icon: Layers,
  },
  {
    problem: 'The cost is a guess',
    answer: 'Measured areas, quantities and a transparent cost with a low and a high figure. Every rate is shown and can be changed.',
    icon: IndianRupee,
  },
]

export interface Audience {
  who: string
  text: string
  icon: LucideIcon
}

export const AUDIENCES: Audience[] = [
  {
    who: 'Homeowners',
    text: 'Planning to repaint or refinish? See it on your own house and know the likely cost before you call anyone.',
    icon: House,
  },
  {
    who: 'Contractors and architects',
    text: 'Show a client the options on their own photo, with measured areas and quantities to start the conversation.',
    icon: Hammer,
  },
  {
    who: 'Builders and real-estate consultants',
    text: 'Give an owner or a buyer a quick picture of what a refresh would look like and roughly cost.',
    icon: Building2,
  },
  {
    who: 'Material suppliers',
    text: 'Help a customer picture a finish on their own house before they order it.',
    icon: Store,
  },
]

/** The three sample photos shown on the home pages (all six are on the Sample photos page). */
const HOME_SAMPLE_FILES = ['01-gokarna-two-storey.jpg', '03-kalpakanchery-two-storey.jpg', '04-malappuram-stone-house.jpg']

export const HOME_SAMPLES: SamplePhoto[] = HOME_SAMPLE_FILES.map(
  (file) => SAMPLES.find((sample) => sample.file === file) as SamplePhoto,
).filter(Boolean)

export const sampleUrl = (sample: SamplePhoto) => `/samples/${sample.file}`

/** A photo for the top of the landing page. */
export const HERO_SAMPLE: SamplePhoto = SAMPLES.find((sample) => sample.file === '02-coronado-bungalow.jpg') ?? SAMPLES[0]
