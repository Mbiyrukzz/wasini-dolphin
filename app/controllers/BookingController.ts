import { createRateLimiter } from '@tylix/core'
import type { TylixRequest, TylixResponse } from '@tylix/core'
import { sendBookingMail } from '../mail/BookingMail.js'
import { Booking, type BookingAttributes } from '../models/Booking.js'
import { User, type UserAttributes } from '../models/User.js'
import { departures, findTrip, getSite, getTrips, hasLocalPrice, inLanguage, maxGuests, quote, toLocale } from '../services/Catalogue.js'
import { isClosed } from '../services/Days.js'
import { priceLines, readExtras, sumOf } from '../services/PriceLines.js'
import { payDeposit, payDepositByCard, refreshPayment } from '../services/Deposits.js'
import { publishedReviews } from '../services/Reviews.js'
import { say } from '../services/Say.js'
import { bookingByToken, newReference, paymentsFor, present, seatsLeft } from '../services/Trips.js'
import { coastDay, isRealDay, validateBooking } from '../validators/BookingValidator.js'

const HOUR = 60 * 60 * 1000
const HOME_REVIEWS = 9
const accountLimiter = createRateLimiter({ name: 'booking', max: 10, windowMs: HOUR, store: 'shared' })
const ipLimiter = createRateLimiter({ name: 'booking-ip', max: 15, windowMs: HOUR, store: 'shared' })
const emailLimiter = createRateLimiter({ name: 'booking-email', max: 5, windowMs: HOUR, store: 'shared' })
const tokenLimiter = createRateLimiter({ name: 'trip-link-ip', max: 300, windowMs: HOUR, store: 'shared' })
const payLimiter = createRateLimiter({ name: 'deposit', max: 6, windowMs: HOUR, store: 'shared' })

const ipOf = (req: TylixRequest) => (req as unknown as { ip?: string }).ip ?? 'unknown'

async function currentUser(req: TylixRequest): Promise<UserAttributes | null> {
  return User.find((req.user as { userId: number }).userId)
}

/** Theirs by account, or by an email address they have confirmed. */
function owns(user: UserAttributes, b: BookingAttributes): boolean {
  return b.user_id === user.id || (!!user.email_verified_at && b.user_id == null && b.guest_email === user.email)
}

async function answer(res: TylixResponse, b: BookingAttributes, status = 200) {
  const site = await getSite()
  return res.status(status).json(present(b, site, (await paymentsFor([b.id])).get(b.id)))
}

export class BookingController {
  /** Everything the public pages need, in one language. */
  async catalogue(req: TylixRequest, res: TylixResponse) {
    const locale = toLocale(req.query?.lang)
    const [site, trips, guestReviews] = await Promise.all([getSite(), getTrips(), publishedReviews(HOME_REVIEWS)])
    const { depositPercent, seats, ...shown } = site
    return res.json({
      site: { ...shown, reviews: [...guestReviews, ...shown.reviews].slice(0, HOME_REVIEWS) },
      packages: trips.filter((t) => !t.hidden).map((t) => inLanguage(t, locale)),
      departures,
      maxGuests: maxGuests(site),
      firstDay: coastDay(1),
      lastDay: coastDay(365),
      origin: (process.env.APP_URL ?? '').replace(/\/$/, ''),
    })
  }

  async package(req: TylixRequest, res: TylixResponse) {
    const trip = await findTrip(req.params.slug)
    return trip ? res.json(inLanguage(trip, toLocale(req.query?.lang))) : res.status(404).json({ error: 'Trip not found.' })
  }

  /** Seats free on a day. left is null when no limit is set. */
  async availability(req: TylixRequest, res: TylixResponse) {
    const day = req.query?.date
    if (!isRealDay(day)) return res.status(422).json({ error: 'Choose a valid date.' })
    if (await isClosed(day)) return res.json({ closed: true, left: 0 })
    return res.json({ closed: false, left: await seatsLeft(await getSite(), day, String(req.query?.package ?? '')) })
  }

  async index(req: TylixRequest, res: TylixResponse) {
    const user = await currentUser(req)
    if (!user) return res.status(401).json({ error: 'Log in to see your trips.' })
    const [mine, asGuest, site] = await Promise.all([
      Booking.where('user_id', user.id).get(),
      user.email_verified_at ? Booking.where('guest_email', user.email).whereNull('user_id').get() : [],
      getSite(),
    ])
    const rows = [...mine, ...asGuest] as unknown as BookingAttributes[]
    rows.sort((a, b) => b.trip_date.localeCompare(a.trip_date) || b.id - a.id)
    const payments = await paymentsFor(rows.map((b) => b.id))
    return res.json(rows.map((b) => present(b, site, payments.get(b.id))))
  }

  /** Booking with an account. */
  async store(req: TylixRequest, res: TylixResponse) {
    const user = await currentUser(req)
    if (!user) return res.status(401).json({ error: 'Log in to book a trip.' })
    return this.book(req, res, user)
  }

  /** Booking without one: a name and an email address are enough. */
  async storeGuest(req: TylixRequest, res: TylixResponse) {
    return this.book(req, res, null)
  }

