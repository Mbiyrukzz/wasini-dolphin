import { Mailable, type MailConfig } from '@tylix/mail'
import { loadConfig } from '@tylix/shared'
import { packages } from '../data/packages.js'
import type { BookingAttributes } from '../models/Booking.js'
import { dayText, say } from '../services/Say.js'
import { guestOf, tripName, tripUrl } from '../services/Trips.js'

type GuestKind = 'received' | 'confirm' | 'decline' | 'cancel' | 'paid' | 'reminder'
type OfficeKind = 'office-new' | 'office-cancelled' | 'office-paid'
type Kind = GuestKind | OfficeKind

interface Extra {
  /** Deposit still to pay, or the amount just paid, in KES. */
  amount?: number
  receipt?: string | null
}

const TEXT: Record<Kind, { subject: string; heading: string; intro: string }> = {
  received: {
    subject: 'We have your booking request {reference}',
    heading: 'Thank you, {name}',
    intro: 'We have your request. We will contact you to confirm the date, the price and where to meet. Please wait for that before you travel.',
  },
  confirm: { subject: 'Your trip is confirmed: {trip}, {date}', heading: 'See you on board, {name}', intro: 'Your trip is confirmed. Here are the details.' },
  decline: {
    subject: "We can't take your booking {reference}",
    heading: 'Sorry, {name}',
    intro: 'We can’t run this trip for you on the day you asked for. You are welcome to book another day.',
  },
  cancel: { subject: 'Your trip on {date} is cancelled', heading: 'Sorry, {name}', intro: 'We had to cancel this trip. Please do not travel for it.' },
  paid: { subject: 'We have your deposit for {reference}', heading: 'Thank you, {name}', intro: 'Your deposit of KES {amount} has arrived. M-Pesa receipt: {receipt}.' },
  reminder: { subject: 'Tomorrow: {trip}', heading: 'See you tomorrow, {name}', intro: 'Your trip is tomorrow. Here is what you need.' },
  'office-new': { subject: 'New booking request {reference}: {trip}, {date}', heading: 'New booking request', intro: 'A guest asked for this trip on the website. Confirm or decline it on the Bookings page.' },
  'office-cancelled': { subject: 'Booking {reference} was cancelled by the guest', heading: 'Booking cancelled', intro: 'The guest cancelled this trip on the website.' },
  'office-paid': { subject: 'Deposit paid for {reference}', heading: 'Deposit paid', intro: 'KES {amount} arrived by M-Pesa. Receipt: {receipt}.' },
}

const money = (n: number) => n.toLocaleString('en-KE')

class BookingMail extends Mailable {
  constructor(private kind: Kind, private booking: BookingAttributes, private guest: { name: string; email: string }, private extra: Extra) {
    super()
  }

  build() {
    const b = this.booking
    const office = this.kind.startsWith('office')
    const locale = office ? 'en' : b.locale
    const values = {
      reference: b.reference, trip: tripName(b, locale), date: dayText(locale, b.trip_date), name: this.guest.name,
      amount: money(this.extra.amount ?? 0), receipt: this.extra.receipt || '-',
    }
    const tr = (text: string) => say(locale, text, values)
    const rows = [
      [tr('Reference'), b.reference],
      [tr('Trip'), values.trip],
      [tr('Date'), values.date],
      [tr('Leaving from'), b.departure],
      [tr('Adults'), b.adults],
      [tr('Children'), b.children],
      [tr('Price'), b.total_price == null ? tr('To be confirmed') : `KES ${money(b.total_price)}`],
    ]
    // Only the office gets what was typed freely: the guest's address isn't
    // checked, so our mail must not carry a stranger's message to it.
    if (office) rows.push(['Name', this.guest.name], ['Email', this.guest.email], ['Phone', b.phone], ['Notes', b.notes || 'None'])

    let deposit = ''
    if (this.kind === 'confirm' && this.extra.amount) deposit = tr('Please pay the deposit of KES {amount} by M-Pesa on your trip page.')
    const bring = this.kind === 'reminder' ? packages.find((p) => p.slug === b.package_slug) : undefined
    const list = bring ? (locale === 'sw' ? bring.sw.bring : bring.bring) : []

    return {
      subject: tr(TEXT[this.kind].subject),
      view: 'booking',
      data: {
        heading: tr(TEXT[this.kind].heading),
        intro: tr(TEXT[this.kind].intro),
        note: !office && ['confirm', 'decline', 'cancel', 'reminder'].includes(this.kind) ? (b.staff_note ?? '') : '',
        deposit,
        rows: rows.map(([label, value]) => ({ label, value: String(value) })),
        bringTitle: list.length ? tr('What to bring') : '',
        bring: list.map((item) => ({ item })),
        linkText: office ? 'Open the Bookings page' : tr('See your trip'),
        link: office ? `${(process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/staff` : tripUrl(b),
        keep: office ? '' : tr('Keep this link private: anyone who has it can see and cancel your trip.'),
      },
    }
  }
}

/** Sends one booking email. A mail problem never breaks what caused it. */
export async function sendBookingMail(kind: Kind, booking: BookingAttributes, extra: Extra = {}): Promise<boolean> {
  try {
    const guest = await guestOf(booking)
    if (!guest) return false
    const to = kind.startsWith('office') ? process.env.BOOKINGS_EMAIL : guest.email
    if (!to) return false
    const config = await loadConfig(process.cwd(), 'typescript')
    await new BookingMail(kind, booking, guest, extra).send(to, config.mail as unknown as MailConfig)
    return true
  } catch (err) {
    console.error(`Booking email "${kind}" for ${booking.reference} failed:`, err)
    return false
  }
}
