import type { Site } from '../data/site.js'
import { ClosedDay, type ClosedDayAttributes } from '../models/ClosedDay.js'
import { coastDay } from '../validators/BookingValidator.js'
import { seatsLeft } from './Trips.js'

export async function isClosed(day: string): Promise<boolean> {
  return !!(await ClosedDay.where('day', day).first())
}

export async function closedDays(): Promise<{ day: string; reason: string }[]> {
  const rows = (await ClosedDay.where('day', '>=', coastDay()).orderBy('day').get()) as unknown as ClosedDayAttributes[]
  return rows.map(({ day, reason }) => ({ day, reason: reason ?? '' }))
}

/** Why staff should think twice about a group on a day, or null. */
export async function dayWarning(site: Site, day: string, slug: string, group: number, except = 0): Promise<string | null> {
  if (await isClosed(day)) return 'You closed this day.'
  const left = await seatsLeft(site, day, slug, except)
  return left !== null && group > left ? `This group of ${group} doesn't fit: ${left} of ${site.seats} seats are free that day.` : null
}
