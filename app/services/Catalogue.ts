import { departures, packages, MAX_GUESTS, type TourPackage } from '../data/packages.js'
import { site as defaults, type Site } from '../data/site.js'
import { Setting } from '../models/Setting.js'

export type Locale = 'en' | 'sw'
export const toLocale = (value: unknown): Locale => (value === 'sw' ? 'sw' : 'en')

/** What staff may change about a trip. */
export interface TripEdit {
  name: string
  summary: string
  description: string
  nameSw: string
  summarySw: string
  descriptionSw: string
  priceAdult: number | null
  priceChild: number | null
  hidden: boolean
}

export type Trip = TourPackage & { hidden: boolean }

async function read<T>(name: string): Promise<Partial<T>> {
  const row = await Setting.where('name', name).first()
  if (!row) return {}
  try {
    return JSON.parse(String(row.value)) as Partial<T>
  } catch {
    console.error(`Setting "${name}" is not valid JSON; using the defaults.`)
    return {}
  }
}

async function write(name: string, value: unknown) {
  await Setting.updateOrCreate({ name }, { value: JSON.stringify(value) })
}

export async function getSite(): Promise<Site> {
  return { ...defaults, ...(await read<Site>('site')) }
}

export async function saveSite(value: Omit<Site, 'name'>) {
  await write('site', value)
}

/** Every trip as it stands now, hidden ones included. */
export async function getTrips(): Promise<Trip[]> {
  const rows = await Setting.query().whereIn('name', packages.map((p) => `trip:${p.slug}`)).get()
  const edits = new Map(rows.map((r) => [String(r.name), JSON.parse(String(r.value)) as TripEdit]))
  return packages.map((p) => {
    const e = edits.get(`trip:${p.slug}`)
    if (!e) return { ...p, hidden: false }
    const { nameSw, summarySw, descriptionSw, ...english } = e
    return { ...p, ...english, sw: { ...p.sw, name: nameSw, summary: summarySw, description: descriptionSw } }
  })
}

export async function saveTrip(slug: string, edit: TripEdit) {
  await write(`trip:${slug}`, edit)
}

/** A trip on sale, or undefined. */
export async function findTrip(slug: unknown): Promise<Trip | undefined> {
  return (await getTrips()).find((t) => t.slug === slug && !t.hidden)
}

/** The trip in one language, for a page or an email. */
export function inLanguage(trip: Trip, locale: Locale) {
  const { sw, hidden, ...rest } = trip
  return locale === 'sw' ? { ...rest, ...sw } : rest
}

export function maxGuests(site: Site): number {
  return site.seats ?? MAX_GUESTS
}

export { departures }
