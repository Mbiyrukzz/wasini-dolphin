import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createTestClient, render, respond, type TestClient } from '@tylix/cli/testing'
import { Mail } from '@tylix/mail'
import { departures, packages } from '../app/data/packages.js'
import { Booking } from '../app/models/Booking.js'
import { User } from '../app/models/User.js'
import { coastDay } from '../app/validators/BookingValidator.js'

// The private boat trip: one price for the boat, and park tickets, dives
// and lunches on top.

type Line = { id: string; label: string; count: number; each: number | null; currency: string }
let client: TestClient
let mail: ReturnType<typeof Mail.fake>
let staff: { id: number; email: string }
const listed = process.env.STAFF_EMAILS
const stamp = Date.now()
const made: number[] = []
let n = 0

const ask = async (extras: unknown, change: object = {}) => {
  const email = `private-${stamp}-${n++}@example.com`
  const res = await client.post('/api/public/bookings', { package: 'private-tour', departure: 'Shimoni', date: coastDay(310), adults: 2, children: 0, phone: '+254700000000', name: 'Amina', email, extras, ...change })
  if (res.status === 201) made.push(res.data.id)
  return { ...res, email } as { status: number; email: string; data: { id: number; token: string; total_price: number | null; quote_usd: number | null; deposit: number; lines: Line[]; errors: Record<string, string[]> } }
}
async function mailTo(to: string, subject: RegExp) {
  for (let i = 0; i < 100; i++) {
    const [found] = mail.find({ to, subject }) as unknown as { html: string }[]
    if (found) return found.html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return ''
}

before(async () => {
  client = await createTestClient()
  mail = Mail.fake()
  staff = (await User.create({ name: 'private', email: `private-staff-${stamp}@example.com`, password: 'a-long-test-password' })) as unknown as typeof staff
  await User.markEmailVerified(staff.id)
  process.env.STAFF_EMAILS = staff.email
})
after(async () => {
  Mail.restore()
  if (listed === undefined) delete process.env.STAFF_EMAILS
  else process.env.STAFF_EMAILS = listed
  if (made.length) await Booking.query().whereIn('id', made).delete()
  await User.delete(staff.id)
  await client.close()
})

test('Kenyans pay the boat, their tickets and their lunch in shillings', async () => {
  const { data } = await ask({ citizen: 2, citizenChild: 3, lunch: 5 }, { children: 3 })
  assert.equal(data.total_price, 30000 + 2 * 500 + 3 * 250 + 5 * 1500)
  assert.deepEqual(data.lines.map((l) => [l.id, l.count, l.each, l.currency]), [['trip', 1, 30000, 'KES'], ['citizen', 2, 500, 'KES'], ['citizenChild', 3, 250, 'KES'], ['lunch', 5, 1500, 'KES']])
  assert.equal(data.lines[1].label, 'Park ticket, Kenyan adults')
  assert.equal((await ask({ resident: 2 })).data.total_price, 31400)
  assert.ok(!('price_lines' in data))
})

test('dollars and missing prices are listed, and staff set the total', async () => {
  const { data, email } = await ask({ citizen: 1, african: 1, visitor: 2, visitorChild: 1, dive: 2 }, { adults: 4, children: 1, departure: 'Mombasa' })
  assert.deepEqual([data.total_price, data.quote_usd, data.deposit], [null, null, 0])
  assert.deepEqual(data.lines.map((l) => [l.id, l.count, l.each, l.currency]), [
    ['trip', 1, 30000, 'KES'], ['transport', 1, null, 'KES'], ['citizen', 1, 500, 'KES'], ['african', 1, 17, 'USD'], ['visitor', 2, 25, 'USD'], ['visitorChild', 1, null, 'USD'], ['dive', 2, 70, 'USD'],
  ])
  const first = await mailTo(email, /We have your booking request/)
  assert.match(first, /2 × Park ticket, Visitors from outside Africa: US\$50/)
  assert.match(first, /Transport from Mombasa: To be confirmed/)
  assert.match(first, /Price: KES 30,500 \+ US\$207, plus what we still have to confirm/)

  const shown = (await client.get('/api/staff/bookings', { as: staff })).data.bookings.find((b: { id: number }) => b.id === data.id)
  assert.deepEqual([shown.lines.length, 'price_lines' in shown], [7, false])
  assert.equal((await client.post(`/api/staff/bookings/${data.id}/confirm`, { total_price: 70000 }, { as: staff })).data.lines.length, 7)
  const second = await mailTo(email, /is confirmed/)
  assert.match(second, /Transport from Mombasa: Included/)
  assert.match(second, /Price: KES 70,000/)
  assert.equal((await client.get(`/api/public/trips/${data.token}`)).data.lines.length, 7)
})

test('a guest who books in Swahili reads the lines in Swahili', async () => {
  const { data, email } = await ask({ citizen: 2 }, { locale: 'sw' })
  assert.deepEqual(data.lines.map((l) => l.label), ['Safari ya Faragha ya Boti, Kisiwa cha Wasini', 'Tiketi ya hifadhi, Watu wazima Wakenya'])
  assert.match(await mailTo(email, /./), /2 × Tiketi ya hifadhi, Watu wazima Wakenya: KES 1,000/)
  const trip = (await client.get('/api/public/packages/private-tour?lang=sw')).data
  const extras = packages.find((p) => p.slug === 'private-tour')!.extras!
  assert.equal(trip.extras.length, extras.length)
  for (const [i, e] of extras.entries()) {
    assert.notEqual(trip.extras[i].label, e.label)
    assert.deepEqual([!!trip.extras[i].note, trip.extras[i].each], [!!e.note, e.each])
  }
})

test('tickets have to match the group, which fits the boat', async () => {
  const wrong = async (extras: unknown, change: object, text: RegExp) => {
    const res = await ask(extras, change)
    assert.equal(res.status, 422, JSON.stringify(extras))
    assert.match(res.data.errors.extras?.[0] ?? '', text)
  }
  for (const extras of [undefined, null, 'x', {}, { citizen: 1 }, { citizen: 3 }, { citizen: 1, citizenChild: 1 }]) await wrong(extras, {}, /Tell us who is coming/)
  for (const citizen of [-1, 1.5, '2', [2]]) await wrong({ citizen }, {}, /whole numbers/)
  await wrong({ citizen: 2, dive: 3 }, {}, /more dives or lunches/)
  await wrong({ citizen: 10, citizenChild: 3 }, { adults: 10, children: 3 }, /up to 12 guests/)
  assert.equal((await ask({ citizen: 10, citizenChild: 2 }, { adults: 10, children: 2 })).status, 201)
  assert.ok((await ask({ citizenChild: 2 }, { adults: 0, children: 2 })).data.errors.adults)
  // Other trips have no extras, whatever is sent.
  const other = await ask({ citizen: 2, dive: 2 }, { package: 'wasini-island-day' })
  assert.deepEqual([other.data.quote_usd, other.data.lines], [140, []])
})

test('staff add a private trip taken by phone, with its tickets', async () => {
  const body = { package: 'private-tour', departure: 'Shimoni', date: coastDay(311), adults: 2, children: 0, name: 'Juma', phone: '0712 345 678', email: null, total_price: 31000 }
  assert.ok((await client.post('/api/staff/bookings', body, { as: staff })).data.errors.extras)
  const res = await client.post('/api/staff/bookings', { ...body, extras: { citizen: 2, dive: 1 } }, { as: staff })
  made.push(res.data.id)
  assert.deepEqual([res.status, res.data.total_price, res.data.lines.map((l: Line) => l.id)], [201, 31000, ['trip', 'citizen', 'dive']])
})

// ── The pages ──────────────────────────────────────────────────────────

type View = Awaited<ReturnType<typeof render>>
type Sent = { body: Record<string, unknown> }
const seen = (view: View, selector: string) => view.getAll(selector).map((e) => e.textContent?.replace(/\s+/g, ' ').trim())
const api = { 'GET /api/public/catalogue': { site: { usdRate: 130 }, packages, departures, maxGuests: 20, firstDay: '2027-01-01', lastDay: '2027-12-31' }, 'GET /api/me': respond(401) }

test('the booking page asks who is coming and adds it up', async () => {
  let sent: Sent['body'] = {}
  const view = await render('app/pages/book.tyx', { url: '/book?package=private-tour&from=Shimoni&date=2027-03-04', api: { ...api, 'POST /api/public/bookings': (req: Sent) => { sent = req.body; return respond(201, { reference: 'WD1-ABC234', token: 'x', phone: '1' }) } } })
  const price = () => seen(view, '.wd-sum strong')[0]
  assert.deepEqual([view.getAll('#b-adults').length, price()], [0, 'KES 30,000'])
  await view.submit('form')
  assert.ok(seen(view, '.wd-error').includes('Tell us who is coming, so that we buy the right park tickets.'))
  await view.type('#x-citizen', '2')
  await view.type('#x-visitor', '1')
  await view.type('#x-dive', '1')
  assert.equal(price(), 'KES 31,000 + US$95')
  assert.deepEqual(seen(view, 'aside .wd-lines li').slice(1), ['2 × Park ticket, Kenyan adultsKES 1,000', '1 × Park ticket, Visitors from outside AfricaUS$25', '1 × Scuba diveUS$70'])
  await view.select('#b-from', 'Mombasa')
  assert.equal(price(), 'KES 31,000 + US$95, plus what we still have to confirm')
  await view.type('#b-name', 'Amina')
  await view.type('#b-email', 'amina@example.com')
  await view.type('#b-phone', '+254700000000')
  await view.submit('form')
  assert.deepEqual([sent.adults, sent.children, sent.extras], [3, 0, { citizen: 2, citizenChild: 0, resident: 0, african: 0, visitor: 1, visitorChild: 0, dive: 1, lunch: 0 }])
})

test('staff see the lines, and dollars turned into shillings', async () => {
  const me = { 'GET /api/me': { id: 1, email: 'crew@example.com', is_staff: true } }
  const lines = [{ id: 'trip', label: 'Private', count: 1, each: 30000, currency: 'KES' }, { id: 'visitor', label: 'Park ticket, Visitors', count: 2, each: 25, currency: 'USD' }]
  const row = { id: 7, reference: 'WD1-AAAAAA', package_name: 'Private', departure: 'Shimoni', trip_date: '2027-03-04', adults: 2, children: 0, phone: '1', notes: null, staff_note: null, total_price: null, quote_usd: null, status: 'requested', guest_name: 'Amina', guest_email: null, paid: 0, receipt: null, uses_boat: true, token: 'x', lines }
  const view = await render('app/pages/staff.tyx', { url: '/staff', api: { ...api, ...me, 'GET /api/staff/bookings': { today: '2027-01-01', seats: null, usdRate: 130, closed: [], bookings: [row] } } })
  assert.match(seen(view, '[data-booking]')[0] ?? '', /Quoted KES 30,000 \+ US\$50/)
  assert.ok(seen(view, '.wd-lines li').includes('2 × Park ticket, VisitorsUS$50'))
  await view.click(view.getByText('Confirm'))
  assert.equal(view.get<HTMLInputElement>('#s-price').value, '36500')

  const add = await render('app/pages/staff/new.tyx', { url: '/staff/new', api: { ...api, ...me, 'GET /api/staff/closed-days': { today: '2027-01-01', days: [] } } })
  await add.select('#n-package', 'private-tour')
  await add.type('#x-african', '2')
  assert.equal(add.get<HTMLInputElement>('#n-price').value, String(30000 + 34 * 130))
  await add.type('#x-visitorChild', '1')
  assert.equal(add.get<HTMLInputElement>('#n-price').value, '')
})
