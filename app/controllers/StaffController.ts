import type { TylixRequest, TylixResponse } from '@tylix/core'
import { validate, required, nullable, isInteger, isString, min, max, maxLength, withMessage } from '@tylix/shared/validation'
import { packages } from '../data/packages.js'
import { sendBookingMail } from '../mail/BookingMail.js'
import { Booking, type BookingAttributes, type BookingStatus } from '../models/Booking.js'
import { User, type UserAttributes } from '../models/User.js'
import { departures, getSite, getTrips, saveSite, saveTrip } from '../services/Catalogue.js'
import { mpesaReady } from '../services/Mpesa.js'
import { showLines } from '../services/PriceLines.js'
import { isStaff } from '../services/StaffAccess.js'
import { closedDays, dayWarning } from '../services/Days.js'
import { cardsReady } from '../services/Paystack.js'
import { depositFor, paymentsFor, tripToken } from '../services/Trips.js'
import { validateSite, validateTrip } from '../validators/SettingsValidator.js'
import { coastDay } from '../validators/BookingValidator.js'

type Action = 'confirm' | 'decline' | 'cancel'

// What staff can do, and which status a booking must have for it.
const STEPS: Record<Action, { from: BookingStatus; to: BookingStatus }> = {
  confirm: { from: 'requested', to: 'confirmed' },
  decline: { from: 'requested', to: 'declined' },
  cancel: { from: 'confirmed', to: 'cancelled' },
}

const PAST_LIMIT = 200

const note = [nullable, isString, maxLength(1000, 'Keep the message under 1,000 characters.')]
const confirmSchema = {
  total_price: [withMessage(required, 'Enter the total price.'), withMessage(isInteger, 'Enter the price in whole shillings.'), min(0, 'The price can’t be less than 0.'), max(100_000_000, 'That price is too high.')],
  note,
}

export async function allowed(req: TylixRequest, res: TylixResponse): Promise<boolean> {
  const user = await User.find((req.user as { userId: number }).userId)
  if (isStaff(user)) return true
  res.status(403).json({ error: 'This page is for staff only.' })
  return false
}

export async function forStaff(rows: BookingAttributes[]) {
  // Bookings from before guests could book keep their name on the account.
  const ids = [...new Set(rows.filter((b) => !b.guest_email && b.user_id).map((b) => b.user_id as number))]
  const users = ids.length ? ((await User.query().whereIn('id', ids).get()) as unknown as UserAttributes[]) : []
  const byId = new Map(users.map((u) => [u.id, u]))
  const payments = await paymentsFor(rows.map((b) => b.id))
  return rows.map(({ user_id, reminded, thanked, price_lines, ...b }) => {
    const user = user_id ? byId.get(user_id) : undefined
    return {
      ...b,
      guest_name: b.guest_name ?? user?.name ?? 'Deleted account',
      guest_email: b.guest_email ?? user?.email ?? null,
      paid: (payments.get(b.id) ?? []).filter((p) => p.status === 'paid').reduce((n, p) => n + p.amount, 0),
      receipt: payments.get(b.id)?.find((p) => p.status === 'paid')?.receipt ?? null,
      uses_boat: packages.find((p) => p.slug === b.package_slug)?.usesBoat ?? true,
      lines: showLines({ price_lines }, 'en'),
      token: tripToken({ user_id, reminded, thanked, price_lines, ...b }),
    }
  })
}

export class StaffController {
  /** Every booking from today on, and the latest past ones. */
  async index(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const today = coastDay()
    const coming = (await Booking.where('trip_date', '>=', today).orderBy('trip_date').get()) as unknown as BookingAttributes[]
    const past = (await Booking.where('trip_date', '<', today).orderBy('trip_date', 'DESC').limit(PAST_LIMIT).get()) as unknown as BookingAttributes[]
    const { seats, usdRate } = await getSite()
    return res.json({ today, seats, usdRate, closed: (await closedDays()).map((d) => d.day), bookings: await forStaff([...coming, ...past]) })
  }

  async act(req: TylixRequest, res: TylixResponse, action: Action) {
    if (!(await allowed(req, res))) return

    const body = (req.body ?? {}) as Record<string, unknown>
    const { valid, errors } = validate(body, action === 'confirm' ? confirmSchema : { note })
    if (!valid) return res.status(422).json({ errors })

    const booking = (await Booking.find(req.params.id)) as unknown as BookingAttributes | null
    if (!booking) return res.status(404).json({ error: 'Booking not found.' })

    const site = await getSite()
    if (action === 'confirm' && booking.status === 'requested' && body.overbook !== true) {
      const warning = await dayWarning(site, booking.trip_date, booking.package_slug, booking.adults + booking.children, booking.id)
      if (warning) return res.status(409).json({ code: 'FULL', error: warning })
    }

    // Only moves on from the expected status, in one statement: a guest
    // cancelling at the same moment, or a second click, can't be overwritten.
    const { from, to } = STEPS[action]
    const values: Record<string, unknown> = { status: to, staff_note: String(body.note ?? '').trim() || null }
    if (action === 'confirm') values.total_price = Number(body.total_price)
    const changed = await Booking.updateWhere({ id: booking.id, status: from }, values)
    if (!changed) return res.status(409).json({ error: 'This booking has changed since you opened the page. Reload to see it.' })

    const updated = (await Booking.find(booking.id)) as unknown as BookingAttributes
    void sendBookingMail(action, updated, { amount: mpesaReady() || cardsReady() ? depositFor(updated, site) : 0 })
    return res.json((await forStaff([updated]))[0])
  }

  // ── Trips, prices and business details ───────────────────────────────

  async settings(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    return res.json({ site: await getSite(), trips: await getTrips(), departures, mpesa: mpesaReady() || cardsReady() })
  }

  async updateSite(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const { value, errors } = validateSite(req.body)
    if (!value) return res.status(422).json({ errors })
    await saveSite(value)
    return res.json(await getSite())
  }

  async updateTrip(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const slug = String(req.params.slug)
    if (!packages.some((p) => p.slug === slug)) return res.status(404).json({ error: 'Trip not found.' })
    const { value, errors } = validateTrip(req.body)
    if (!value) return res.status(422).json({ errors })
    await saveTrip(slug, value)
    return res.json((await getTrips()).find((t) => t.slug === slug))
  }
}
