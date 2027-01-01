import { departures, packages, MAX_GUESTS, type Fare, type TourPackage } from '../data/packages.js'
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
  priceAdultResident: number | null
  priceChildResident: number | null
  fares: Fare[]
  priceBoat: number | null
  /** One thing per line. */
  includes: string
  excludes: string
  includesSw: string
  excludesSw: string
  hidden: boolean
}

/** A photo uploaded by staff, with what it shows. */
export interface TripPhoto {
  image: string
  alt: string
  altSw: string
}

export type Trip = TourPackage & { hidden: boolean; ownPhoto: boolean }

const lines = (text?: string) => (text ?? '').split('\n').map((l) => l.trim()).filter(Boolean)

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
  const rows = await Setting.query().whereIn('name', packages.flatMap((p) => [`trip:${p.slug}`, `photo:${p.slug}`])).get()
  const saved = new Map(rows.map((r) => [String(r.name), JSON.parse(String(r.value)) as unknown]))
  return packages.map((p) => {
    const photo = saved.get(`photo:${p.slug}`) as TripPhoto | undefined
    const shown = {
      ...p, hidden: false, ownPhoto: !!photo,
      ...(photo && { image: photo.image, imageAlt: photo.alt }),
      sw: { ...p.sw, ...(photo && { imageAlt: photo.altSw || photo.alt }) },
    }
    const e = saved.get(`trip:${p.slug}`) as TripEdit | undefined
    if (!e) return shown
    const { nameSw, summarySw, descriptionSw, includesSw, excludesSw, includes, excludes, ...english } = e
    return {
      ...shown, ...english, includes: lines(includes), excludes: lines(excludes),
      sw: { ...shown.sw, name: nameSw, summary: summarySw, description: descriptionSw, includes: lines(includesSw), excludes: lines(excludesSw) },
    }
  })
}

export async function saveTrip(slug: string, edit: TripEdit) {
  await write(`trip:${slug}`, edit)
}

/** Sets a trip's photo, or goes back to the original one. Returns the photo it replaced. */
export async function savePhotoOf(slug: string, photo: TripPhoto | null): Promise<string | undefined> {
  const before = await read<TripPhoto>(`photo:${slug}`)
  if (photo) await write(`photo:${slug}`, photo)
  else await Setting.query().where('name', `photo:${slug}`).delete()
  return before.image
}

/** Whether citizens or residents of Kenya pay their own price on this trip. */
export function hasLocalPrice(trip: Trip): boolean {
  return trip.priceBoat == null && (!!trip.fares?.length || trip.priceAdultResident != null)
}

/** What a group pays, in the money its price is set in. Both null: a price it needs isn't set. */
export function quote(trip: Trip, group: { adults: number; children: number; departure: string; resident: boolean }): { kes: number | null; usd: number | null } {
  const { adults, children, departure, resident } = group
  if (trip.priceBoat != null) return { kes: trip.priceBoat, usd: null }
  if (trip.fares?.length) {
    // Set for adults only, so a group with children is priced by staff.
    const fare = children > 0 ? undefined : trip.fares.find((f) => f.from === departure)
    if (resident) return { kes: fare?.citizen == null ? null : adults * fare.citizen, usd: null }
    return { kes: null, usd: fare?.foreigner == null ? null : adults * fare.foreigner }
  }
  const local = resident && trip.priceAdultResident != null
  const [adult, child] = local ? [trip.priceAdultResident, trip.priceChildResident] : [trip.priceAdult, trip.priceChild]
  if (adult == null || (children > 0 && child == null)) return { kes: null, usd: null }
  return { kes: adults * adult + children * (child ?? 0), usd: null }
}

/** A trip on sale, or undefined. */
export async function findTrip(slug: unknown): Promise<Trip | undefined> {
  return (await getTrips()).find((t) => t.slug === slug && !t.hidden)
}

/** The trip in one language, for a page or an email. */
export function inLanguage(trip: Trip, locale: Locale) {
  const { sw, hidden, ownPhoto, ...rest } = trip
  if (locale !== 'sw') return rest
  const { extras: words, ...text } = sw
  return { ...rest, ...text, extras: rest.extras?.map((e) => ({ ...e, ...words?.[e.id] })) }
}

export function maxGuests(site: Site): number {
  return site.seats ?? MAX_GUESTS
}

export { departures }
