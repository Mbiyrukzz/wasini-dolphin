import type { TylixRequest, TylixResponse } from '@tylix/core'
import { validate, required, nullable, isBoolean, isInteger, isString, max, maxLength, min, oneOf, withMessage } from '@tylix/shared/validation'
import { packages } from '../data/packages.js'
import { sendBookingMail } from '../mail/BookingMail.js'
import { Booking, type BookingAttributes } from '../models/Booking.js'
import { ClosedDay } from '../models/ClosedDay.js'
import { Payment } from '../models/Payment.js'
import { getSite, getTrips, savePhotoOf, toLocale } from '../services/Catalogue.js'
import { closedDays, dayWarning } from '../services/Days.js'
import { mpesaReady } from '../services/Mpesa.js'
import { cardsReady } from '../services/Paystack.js'
import { priceLines, readExtras } from '../services/PriceLines.js'
import { removePhoto, savePhoto } from '../services/Photos.js'
import { say } from '../services/Say.js'
import { depositFor, newReference } from '../services/Trips.js'
import { coastDay, isRealDay, validateBooking } from '../validators/BookingValidator.js'
import { allowed, forStaff } from './StaffController.js'

const MAX_GROUP = 500
const MAX_RANGE = 60

const total = [withMessage(required, 'Enter the total price.'), withMessage(isInteger, 'Enter the price in whole shillings.'), min(0, 'The price can’t be less than 0.'), max(100_000_000, 'That price is too high.')]
const note = [nullable, isString, maxLength(1000, 'Keep the message under 1,000 characters.')]
const paymentSchema = {
  amount: [withMessage(required, 'Enter the amount.'), withMessage(isInteger, 'Enter the amount in whole shillings.'), min(1, 'Enter an amount above 0.'), max(100_000_000, 'That amount is too high.')],
  method: [withMessage(required, 'Choose how it was paid.'), oneOf(['cash', 'mpesa', 'card', 'bank'], 'Choose how it was paid.')],
  receipt: [nullable, isString, maxLength(40, 'Keep the receipt number under 40 characters.')],
  refund: [nullable, isBoolean],
}

const find = async (id: unknown) => (await Booking.find(String(id))) as unknown as BookingAttributes | null
const one = async (b: BookingAttributes) => (await forStaff([b]))[0]
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** What staff do besides answering requests from the website. */
export class DeskController {
  /** A booking taken by phone, WhatsApp or in person. Confirmed at once. */
  async create(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const body = { ...((req.body ?? {}) as Record<string, unknown>) }
    if (String(body.email ?? '').trim() === '') body.email = null
    const [site, trips] = await Promise.all([getSite(), getTrips()])
    const { errors } = validateBooking(body, { trips: trips.map((t) => t.slug), maxGuests: MAX_GROUP, staff: true })
    Object.assign(errors, validate(body, { total_price: total }).errors)
    const [adults, children] = [Number(body.adults), Number(body.children)]
    const wanted = trips.find((t) => t.slug === body.package)
    const extras = wanted?.extras ? readExtras(wanted, body.extras, adults, children) : null
    if (extras?.error && !errors.adults && !errors.children) errors.extras = [say('en', extras.error, { count: wanted?.maxGuests })]
    if (Object.keys(errors).length) return res.status(422).json({ errors })

    const trip = wanted!
    const day = String(body.date)
    if (body.overbook !== true) {
      const warning = await dayWarning(site, day, trip.slug, adults + children)
      if (warning) return res.status(409).json({ code: 'FULL', error: warning })
    }

    const booking = (await Booking.create({
      user_id: null,
      guest_name: String(body.name).trim(),
      guest_email: String(body.email ?? '').trim().toLowerCase() || null,
      locale: toLocale(body.locale),
      reference: newReference(),
      package_slug: trip.slug,
      package_name: trip.name,
      package_name_sw: trip.sw.name,
      departure: body.departure,
      trip_date: day,
      adults,
      children,
      phone: String(body.phone).trim(),
      notes: String(body.notes ?? '').trim() || null,
      total_price: Number(body.total_price),
      price_lines: extras?.counts ? JSON.stringify(priceLines(trip, extras.counts, { adults, children, departure: String(body.departure), resident: false })) : null,
      status: 'confirmed',
      source: 'staff',
      resident: body.resident === true ? 1 : 0,
      reminded: 0,
      thanked: 0,
    })) as unknown as BookingAttributes
    void sendBookingMail('confirm', booking, { amount: mpesaReady() || cardsReady() ? depositFor(booking, site) : 0 })
    return res.status(201).json(await one(booking))
  }

