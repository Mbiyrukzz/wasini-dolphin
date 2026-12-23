import { Mailable, type MailConfig } from '@tylix/mail'
import { loadConfig } from '@tylix/shared'
import type { BookingAttributes } from '../models/Booking.js'

interface Guest {
  name: string
  email: string
}

type Kind = 'received' | 'new' | 'cancelled' | 'confirm' | 'decline' | 'cancel'

class BookingMail extends Mailable {
  constructor(private kind: Kind, private booking: BookingAttributes, private guest: Guest) {
    super()
  }

  build() {
    const b = this.booking
    const text = {
      received: {
        subject: `We have your booking request ${b.reference}`,
        heading: `Thank you, ${this.guest.name}`,
        intro: 'We have your request. We will contact you to confirm the date, the price and where to meet. Please wait for that before you travel.',
      },
      new: {
        subject: `New booking request ${b.reference}: ${b.package_name}, ${b.trip_date}`,
        heading: 'New booking request',
        intro: 'A guest asked for this trip on the website. Contact them to confirm it.',
      },
      cancelled: {
        subject: `Booking ${b.reference} was cancelled by the guest`,
        heading: 'Booking cancelled',
        intro: 'The guest cancelled this trip on the website.',
      },
      confirm: {
        subject: `Your trip is confirmed: ${b.package_name}, ${b.trip_date}`,
        heading: `See you on board, ${this.guest.name}`,
        intro: 'Your trip is confirmed. Here are the details.',
      },
      decline: {
        subject: `We can't take your booking ${b.reference}`,
        heading: `Sorry, ${this.guest.name}`,
        intro: 'We can’t run this trip for you on the day you asked for. You are welcome to book another day.',
      },
      cancel: {
        subject: `Your trip on ${b.trip_date} is cancelled`,
        heading: `Sorry, ${this.guest.name}`,
        intro: 'We had to cancel this trip. Please do not travel for it.',
      },
    }[this.kind]

    return {
      subject: text.subject,
      view: 'booking',
      data: {
        heading: text.heading,
        intro: text.intro,
        reference: b.reference,
        trip: b.package_name,
        date: b.trip_date,
        departure: b.departure,
        guests: `${b.adults} adult${b.adults === 1 ? '' : 's'}${b.children ? `, ${b.children} child${b.children === 1 ? '' : 'ren'}` : ''}`,
        price: b.total_price == null ? 'To be confirmed' : `KES ${b.total_price.toLocaleString('en-KE')}`,
        guestName: this.guest.name,
        guestEmail: this.guest.email,
        phone: b.phone,
        notes: b.notes || 'None',
        staffNote: b.staff_note || '',
      },
    }
  }
}

async function send(kind: Kind, to: string, booking: BookingAttributes, guest: Guest) {
  try {
    const config = await loadConfig(process.cwd(), 'typescript')
    await new BookingMail(kind, booking, guest).send(to, config.mail as unknown as MailConfig)
  } catch (err) {
    // The booking is saved either way; a mail problem must not lose it.
    console.error(`Booking email "${kind}" for ${booking.reference} failed:`, err)
  }
}

/** Tells the guest, and the office when BOOKINGS_EMAIL is set in .env. */
export async function sendBookingReceived(booking: BookingAttributes, guest: Guest) {
  const office = process.env.BOOKINGS_EMAIL
  await Promise.all([send('received', guest.email, booking, guest), office ? send('new', office, booking, guest) : null])
}

export async function sendBookingCancelled(booking: BookingAttributes, guest: Guest) {
  const office = process.env.BOOKINGS_EMAIL
  if (office) await send('cancelled', office, booking, guest)
}

/** Tells the guest what staff decided. */
export async function sendBookingUpdate(kind: 'confirm' | 'decline' | 'cancel', booking: BookingAttributes, guest: Guest) {
  await send(kind, guest.email, booking, guest)
}
