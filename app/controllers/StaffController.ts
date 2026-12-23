import type { TylixRequest, TylixResponse } from '@tylix/core'
import { validate, required, nullable, isInteger, isString, min, max, maxLength, withMessage } from '@tylix/shared/validation'
import { sendBookingUpdate } from '../mail/BookingMail.js'
import { Booking, type BookingAttributes, type BookingStatus } from '../models/Booking.js'
import { User, type UserAttributes } from '../models/User.js'
import { isStaff } from '../services/StaffAccess.js'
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

async function allowed(req: TylixRequest, res: TylixResponse): Promise<boolean> {
  const user = await User.find((req.user as { userId: number }).userId)
  if (isStaff(user)) return true
  res.status(403).json({ error: 'This page is for staff only.' })
  return false
}

async function withGuests(rows: BookingAttributes[]) {
  const ids = [...new Set(rows.map((b) => b.user_id))]
  const users = ids.length ? ((await User.query().whereIn('id', ids).get()) as unknown as UserAttributes[]) : []
  const byId = new Map(users.map((u) => [u.id, u]))
  return rows.map(({ user_id, ...b }) => ({
    ...b,
    guest_name: byId.get(user_id)?.name ?? 'Deleted account',
    guest_email: byId.get(user_id)?.email ?? null,
  }))
}

export class StaffController {
  /** Every booking from today on, and the latest past ones. */
  async index(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const today = coastDay()
    const coming = (await Booking.where('trip_date', '>=', today).orderBy('trip_date').get()) as unknown as BookingAttributes[]
    const past = (await Booking.where('trip_date', '<', today).orderBy('trip_date', 'DESC').limit(PAST_LIMIT).get()) as unknown as BookingAttributes[]
    return res.json({ today, bookings: await withGuests([...coming, ...past]) })
  }

  async act(req: TylixRequest, res: TylixResponse, action: Action) {
    if (!(await allowed(req, res))) return

    const body = (req.body ?? {}) as Record<string, unknown>
    const { valid, errors } = validate(body, action === 'confirm' ? confirmSchema : { note })
    if (!valid) return res.status(422).json({ errors })

    const booking = (await Booking.find(req.params.id)) as unknown as BookingAttributes | null
    if (!booking) return res.status(404).json({ error: 'Booking not found.' })

    // Only moves on from the expected status, in one statement: a guest
    // cancelling at the same moment, or a second click, can't be overwritten.
    const { from, to } = STEPS[action]
    const values: Record<string, unknown> = { status: to, staff_note: String(body.note ?? '').trim() || null }
    if (action === 'confirm') values.total_price = Number(body.total_price)
    const changed = await Booking.updateWhere({ id: booking.id, status: from }, values)
    if (!changed) return res.status(409).json({ error: 'This booking has changed since you opened the page. Reload to see it.' })

    const updated = (await Booking.find(booking.id)) as unknown as BookingAttributes
    const guest = await User.find(updated.user_id)
    if (guest) void sendBookingUpdate(action, updated, { name: guest.name, email: guest.email })
    return res.json((await withGuests([updated]))[0])
  }
}
