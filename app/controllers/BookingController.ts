import { randomInt } from 'node:crypto'
import { createRateLimiter } from '@tylix/core'
import type { TylixRequest, TylixResponse } from '@tylix/core'
import { departures, findPackage, packages, MAX_GUESTS } from '../data/packages.js'
import { site } from '../data/site.js'
import { sendBookingCancelled, sendBookingReceived } from '../mail/BookingMail.js'
import { Booking, type BookingAttributes } from '../models/Booking.js'
import { User } from '../models/User.js'
import { coastDay, validateBooking } from '../validators/BookingValidator.js'

// No look-alike characters: references get read out over the phone.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const bookingLimiter = createRateLimiter({ name: 'booking', max: 10, windowMs: 60 * 60 * 1000, store: 'shared' })

function newReference(): string {
  let code = ''
  for (let i = 0; i < 6; i++) code += ALPHABET[randomInt(ALPHABET.length)]
  return `WD1-${code}`
}

function userId(req: TylixRequest): number {
  return (req.user as { userId: number }).userId
}

function present(b: BookingAttributes) {
  const { user_id, ...rest } = b
  return { ...rest, can_cancel: (b.status === 'requested' || b.status === 'confirmed') && b.trip_date >= coastDay(1) }
}

export class BookingController {
  /** Everything the public pages need. */
  async catalogue(_req: TylixRequest, res: TylixResponse) {
    return res.json({ site, packages, departures, maxGuests: MAX_GUESTS, firstDay: coastDay(1), lastDay: coastDay(365) })
  }

  async package(req: TylixRequest, res: TylixResponse) {
    const trip = findPackage(req.params.slug)
    return trip ? res.json(trip) : res.status(404).json({ error: 'Trip not found.' })
  }

  async index(req: TylixRequest, res: TylixResponse) {
    const rows = (await Booking.where('user_id', userId(req)).get()) as unknown as BookingAttributes[]
    rows.sort((a, b) => b.trip_date.localeCompare(a.trip_date) || b.id - a.id)
    return res.json(rows.map(present))
  }

  async store(req: TylixRequest, res: TylixResponse) {
    const id = userId(req)
    const { valid, errors } = validateBooking(req.body)
    if (!valid) return res.status(422).json({ errors })

    const user = await User.find(id)
    if (!user) return res.status(401).json({ error: 'Log in to book a trip.' })

    const limit = await bookingLimiter(String(id))
    if (!limit.allowed) return res.status(429).json({ error: 'That is a lot of bookings at once. Try again in an hour.' })

    const trip = findPackage(req.body.package)!
    const adults = Number(req.body.adults)
    const children = Number(req.body.children)
    // The price always comes from our list, never from the request.
    const total =
      trip.priceAdult == null || (children > 0 && trip.priceChild == null)
        ? null
        : adults * trip.priceAdult + children * (trip.priceChild ?? 0)

    const booking = (await Booking.create({
      user_id: id,
      reference: newReference(),
      package_slug: trip.slug,
      package_name: trip.name,
      departure: req.body.departure,
      trip_date: req.body.date,
      adults,
      children,
      phone: String(req.body.phone).trim(),
      notes: String(req.body.notes ?? '').trim() || null,
      total_price: total,
      status: 'requested',
    })) as unknown as BookingAttributes

    // Not awaited: a slow mail server must not hold up the answer.
    void sendBookingReceived(booking, { name: user.name, email: user.email })
    return res.status(201).json(present(booking))
  }

  async cancel(req: TylixRequest, res: TylixResponse) {
    const booking = (await Booking.find(req.params.id)) as unknown as BookingAttributes | null
    // Someone else's booking looks the same as one that doesn't exist.
    if (!booking || booking.user_id !== userId(req)) return res.status(404).json({ error: 'Booking not found.' })
    if (!present(booking).can_cancel) return res.status(409).json({ error: 'This booking can no longer be cancelled online.' })

    // Only if staff haven't changed it in the meantime.
    const changed = await Booking.updateWhere({ id: booking.id, status: booking.status }, { status: 'cancelled' })
    if (!changed) return res.status(409).json({ error: 'This booking has just changed. Reload the page and try again.' })
    const updated = (await Booking.find(booking.id)) as unknown as BookingAttributes
    const user = await User.find(booking.user_id)
    if (user) void sendBookingCancelled(updated, { name: user.name, email: user.email })
    return res.json(present(updated))
  }
}
