import { validate, required, nullable, isString, isInteger, min, max, maxLength, matches, oneOf, withMessage } from '@tylix/shared/validation'
import { departures, packages, MAX_GUESTS } from '../data/packages.js'

export const bookingSchema = {
  package: [withMessage(required, 'Choose a trip.'), oneOf(packages.map((p) => p.slug), 'Choose a trip from the list.')],
  departure: [withMessage(required, 'Choose where you leave from.'), oneOf([...departures], 'Choose where you leave from.')],
  date: [withMessage(required, 'Choose a date.'), matches(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid date.')],
  adults: [withMessage(required, 'How many adults are coming?'), isInteger, min(1, 'At least one adult has to come along.'), max(MAX_GUESTS)],
  children: [withMessage(required, 'How many children are coming?'), isInteger, min(0, 'Children can’t be less than 0.'), max(MAX_GUESTS)],
  phone: [withMessage(required, 'Add a phone number we can reach you on.'), isString, matches(/^\+?[\d\s()-]{7,30}$/, 'Enter a valid phone number.')],
  notes: [nullable, isString, maxLength(1000, 'Keep notes under 1,000 characters.')],
}

/** A day as YYYY-MM-DD on the Kenyan coast, `offset` days from now. */
export function coastDay(offset = 0, now = new Date()): string {
  const day = new Date(now.getTime() + offset * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(day)
}

function isRealDay(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

export function validateBooking(data: unknown): { valid: boolean; errors: Record<string, string[]> } {
  const result = validate((data ?? {}) as Record<string, unknown>, bookingSchema)
  const errors: Record<string, string[]> = { ...(result.errors as Record<string, string[]>) }
  const body = (data ?? {}) as { date: string; adults: number; children: number }

  if (!errors.date) {
    if (!isRealDay(body.date)) errors.date = ['Choose a valid date.']
    else if (body.date < coastDay(1)) errors.date = ['Choose tomorrow or a later date.']
    else if (body.date > coastDay(365)) errors.date = ['We take bookings up to a year ahead.']
  }
  if (!errors.adults && !errors.children && Number(body.adults) + Number(body.children) > MAX_GUESTS) {
    errors.adults = [`Online bookings take up to ${MAX_GUESTS} guests.`]
  }
  return { valid: Object.keys(errors).length === 0, errors }
}
