import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { packages } from '../data/packages.js'
import type { Site } from '../data/site.js'
import { Booking, type BookingAttributes } from '../models/Booking.js'
import { Payment, type PaymentAttributes } from '../models/Payment.js'
import { User } from '../models/User.js'
import { coastDay } from '../validators/BookingValidator.js'
import { mpesaReady } from './Mpesa.js'
import { cardsReady } from './Paystack.js'
import { showLines } from './PriceLines.js'

// No look-alike characters: references get read out over the phone.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function newReference(): string {
  let code = ''
  for (let i = 0; i < 6; i++) code += ALPHABET[randomInt(ALPHABET.length)]
  return `WD1-${code}`
}

/** A keyed hash of `text`: only this server can make it. */
export function sign(text: string): string {
  const secret = process.env.AUTH_SECRET
  if (!secret) throw new Error('AUTH_SECRET is not set')
  return createHmac('sha256', secret).update(text).digest('base64url')
}

export function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** The private link to a booking. Whoever has it can see, pay and cancel. */
export function tripToken(b: BookingAttributes): string {
  return `${b.reference}.${sign(`trip:${b.id}:${b.reference}`).slice(0, 32)}`
}

export function tripUrl(b: BookingAttributes): string {
  return `${(process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/trip/${tripToken(b)}`
}

export async function bookingByToken(token: unknown): Promise<BookingAttributes | null> {
  const reference = String(token ?? '').split('.')[0]
  if (!/^WD1-[A-Z2-9]{6}$/.test(reference)) return null
  const booking = (await Booking.where('reference', reference).first()) as unknown as BookingAttributes | null
  return booking && sameText(tripToken(booking), String(token)) ? booking : null
}

/** Name and email of whoever booked, with or without an account. */
export async function guestOf(b: BookingAttributes): Promise<{ name: string; email: string } | null> {
  if (b.guest_email) return { name: b.guest_name ?? '', email: b.guest_email }
  const user = b.user_id ? await User.find(b.user_id) : null
  return user ? { name: user.name, email: user.email } : null
}

const onBoat = packages.filter((p) => p.usesBoat).map((p) => p.slug)

/** Guests already confirmed on the boat that day, one booking left out. */
export async function seatsTaken(day: string, except = 0): Promise<number> {
  const rows = (await Booking.where('trip_date', day).where('status', 'confirmed').get()) as unknown as BookingAttributes[]
  return rows.filter((b) => b.id !== except && onBoat.includes(b.package_slug)).reduce((n, b) => n + b.adults + b.children, 0)
}

/** Seats free that day, or null when the limit isn't set or doesn't apply. */
export async function seatsLeft(site: Site, day: string, slug: string, except = 0): Promise<number | null> {
  if (site.seats == null || !onBoat.includes(slug)) return null
  return Math.max(0, site.seats - (await seatsTaken(day, except)))
}

/** The trip's name in the language the guest booked in. */
export function tripName(b: BookingAttributes, locale = b.locale): string {
  return (locale === 'sw' && b.package_name_sw) || b.package_name
}

export function depositFor(b: BookingAttributes, site: Site): number {
  if (!b.total_price || !site.depositPercent) return 0
  return Math.ceil((b.total_price * site.depositPercent) / 100)
}

export async function paymentsFor(ids: number[]): Promise<Map<number, PaymentAttributes[]>> {
  const map = new Map<number, PaymentAttributes[]>()
  if (!ids.length) return map
  const rows = (await Payment.query().whereIn('booking_id', ids).orderBy('id').get()) as unknown as PaymentAttributes[]
  for (const row of rows) map.set(row.booking_id, [...(map.get(row.booking_id) ?? []), row])
  return map
}

/** A booking as its own guest may see it. */
export function present(b: BookingAttributes, site: Site, payments: PaymentAttributes[] = []) {
  const { user_id, reminded, thanked, source, guest_name, guest_email, package_name_sw, price_lines, ...rest } = b
  const paid = payments.filter((p) => p.status === 'paid')
  const deposit = depositFor(b, site)
  const open = b.trip_date >= coastDay(1)
  const payable = b.status === 'confirmed' && b.trip_date >= coastDay() && deposit > 0 && paid.length === 0
  // A card receipt goes to an email address, so cards need one.
  const payWith = payable ? [...(mpesaReady() ? ['mpesa'] : []), ...(cardsReady() && (guest_email || user_id) ? ['card'] : [])] : []
  return {
    ...rest,
    package_name: tripName(b),
    lines: showLines(b, b.locale),
    token: tripToken(b),
    can_cancel: (b.status === 'requested' || b.status === 'confirmed') && open,
    deposit,
    paid: paid.reduce((n, p) => n + p.amount, 0),
    receipt: paid[0]?.receipt ?? null,
    pay_with: payWith,
    can_pay: payWith.length > 0,
    payment: payments.at(-1)?.status ?? null,
    payment_method: payments.at(-1)?.method ?? null,
  }
}
