import { validate, required, nullable, isInteger, isString, matches, max, maxLength, min, withMessage } from '@tylix/shared/validation'
import { say } from '../services/Say.js'
import { guestSchema } from './BookingValidator.js'

type Errors = Record<string, string[]>

const schemas = {
  message: {
    ...guestSchema,
    phone: [nullable, isString, matches(/^\+?[\d\s()-]{7,30}$/, 'Enter a valid phone number.')],
    body: [withMessage(required, 'Write your message.'), isString, maxLength(3000, 'Keep your message under 3,000 characters.')],
  },
  review: {
    ...guestSchema,
    rating: [withMessage(required, 'Choose how many stars.'), withMessage(isInteger, 'Choose how many stars.'), min(1, 'Choose how many stars.'), max(5, 'Choose how many stars.')],
    body: [withMessage(required, 'Write your review.'), isString, maxLength(1500, 'Keep your review under 1,500 characters.')],
  },
}

/** Checks what was sent with the contact or review form. Spaces alone count as empty. */
export function validateLetter(kind: keyof typeof schemas, data: unknown, locale: string): { value: Record<string, unknown>; errors: Errors | null } {
  const value = Object.fromEntries(
    Object.entries((data ?? {}) as Record<string, unknown>).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v]),
  )
  const found = validate(value, schemas[kind]).errors as Errors
  const errors = Object.fromEntries(Object.entries(found).map(([field, list]) => [field, list.map((m) => say(locale, m))]))
  return { value, errors: Object.keys(errors).length ? errors : null }
}
