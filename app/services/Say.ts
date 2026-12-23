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

export function dayText(locale: string | null | undefined, day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(locale === 'sw' ? 'sw-KE' : 'en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  })
}
