import { Model } from '@tylix/orm'

export type BookingStatus = 'requested' | 'confirmed' | 'declined' | 'cancelled'

export interface BookingAttributes {
  id: number
  /** null when the guest booked without an account. */
  user_id: number | null
  guest_name: string | null
  guest_email: string | null
  /** The language the guest used: 'en' or 'sw'. */
  locale: string
  /** 1 once the day-before email went out. */
  reminded: number
  /** 1 once the thank-you email went out. */
  thanked: number
  /** 'web', or 'staff' for one taken by phone or in person. */
  source: 'web' | 'staff'
  /** 1 when booked at the price for citizens or residents of Kenya. */
  resident: number
  reference: string
  package_slug: string
  /** Name and price as they were when booked, so later edits don't rewrite history. */
  package_name: string
  package_name_sw: string | null
  departure: string
  /** YYYY-MM-DD */
  trip_date: string
  adults: number
  children: number
  phone: string
  notes: string | null
  /** In shillings. null until it is known. */
  total_price: number | null
  /** What a foreign guest was quoted, in US dollars. Staff set total_price when they confirm. */
  quote_usd: number | null
  /** What the price is made of, as JSON, for trips with extras. Read it with linesOf(). */
  price_lines: string | null
  status: BookingStatus
  /** What staff told the guest: meeting place, time, or why not. */
  staff_note: string | null
  created_at: string
  updated_at: string
}

export class Booking extends Model {
  static table = 'bookings'
  static fillable: string[] = [
    'user_id',
    'reference',
    'package_slug',
    'package_name',
    'package_name_sw',
    'departure',
    'trip_date',
    'adults',
    'children',
    'phone',
    'notes',
    'total_price',
    'quote_usd',
    'price_lines',
    'status',
    'staff_note',
    'guest_name',
    'guest_email',
    'locale',
    'reminded',
    'thanked',
    'source',
    'resident',
  ]
}
