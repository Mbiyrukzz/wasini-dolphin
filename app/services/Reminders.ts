import { sendBookingMail } from '../mail/BookingMail.js'
import { Booking, type BookingAttributes } from '../models/Booking.js'
import { coastDay } from '../validators/BookingValidator.js'

/** From this hour, Kenyan time, on the day before the trip. */
const FROM_HOUR = 9

/** Emails everyone with a confirmed trip tomorrow, once. Returns how many. */
export async function sendReminders(now = new Date()): Promise<number> {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', hourCycle: 'h23' }).format(now))
  if (hour < FROM_HOUR) return 0
  const due = (await Booking.where('trip_date', coastDay(1, now)).where('status', 'confirmed').where('reminded', 0).get()) as unknown as BookingAttributes[]
  let sent = 0
  for (const booking of due) {
    // Claimed first, so two schedulers can't both send it.
    if (!(await Booking.updateWhere({ id: booking.id, reminded: 0, status: 'confirmed' }, { reminded: 1 }))) continue
    if (await sendBookingMail('reminder', booking)) sent++
    else await Booking.updateWhere({ id: booking.id }, { reminded: 0 }) // tried again next time
  }
  return sent
}
