import { sendBookingMail } from '../mail/BookingMail.js'
import { Booking, type BookingAttributes } from '../models/Booking.js'
import { coastDay } from '../validators/BookingValidator.js'
import { getSite } from './Catalogue.js'

/** Mail goes out from this hour, Kenyan time. */
const FROM_HOUR = 9

const early = (now: Date) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', hourCycle: 'h23' }).format(now)) < FROM_HOUR

/** One email to everyone with a confirmed trip on `day`, once. */
async function sendOnce(kind: 'reminder' | 'thanks', day: string, mark: 'reminded' | 'thanked'): Promise<number> {
  const due = (await Booking.where('trip_date', day).where('status', 'confirmed').where(mark, 0).get()) as unknown as BookingAttributes[]
  let sent = 0
  for (const booking of due) {
    // Phone bookings may have no email address.
    if (!booking.guest_email && !booking.user_id) continue
    // Claimed first, so two schedulers can't both send it.
    if (!(await Booking.updateWhere({ id: booking.id, [mark]: 0, status: 'confirmed', trip_date: day }, { [mark]: 1 }))) continue
    if (await sendBookingMail(kind, booking)) sent++
    else await Booking.updateWhere({ id: booking.id }, { [mark]: 0 }) // tried again next time
  }
  return sent
}

/** The day before the trip. Returns how many went out. */
export async function sendReminders(now = new Date()): Promise<number> {
  return early(now) ? 0 : sendOnce('reminder', coastDay(1, now), 'reminded')
}

/** The day after, once there is somewhere to leave a review. */
export async function sendThanks(now = new Date()): Promise<number> {
  const { googleReviews, tripadvisor } = await getSite()
  return early(now) || !(googleReviews || tripadvisor) ? 0 : sendOnce('thanks', coastDay(-1, now), 'thanked')
}
