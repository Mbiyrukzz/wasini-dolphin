import { validate, required, nullable, isArray, isBoolean, isEmail, isInteger, isNumber, isString, matches, max, maxLength, min, withMessage } from '@tylix/shared/validation'
import { departures, type Fare } from '../data/packages.js'
import type { Review, Site } from '../data/site.js'
import type { TripEdit } from '../services/Catalogue.js'

type Errors = Record<string, string[]>
type Outcome<T> = { value: T; errors?: undefined } | { value?: undefined; errors: Errors }

const text = (label: string, length: number) => [withMessage(required, `Enter the ${label}.`), isString, maxLength(length, `Keep the ${label} under ${length} characters.`)]
const price = [nullable, withMessage(isInteger, 'Enter the price in whole shillings, or leave it empty.'), min(1, 'Enter a price above 0, or leave it empty.'), max(10_000_000, 'That price is too high.')]
const list = [nullable, isString, maxLength(1000, 'Keep this under 1,000 characters.')]
const rate = [nullable, withMessage(isNumber, 'Enter a number.'), min(0, 'Enter a number above 0, or leave it empty.'), max(10_000, 'That rate is too high.')]
const phone = [nullable, isString, matches(/^\+\d[\d\s()-]{7,20}$/, 'Start with the country code, like +254 712 345 678.')]
// https only: these become links on the public site.
const link = [nullable, isString, matches(/^https:\/\/[^\s"'<>]+$/, 'Paste the full link, starting with https://'), maxLength(500)]

const empty = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : typeof value === 'string' ? value.trim() : value)
const clean = (data: unknown): Record<string, unknown> =>
  Object.fromEntries(Object.entries((data ?? {}) as Record<string, unknown>).map(([k, v]) => [k, empty(v)]))

const fareSchema = { citizen: price, foreigner: [nullable, withMessage(isInteger, 'Enter the price in whole dollars, or leave it empty.'), min(1, 'Enter a price above 0, or leave it empty.'), max(100_000, 'That price is too high.')] }

/** The places with a price, or what is wrong with one of them. */
function readFares(rows: unknown[]): { fares: Fare[]; problem?: string } {
  const fares: Fare[] = []
  for (const item of rows) {
    const row = clean(item)
    const from = departures.find((d) => d === row.from)
    if (!from || fares.some((f) => f.from === from)) return { fares, problem: 'Enter each place once.' }
    const wrong = Object.values(validate(row, fareSchema).errors as Errors)[0]?.[0]
    if (wrong) return { fares, problem: `${from}: ${wrong}` }
    if (row.citizen != null || row.foreigner != null) fares.push({ from, citizen: (row.citizen as number | null) ?? null, foreigner: (row.foreigner as number | null) ?? null })
  }
  return { fares }
}

export function validateTrip(data: unknown): Outcome<TripEdit> {
  const body = clean(data)
  const result = validate(body, {
    name: text('name', 80), summary: text('short text', 200), description: text('description', 1500),
    nameSw: text('Swahili name', 80), summarySw: text('Swahili short text', 200), descriptionSw: text('Swahili description', 1500),
    priceAdult: price, priceChild: price, priceAdultResident: price, priceChildResident: price,
    fares: [nullable, isArray], priceBoat: price,
    includes: list, excludes: list, includesSw: list, excludesSw: list, hidden: [nullable, isBoolean],
  })
  const errors = { ...(result.errors as Errors) }
  const { fares, problem } = readFares(errors.fares ? [] : ((body.fares as unknown[] | null) ?? []))
  if (problem) errors.fares = [problem]
  if (body.priceChild != null && body.priceAdult == null && !errors.priceAdult) errors.priceAdult = ['Enter the adult price too.']
  if (body.priceChildResident != null && body.priceAdultResident == null && !errors.priceAdultResident) errors.priceAdultResident = ['Enter the adult price too.']
  if (body.priceAdultResident != null && body.priceAdult == null && !errors.priceAdult) errors.priceAdult = ['Enter the normal price too.']
  for (const k of ['includes', 'excludes']) if ((body[k] == null) !== (body[`${k}Sw`] == null)) errors[body[k] == null ? k : `${k}Sw`] ??= ['Fill this in for both languages.']
  if (Object.keys(errors).length) return { errors }
  const s = (k: string) => String(body[k] ?? '')
  const n = (k: string) => (body[k] == null ? null : Number(body[k]))
  return {
    value: {
      name: s('name'), summary: s('summary'), description: s('description'), nameSw: s('nameSw'), summarySw: s('summarySw'), descriptionSw: s('descriptionSw'),
      priceAdult: n('priceAdult'), priceChild: n('priceChild'), priceAdultResident: n('priceAdultResident'), priceChildResident: n('priceChildResident'), fares, priceBoat: n('priceBoat'),
      includes: s('includes'), excludes: s('excludes'), includesSw: s('includesSw'), excludesSw: s('excludesSw'), hidden: body.hidden === true,
    },
  }
}

export function validateSite(data: unknown): Outcome<Omit<Site, 'name'>> {
  const body = clean(data)
  const result = validate(body, {
    phone, whatsapp: phone, email: [nullable, isString, withMessage(isEmail, 'Enter a valid email address.')],
    instagram: link, facebook: link, googleReviews: link, tripadvisor: link,
    seats: [nullable, withMessage(isInteger, 'Enter a whole number.'), min(1, 'Enter at least 1, or leave it empty.'), max(500, 'That is too many seats.')],
    depositPercent: [nullable, withMessage(isInteger, 'Enter a whole number.'), min(0, 'Enter 0 to 100.'), max(100, 'Enter 0 to 100.')],
    usdRate: rate, eurRate: rate, reviews: [nullable, isArray],
  })
  const errors = { ...(result.errors as Errors) }
  const reviews: Review[] = []
  if (!errors.reviews) {
    for (const item of (body.reviews as unknown[] | null) ?? []) {
      const r = clean(item)
      if (r.name == null && r.text == null) continue
      if (typeof r.name !== 'string' || typeof r.text !== 'string' || r.name.length > 80 || r.text.length > 600) errors.reviews = ['Each review needs a name and up to 600 characters of text.']
      else reviews.push({ name: r.name, text: r.text })
    }
    if (reviews.length > 9) errors.reviews = ['Show up to 9 reviews.']
  }
  if (Object.keys(errors).length) return { errors }
  const s = (k: string) => (body[k] == null ? '' : String(body[k]))
  return {
    value: {
      phone: s('phone'), whatsapp: s('whatsapp'), email: s('email'), instagram: s('instagram'), facebook: s('facebook'), googleReviews: s('googleReviews'), tripadvisor: s('tripadvisor'),
      seats: body.seats == null ? null : Number(body.seats), depositPercent: Number(body.depositPercent ?? 0),
      usdRate: Number(body.usdRate ?? 0), eurRate: Number(body.eurRate ?? 0), reviews,
    },
  }
}
