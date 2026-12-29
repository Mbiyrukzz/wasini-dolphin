import { validate, required, nullable, isBoolean, isEmail, isString, isInteger, min, max, maxLength, matches, oneOf, withMessage } from '@tylix/shared/validation'
import { departures, MAX_GUESTS } from '../data/packages.js'
import { say } from '../services/Say.js'

export const guestSchema = {
  name: [
    withMessage(required, 'Enter your name.'),
    isString,
    maxLength(80, 'Enter a shorter name.'),
    // The name goes into an email to an address we haven't checked yet, so
    // it can't be used to send people links.
    matches(/^[^<>:/\\@]+$/, 'Enter your name without links or symbols.'),
  ],
  email: [withMessage(required, 'Enter your email address.'), isString, withMessage(isEmail, 'Enter a valid email address.'), maxLength(190, 'Enter a valid email address.')],
}

/** A day as YYYY-MM-DD on the Kenyan coast, `offset` days from now. */
export function coastDay(offset = 0, now = new Date()): string {
  const day = new Date(now.getTime() + offset * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(day)
}

export function isRealDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

interface Options {
  /** Slugs of the trips on sale. */
  trips: string[]
  maxGuests?: number
  /** Without an account: name and email are needed too. */
  guest?: boolean
  /** Taken by staff: the email is optional and today is allowed. */
  staff?: boolean
  locale?: string
}

export function validateBooking(data: unknown, { trips, maxGuests = MAX_GUESTS, guest = false, staff = false, locale = 'en' }: Options): { valid: boolean; errors: Record<string, string[]> } {
  const tooMany = 'Online bookings take up to {count} guests.'
  const schema = {
    package: [withMessage(required, 'Choose a trip.'), oneOf(trips, 'Choose a trip from the list.')],
    departure: [withMessage(required, 'Choose where you leave from.'), oneOf([...departures], 'Choose where you leave from.')],
    date: [withMessage(required, 'Choose a date.'), withMessage(isString, 'Choose a valid date.')],
    adults: [withMessage(required, 'How many adults are coming?'), withMessage(isInteger, 'Enter a whole number.'), min(1, 'At least one adult has to come along.'), max(maxGuests, tooMany)],
    children: [withMessage(required, 'How many children are coming?'), withMessage(isInteger, 'Enter a whole number.'), min(0, 'Enter 0 or more.'), max(maxGuests, tooMany)],
    phone: [withMessage(required, 'Add a phone number we can reach you on.'), isString, matches(/^\+?[\d\s()-]{7,30}$/, 'Enter a valid phone number.')],
    notes: [nullable, isString, maxLength(1000, 'Keep notes under 1,000 characters.')],
    resident: [nullable, isBoolean],
    ...(guest ? guestSchema : {}),
    ...(staff ? { ...guestSchema, email: [nullable, ...guestSchema.email.slice(1)] } : {}),
  }
  const body = (data ?? {}) as Record<string, unknown>
  const result = validate(body, schema)
  const errors: Record<string, string[]> = { ...(result.errors as Record<string, string[]>) }

  if (!errors.date) {
    const day = body.date
    if (!isRealDay(day)) errors.date = ['Choose a valid date.']
    else if (staff && day < coastDay()) errors.date = ['Choose today or a later date.']
    else if (!staff && day < coastDay(1)) errors.date = ['Choose tomorrow or a later date.']
    else if (day > coastDay(365)) errors.date = ['We take bookings up to a year ahead.']
  }
  if (!errors.adults && !errors.children && Number(body.adults) + Number(body.children) > maxGuests) errors.adults = [tooMany]

  for (const field of Object.keys(errors)) errors[field] = errors[field].map((m) => say(locale, m, { count: maxGuests }))
  return { valid: Object.keys(errors).length === 0, errors }
}