  private async book(req: TylixRequest, res: TylixResponse, user: UserAttributes | null) {
    const body = (req.body ?? {}) as Record<string, unknown>
    const locale = toLocale(body.locale)
    const [site, trips] = await Promise.all([getSite(), getTrips()])
    const onSale = trips.filter((t) => !t.hidden)
    const { errors } = validateBooking(body, { trips: onSale.map((t) => t.slug), maxGuests: maxGuests(site), guest: !user, locale })
    const adults = Number(body.adults)
    const children = Number(body.children)
    const wanted = onSale.find((t) => t.slug === body.package)
    const extras = wanted?.extras ? readExtras(wanted, body.extras, adults, children) : null
    if (extras?.error && !errors.adults && !errors.children) errors.extras = [say(locale, extras.error, { count: wanted?.maxGuests })]
    if (Object.keys(errors).length) return res.status(422).json({ errors })

    const trip = wanted!
    const day = String(body.date)

    if (await isClosed(day)) return res.status(422).json({ errors: { date: [say(locale, 'We have no trips that day. Choose another date.')] } })
    const left = await seatsLeft(site, day, trip.slug)
    if (left !== null && adults + children > left) {
      const message = left === 0 ? 'The boat is full that day. Choose another date.' : 'Only {count} seats are left that day. Choose another date or a smaller group.'
      return res.status(422).json({ errors: { date: [say(locale, message, { count: left })] } })
    }

    const email = user ? user.email : String(body.email).trim().toLowerCase()
    const limits = user ? [await accountLimiter(String(user.id))] : [await ipLimiter(ipOf(req)), await emailLimiter(email)]
    if (limits.some((l) => !l.allowed)) return res.status(429).json({ error: say(locale, 'That is a lot of bookings at once. Try again in an hour.') })

    // The price always comes from our list, never from the request.
    const resident = body.resident === true && hasLocalPrice(trip)
    const group = { adults, children, departure: String(body.departure), resident }
    const lines = extras?.counts ? priceLines(trip, extras.counts, group) : null
    const sum = lines && sumOf(lines)
    // Dollars, or something without a price yet: staff set the total in shillings.
    const price = sum ? { kes: sum.open || sum.usd ? null : sum.kes, usd: null } : quote(trip, group)

    const booking = (await Booking.create({
      user_id: user?.id ?? null,
      guest_name: user ? user.name : String(body.name).trim(),
      guest_email: email,
      locale,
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
      total_price: price.kes,
      quote_usd: price.usd,
      price_lines: lines && JSON.stringify(lines),
      resident: resident ? 1 : 0,
      status: 'requested',
      reminded: 0,
    })) as unknown as BookingAttributes

    // Not awaited: a slow mail server must not hold up the answer.
    void sendBookingMail('received', booking)
    void sendBookingMail('office-new', booking)
    return answer(res, booking, 201)
  }

  async cancel(req: TylixRequest, res: TylixResponse) {
    const [user, booking] = await Promise.all([currentUser(req), Booking.find(req.params.id) as Promise<unknown>])
    // Someone else's booking looks the same as one that doesn't exist.
    if (!user || !booking || !owns(user, booking as BookingAttributes)) return res.status(404).json({ error: 'Booking not found.' })
    return this.cancelBooking(res, booking as BookingAttributes)
  }

  private async cancelBooking(res: TylixResponse, booking: BookingAttributes) {
    if (!present(booking, await getSite()).can_cancel) return res.status(409).json({ error: say(booking.locale, 'This booking can no longer be cancelled online.') })
    // Only if staff haven't changed it in the meantime.
    const changed = await Booking.updateWhere({ id: booking.id, status: booking.status }, { status: 'cancelled' })
    if (!changed) return res.status(409).json({ error: say(booking.locale, 'This booking has just changed. Reload the page and try again.') })
    const updated = (await Booking.find(booking.id)) as unknown as BookingAttributes
    void sendBookingMail('office-cancelled', updated)
    return answer(res, updated)
  }

  // ── The private link: /trip/<token> ──────────────────────────────────

  private async linked(req: TylixRequest, res: TylixResponse): Promise<BookingAttributes | null> {
    if (!(await tokenLimiter(ipOf(req))).allowed) {
      res.status(429).json({ error: 'Too many requests. Wait a few minutes and try again.' })
      return null
    }
    const booking = await bookingByToken(req.params.token)
    if (!booking) res.status(404).json({ error: 'Booking not found.' })
    return booking
  }

  async showLinked(req: TylixRequest, res: TylixResponse) {
    const booking = await this.linked(req, res)
    if (!booking) return
    await refreshPayment(booking)
    return answer(res, booking)
  }

  async cancelLinked(req: TylixRequest, res: TylixResponse) {
    const booking = await this.linked(req, res)
    if (booking) return this.cancelBooking(res, booking)
  }

  async payLinked(req: TylixRequest, res: TylixResponse) {
    const booking = await this.linked(req, res)
    if (!booking) return
    if (!(await payLimiter(String(booking.id))).allowed) return res.status(429).json({ error: say(booking.locale, 'Too many tries. Wait an hour, or contact us.') })
    const { status, error } = await payDeposit(booking, (req.body as { phone?: unknown } | null)?.phone)
    if (error) return res.status(status).json({ error: say(booking.locale, error) })
    return answer(res, booking, status)
  }

  /** Answers with the card page to go to. */
  async cardLinked(req: TylixRequest, res: TylixResponse) {
    const booking = await this.linked(req, res)
    if (!booking) return
    if (!(await payLimiter(String(booking.id))).allowed) return res.status(429).json({ error: say(booking.locale, 'Too many tries. Wait an hour, or contact us.') })
    const { status, error, url } = await payDepositByCard(booking)
    return res.status(status).json(error ? { error: say(booking.locale, error) } : { url })
  }
}
