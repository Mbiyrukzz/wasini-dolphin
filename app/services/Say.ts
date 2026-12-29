import fs from 'node:fs'
import path from 'node:path'

let swahili: Record<string, string> | null = null

/**
 * A server message in the guest's language. Messages are keyed by their
 * English text, in the same app/lang/sw.json the pages use.
 */
export function say(locale: string | null | undefined, text: string, values: Record<string, unknown> = {}): string {
  if (locale === 'sw') {
    swahili ??= JSON.parse(fs.readFileSync(path.join(process.cwd(), 'app', 'lang', 'sw.json'), 'utf8')) as Record<string, string>
    const found = swahili[text]
    if (typeof found === 'string') text = found
  }
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name]) : all))
}

/** The language someone uses the site in: their choice, else their browser's. */
export function visitorLocale(req: { headers?: Record<string, unknown> }): 'en' | 'sw' {
  const chosen = /(?:^|;\s*)tylix_locale=(\w+)/.exec(String(req.headers?.cookie ?? ''))?.[1]
  const wanted = chosen ?? String(req.headers?.['accept-language'] ?? '').slice(0, 2).toLowerCase()
  return wanted === 'sw' ? 'sw' : 'en'
}

/** A booking's price: shillings once known, and the dollars a foreign guest was quoted. Empty: not known yet. */
export function priceText(b: { total_price: number | null; quote_usd: number | null }): string {
  const usd = b.quote_usd == null ? '' : `US$${b.quote_usd.toLocaleString('en-US')}`
  if (b.total_price == null) return usd
  const kes = `KES ${b.total_price.toLocaleString('en-KE')}`
  return usd ? `${kes} (${usd})` : kes
}

export function dayText(locale: string | null | undefined, day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(locale === 'sw' ? 'sw-KE' : 'en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  })
}