  /** Puts a trip on another day and tells the guest. */
  async move(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const body = (req.body ?? {}) as Record<string, unknown>
    const errors = { ...(validate(body, { note }).errors as Record<string, string[]>) }
    const day = body.date
    if (!isRealDay(day) || day < coastDay() || day > coastDay(365)) errors.date = ['Choose a date from today up to a year ahead.']
    if (Object.keys(errors).length) return res.status(422).json({ errors })

    const booking = await find(req.params.id)
    if (!booking) return res.status(404).json({ error: 'Booking not found.' })
    if (!['requested', 'confirmed'].includes(booking.status)) return res.status(409).json({ error: 'Only open bookings can be moved.' })
    if (booking.trip_date === day) return res.status(422).json({ errors: { date: ['The trip is already on that day.'] } })
    if (body.overbook !== true) {
      const warning = await dayWarning(await getSite(), String(day), booking.package_slug, booking.adults + booking.children, booking.id)
      if (warning) return res.status(409).json({ code: 'FULL', error: warning })
    }

    const values: Record<string, unknown> = { trip_date: day, reminded: 0, thanked: 0 }
    const text = String(body.note ?? '').trim()
    if (text) values.staff_note = text
    // Only if nothing changed in the meantime.
    const changed = await Booking.updateWhere({ id: booking.id, status: booking.status, trip_date: booking.trip_date }, values)
    if (!changed) return res.status(409).json({ error: 'This booking has changed since you opened the page. Reload to see it.' })
    const updated = (await find(booking.id))!
    void sendBookingMail('move', updated, { from: booking.trip_date })
    return res.json(await one(updated))
  }

  /** Money that didn't come through the website, or was given back. */
  async addPayment(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const body = (req.body ?? {}) as Record<string, unknown>
    const { valid, errors } = validate(body, paymentSchema)
    if (!valid) return res.status(422).json({ errors })
    const booking = await find(req.params.id)
    if (!booking) return res.status(404).json({ error: 'Booking not found.' })
    const amount = Number(body.amount)
    const { paid } = await one(booking)
    if (body.refund === true && amount > paid) return res.status(422).json({ errors: { amount: [`They have paid KES ${paid.toLocaleString('en-KE')}, so you can’t give back more.`] } })
    await Payment.create({
      booking_id: booking.id, amount: body.refund === true ? -amount : amount, method: body.method, status: 'paid',
      receipt: String(body.receipt ?? '').trim() || null, detail: 'Entered by staff', asked_at: String(Date.now()),
    })
    return res.json(await one(booking))
  }

  // ── Days without trips ───────────────────────────────────────────────

  async closed(req: TylixRequest, res: TylixResponse) {
    if (await allowed(req, res)) return res.json({ today: coastDay(), days: await closedDays() })
  }

  async close(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const body = (req.body ?? {}) as Record<string, unknown>
    const errors = { ...(validate(body, { reason: [nullable, isString, maxLength(200, 'Keep the reason under 200 characters.')] }).errors as Record<string, string[]>) }
    const from = body.from
    const to = body.to || from
    if (!isRealDay(from) || from < coastDay()) errors.from = ['Choose today or a later date.']
    else if (!isRealDay(to) || to < from) errors.to = ['Choose the same day or a later one.']
    else if (to >= addDays(from, MAX_RANGE)) errors.to = [`Close up to ${MAX_RANGE} days at a time.`]
    if (Object.keys(errors).length) return res.status(422).json({ errors })

    const reason = String(body.reason ?? '').trim() || null
    const days: string[] = []
    for (let day = String(from); day <= String(to); day = addDays(day, 1)) days.push(day)
    for (const day of days) await ClosedDay.updateOrCreate({ day }, { reason })
    const open = await Booking.query().whereIn('trip_date', days).whereIn('status', ['requested', 'confirmed']).get()
    return res.json({ today: coastDay(), days: await closedDays(), bookings: open.length })
  }

  async reopen(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    await ClosedDay.query().where('day', String(req.params.day)).delete()
    return res.json({ today: coastDay(), days: await closedDays() })
  }

  // ── Trip photos ──────────────────────────────────────────────────────

  async photo(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const slug = String(req.params.slug)
    if (!packages.some((p) => p.slug === slug)) return res.status(404).json({ error: 'Trip not found.' })
    const body = (req.body ?? {}) as Record<string, unknown>
    const words = [isString, maxLength(200, 'Keep it under 200 characters.')]
    const { valid, errors } = validate(body, { alt: [withMessage(required, 'Say what the photo shows, for guests who can’t see it.'), ...words], altSw: [nullable, ...words] })
    if (!valid) return res.status(422).json({ errors })
    const saved = await savePhoto(body.data)
    if ('error' in saved) return res.status(422).json({ errors: { data: [saved.error] } })
    await removePhoto(await savePhotoOf(slug, { image: saved.url, alt: String(body.alt).trim(), altSw: String(body.altSw ?? '').trim() }))
    return res.json((await getTrips()).find((t) => t.slug === slug))
  }

  async removePhoto(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const slug = String(req.params.slug)
    if (!packages.some((p) => p.slug === slug)) return res.status(404).json({ error: 'Trip not found.' })
    await removePhoto(await savePhotoOf(slug, null))
    return res.json((await getTrips()).find((t) => t.slug === slug))
  }
}
