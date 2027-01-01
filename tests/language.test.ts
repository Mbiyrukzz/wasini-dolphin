import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const read = (name: string) => JSON.parse(fs.readFileSync(`app/lang/${name}.json`, 'utf8')) as Record<string, unknown>
const files = (dir: string, end: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(path.join(dir, f.name), end) : f.name.endsWith(end) ? [path.join(dir, f.name)] : []))
const holes = (value: unknown) => [...new Set(JSON.stringify(value).match(/\{\w+\}/g) ?? [])].sort()

test('every message on the pages exists in both languages, with the same blanks', () => {
  const [en, sw] = [read('en'), read('sw')]
  assert.deepEqual(Object.keys(sw).sort(), Object.keys(en).sort())
  for (const key of Object.keys(en)) assert.deepEqual(holes(sw[key]), holes(en[key]), key)
  const used = files('app/pages', '.tyx').flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/(?<![\w.])t\((["'])(.*?)\1/g)].map((m) => m[2]))
  assert.ok(used.length > 100)
  assert.deepEqual(used.filter((key) => !(key in sw)), [])
})

test('messages the server sends to guests are translated', () => {
  const sw = read('sw')
  const sources: [string, RegExp][] = [
    ['app/validators/BookingValidator.ts', /'((?:Enter|Choose|How many|At least|Add|Keep|Online|We) [^']+)'/g],
    ['app/validators/MessageValidator.ts', /'((?:Enter|Choose|Write|Keep) [^']+)'/g],
    ['app/services/Deposits.ts', /error: '([^']+)'/g],
    ['app/services/PriceLines.ts', /(?:error: |say\(locale, )'([^']+)'/g],
    ['app/controllers/BookingController.ts', /say\([\w.]+, '([^']+)'/g],
    ['app/mail/BookingMail.ts', /tr\('([^']+)'/g],
  ]
  for (const [file, pattern] of sources) {
    const found = [...fs.readFileSync(file, 'utf8').matchAll(pattern)].map((m) => m[1])
    assert.ok(found.length > 2, file)
    assert.deepEqual(found.filter((text) => !(text in sw)), [], file)
  }
  // Account emails: every text in the letters and every notice title.
  const letters = [...fs.readFileSync('app/mail/mailer.ts', 'utf8').matchAll(/(?:subject|heading|intro|button|end): '([^']+)'|\['([^']+)',/g)].map((m) => m[1] ?? m[2])
  const notices = [...fs.readFileSync('app/controllers/AuthController.ts', 'utf8').matchAll(/this\.notify\(req, user, "([^"]+)", "([^"]+)"/g)].flatMap((m) => [m[1], m[2]])
  assert.ok(letters.length >= 18 && notices.length === 8)
  assert.deepEqual([...letters, ...notices].filter((text) => !(text in sw)), [])

  const mail = fs.readFileSync('app/mail/BookingMail.ts', 'utf8').split("'office-new': {")[0]
  const texts = [...mail.matchAll(/(?:subject|heading|intro): (?:'([^']+)'|"([^"]+)")/g)].map((m) => m[1] ?? m[2])
  assert.equal(texts.length, 24)
  assert.deepEqual(texts.filter((text) => !(text in sw)), [])
})
