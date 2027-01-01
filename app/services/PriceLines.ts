import type { Currency } from '../data/packages.js'
import { quote, type Trip } from './Catalogue.js'
import { say } from './Say.js'

/**
 * One line of a booking's price. Words and prices are kept as they were
 * when booked, so later changes don't rewrite history.
 */
export interface PriceLine {
  /** 'trip', 'transport', or the id of an extra in app/data/packages.ts. */
  id: string
  label: string
  labelSw: string
  count: number
  /** What one costs. null: staff still have to say. */
  each: number | null
  currency: Currency
}

type Counts = Record<string, number>

/**
 * How many of each extra a group wants, or what is wrong. Everyone needs
 * one park ticket, so the tickets have to add up to the group.
 */
export function readExtras(trip: Trip, data: unknown, adults: number, children: number): { counts: Counts; error?: undefined } | { counts?: undefined; error: string } {
  const sent = (data ?? {}) as Record<string, unknown>
  const extras = trip.extras ?? []
  const counts: Counts = {}
  for (const { id } of extras) {
    const n = sent[id] ?? 0
    if (!Number.isInteger(n) || (n as number) < 0) return { error: 'Enter whole numbers, 0 or more.' }
    counts[id] = n as number
  }
  const tickets = (child: boolean) => extras.filter((e) => e.kind === 'ticket' && !!e.child === child).reduce((n, e) => n + counts[e.id], 0)
  if (tickets(false) !== adults || tickets(true) !== children) return { error: 'Tell us who is coming, so that we buy the right park tickets.' }
  if (trip.maxGuests && adults + children > trip.maxGuests) return { error: 'The boat carries up to {count} guests.' }
  if (extras.some((e) => e.kind === 'option' && counts[e.id] > adults + children)) return { error: 'There are more dives or lunches than guests.' }
  return { counts }
}

/** The price of a trip with extras, line by line. */
export function priceLines(trip: Trip, counts: Counts, group: Parameters<typeof quote>[1]): PriceLine[] {
  const own = quote(trip, group)
  const lines: PriceLine[] = [{ id: 'trip', label: trip.name, labelSw: trip.sw.name, count: 1, each: own.kes ?? own.usd, currency: own.usd == null ? 'KES' : 'USD' }]
  if (trip.transportOnTop && group.departure !== 'Shimoni') {
    const words = (locale: string) => say(locale, 'Transport from {place}', { place: group.departure })
    lines.push({ id: 'transport', label: words('en'), labelSw: words('sw'), count: 1, each: null, currency: 'KES' })
  }
  for (const e of trip.extras ?? []) {
    if (!counts[e.id]) continue
    const words = (locale: string, label: string) => (e.kind === 'ticket' ? say(locale, 'Park ticket, {who}', { who: label }) : label)
    lines.push({ id: e.id, label: words('en', e.label), labelSw: words('sw', trip.sw.extras?.[e.id]?.label ?? e.label), count: counts[e.id], each: e.each, currency: e.currency })
  }
  return lines
}

/** What the lines add up to in each currency. open: something has no price yet. */
export function sumOf(lines: PriceLine[]): { kes: number; usd: number; open: boolean } {
  const add = (currency: Currency) => lines.filter((l) => l.currency === currency).reduce((n, l) => n + l.count * (l.each ?? 0), 0)
  return { kes: add('KES'), usd: add('USD'), open: lines.some((l) => l.each == null) }
}

/** The lines of a booking. Empty for trips with a single price. */
export function linesOf(b: { price_lines?: string | null }): PriceLine[] {
  return b.price_lines ? (JSON.parse(b.price_lines) as PriceLine[]) : []
}

/** The lines as a guest or staff may see them, in one language. */
export function showLines(b: { price_lines?: string | null }, locale: string) {
  return linesOf(b).map(({ labelSw, ...line }) => ({ ...line, label: locale === 'sw' ? labelSw : line.label }))
}

const money = (n: number, currency: Currency) => (currency === 'USD' ? `US$${n.toLocaleString('en-US')}` : `KES ${n.toLocaleString('en-KE')}`)

/** For emails: each line with its amount, and the sum while staff haven't set a total. */
export function linesText(b: { price_lines?: string | null; total_price: number | null }, locale: string): { rows: [string, string][]; sum: string } {
  const lines = linesOf(b)
  const rows = lines.map((l): [string, string] => [
    `${l.count > 1 || !['trip', 'transport'].includes(l.id) ? `${l.count} × ` : ''}${locale === 'sw' ? l.labelSw : l.label}`,
    l.each == null ? say(locale, b.total_price == null ? 'To be confirmed' : 'Included') : money(l.count * l.each, l.currency),
  ])
  const { kes, usd, open } = sumOf(lines)
  const price = [kes && money(kes, 'KES'), usd && money(usd, 'USD')].filter(Boolean).join(' + ')
  return { rows, sum: price && open ? say(locale, '{price}, plus what we still have to confirm', { price }) : price }
}
