import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createTestClient, type TestClient } from '@tylix/cli/testing'
import { Mail } from '@tylix/mail'
import { Booking } from '../app/models/Booking.js'
import { ClosedDay } from '../app/models/ClosedDay.js'
import { Payment } from '../app/models/Payment.js'
import { Setting } from '../app/models/Setting.js'
import { User } from '../app/models/User.js'
import { sendReminders, sendThanks } from '../app/services/Reminders.js'
import { coastDay } from '../app/validators/BookingValidator.js'

type Person = { id: number; email: string }
let client: TestClient
let mail: ReturnType<typeof Mail.fake>
let staff: Person
let guest: Person
const listed = process.env.STAFF_EMAILS
const email = `phone-${Date.now()}@example.com`
const made: number[] = []

const site = { phone: '', whatsapp: '', email: '', instagram: '', facebook: '', googleReviews: '', tripadvisor: '', seats: null, depositPercent: 0, usdRate: 0, eurRate: 0, reviews: [] }
const base = { package: 'dolphin-watching', departure: 'Shimoni', date: coastDay(320), adults: 2, children: 0, name: 'Juma', phone: '0712 345 678', email, total_price: 10000 }
const settle = () => new Promise((resolve) => setTimeout(resolve, 250))
const add = async (change: object = {}) => {
  const res = await client.post('/api/staff/bookings', { ...base, ...change }, { as: staff })
  if (res.status === 201) made.push(res.data.id)
  return res
}
const save = (change: object) => client.put('/api/staff/settings/site', { ...site, ...change }, { as: staff })
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

before(async () => {
  client = await createTestClient()
  mail = Mail.fake()
  const make = async (name: string) => (await User.create({ name, email: `${name}-${Date.now()}@example.com`, password: 'a-long-test-password' })) as unknown as Person
  staff = await make('desk')
  guest = await make('nosy')
  await User.markEmailVerified(staff.id)
  process.env.STAFF_EMAILS = staff.email
})
after(async () => {
  Mail.restore()
  if (listed === undefined) delete process.env.STAFF_EMAILS
  else process.env.STAFF_EMAILS = listed
  if (made.length) {
    await Payment.query().whereIn('booking_id', made).delete()
    await Booking.query().whereIn('id', made).delete()
  }
  await ClosedDay.query().where('id', '>', 0).delete()
  await Setting.query().where('id', '>', 0).delete()
  for (const user of [staff, guest]) if (user) await User.delete(user.id)
  await client.close()
})

test('guests can reach none of the staff actions', async () => {
  const calls: [string, string][] = [
    ['post', '/api/staff/bookings'], ['post', '/api/staff/bookings/1/move'], ['post', '/api/staff/bookings/1/payments'], ['get', '/api/staff/closed-days'],
    ['post', '/api/staff/closed-days'], ['delete', '/api/staff/closed-days/2027-01-01'], ['post', '/api/staff/settings/trips/shimoni-caves/photo'], ['delete', '/api/staff/settings/trips/shimoni-caves/photo'],
  ]
  for (const [method, url] of calls) {
    for (const [as, status] of [[undefined, 401], [guest, 403]] as const) {
      const call = client as unknown as Record<string, (...args: unknown[]) => Promise<{ status: number }>>
      const res = method === 'post' ? await call.post(url, base, { as }) : await call[method](url, { as })
      assert.equal(res.status, status, `${method} ${url}`)
    }
  }
})

test('a phone booking is confirmed, takes seats and needs no email', async () => {
  await save({ seats: 5 })
  const res = await add({ email: '' })
  assert.equal(res.status, 201)
  assert.deepEqual([res.data.status, res.data.source, res.data.guest_email], ['confirmed', 'staff', null])
  const free = await client.get(`/api/public/availability?date=${base.date}&package=dolphin-watching`)
  assert.equal(free.data.left, 3)

  const over = await add({ adults: 4 })
  assert.deepEqual([over.status, over.data.code], [409, 'FULL'])
  assert.equal((await add({ adults: 4, overbook: true })).status, 201)
  await save({})
  await settle()
  mail.assertSent({ to: email, subject: /is confirmed/ }, 1)
  for (const [change, field] of [[{ total_price: null }, 'total_price'], [{ name: '' }, 'name'], [{ date: coastDay(-1) }, 'date'], [{ email: 'x' }, 'email']] as const)
    assert.ok((await add(change)).data.errors[field], field)
})

test('guests can not book a closed day; staff are warned', async () => {
  const [from, to] = [coastDay(325), coastDay(327)]
  assert.equal((await client.post('/api/staff/closed-days', { from: to, to: from }, { as: staff })).status, 422)
  const busy = await add({ date: coastDay(326) })
  const closed = await client.post('/api/staff/closed-days', { from, to, reason: 'Repairs' }, { as: staff })
  assert.deepEqual([closed.data.days.length, closed.data.bookings], [3, 1])
  assert.equal(busy.status, 201)

  const ask = (date: string) => client.post('/api/public/bookings', { ...base, date, locale: 'en' })
  assert.match((await ask(to)).data.errors.date[0], /no trips that day/)
  const seen = await client.get(`/api/public/availability?date=${to}&package=shimoni-caves`)
  assert.equal(seen.data.closed, true)
  assert.doesNotMatch(JSON.stringify(seen.data), /Repairs/)
  assert.equal((await add({ date: to })).status, 409)

  await client.delete(`/api/staff/closed-days/${to}`, { as: staff })
  const now = await ask(to)
  assert.equal(now.status, 201)
  made.push(now.data.id)
})

test('a moved trip keeps its price, is announced and gets a new reminder', async () => {
  const { data: b } = await add({ date: coastDay(330) })
  const url = `/api/staff/bookings/${b.id}/move`
  const at = (n: number) => new Date(`${coastDay(n)}T10:00:00+03:00`)
  assert.equal(await sendReminders(at(329)), 1)
  for (const date of ['', 'soon', coastDay(-1), coastDay(330)]) assert.equal((await client.post(url, { date }, { as: staff })).status, 422, date)
  const moved = await client.post(url, { date: coastDay(334), note: 'Rough sea' }, { as: staff })
  assert.deepEqual([moved.data.trip_date, moved.data.total_price, moved.data.staff_note], [coastDay(334), 10000, 'Rough sea'])
  await settle()
  mail.assertSent({ to: email, subject: /new date/ }, 1)
  assert.equal(await sendReminders(at(333)), 1)

  await client.post(`/api/staff/bookings/${b.id}/cancel`, {}, { as: staff })
  assert.equal((await client.post(url, { date: coastDay(335) }, { as: staff })).status, 409)
})

test('cash and refunds add up, and nobody gets back more than they paid', async () => {
  const { data: b } = await add({ date: coastDay(336) })
  const pay = (body: object) => client.post(`/api/staff/bookings/${b.id}/payments`, { method: 'cash', ...body }, { as: staff })
  for (const body of [{ amount: 0 }, { amount: 1.5 }, { amount: 100, method: 'shells' }, { amount: 100, refund: true }]) assert.equal((await pay(body)).status, 422)
  assert.equal((await pay({ amount: 4000 })).data.paid, 4000)
  assert.equal((await pay({ amount: 6000, method: 'mpesa', receipt: 'QX1' })).data.paid, 10000)
  assert.equal((await pay({ amount: 10001, refund: true })).status, 422)
  assert.equal((await pay({ amount: 10000, refund: true })).data.paid, 0)
})

test('residents pay their own price, set by staff', async () => {
  const url = '/api/staff/settings/trips/kisite-snorkelling'
  const trip = { name: 'Kisite', summary: 'S', description: 'D', nameSw: 'K', summarySw: 'S', descriptionSw: 'D', priceAdult: 9000, priceChild: 5000, priceAdultResident: 6000, priceChildResident: 3000, includes: 'Lunch\n\n Park fees ', excludes: '', includesSw: '', excludesSw: '', hidden: false }
  assert.ok((await client.put(url, trip, { as: staff })).data.errors.includesSw)
  assert.ok((await client.put(url, { ...trip, includes: '', priceAdultResident: null }, { as: staff })).data.errors.priceAdultResident)
  assert.equal((await client.put(url, { ...trip, includesSw: 'Chakula\nAda za hifadhi' }, { as: staff })).status, 200)
  assert.deepEqual((await client.get('/api/public/packages/kisite-snorkelling')).data.includes, ['Lunch', 'Park fees'])
  assert.deepEqual((await client.get('/api/public/packages/kisite-snorkelling?lang=sw')).data.includes, ['Chakula', 'Ada za hifadhi'])

  for (const [resident, total] of [[true, 15000], [false, 23000], ['yes', null]] as const) {
    const res = await client.post('/api/public/bookings', { ...base, package: 'kisite-snorkelling', children: 1, resident, date: coastDay(338) })
    if (total === null) assert.equal(res.status, 422)
    else {
      made.push(res.data.id)
      assert.equal(res.data.total_price, total)
    }
  }
})

test('a trip photo is checked, shown, replaced and removed', async () => {
  const url = '/api/staff/settings/trips/shimoni-caves/photo'
  const send = (body: object) => client.post(url, body, { as: staff })
  assert.ok((await send({ data: PIXEL })).data.errors.alt)
  for (const data of ['', 'data:image/svg+xml;base64,PHN2Zz4=', `data:image/png;base64,${Buffer.from('<script>').toString('base64')}`]) assert.ok((await send({ data, alt: 'x' })).data.errors.data, data)
  const first = (await send({ data: PIXEL, alt: 'The cave mouth' })).data.image
  assert.match(first, /^\/uploads\/[a-f0-9]{32}\.png$/)
  assert.ok(existsSync(`public${first}`))
  const shown = (await client.get('/api/public/packages/shimoni-caves?lang=sw')).data
  assert.deepEqual([shown.image, shown.imageAlt], [first, 'The cave mouth'])
  const second = (await send({ data: PIXEL, alt: 'Again' })).data.image
  assert.ok(!existsSync(`public${first}`))
  const back = await client.delete(url, { as: staff })
  assert.equal(back.data.image, '/images/cave.svg')
  assert.ok(!existsSync(`public${second}`))
})

test('the thank-you email waits for a review link and goes out once', async () => {
  await add({ date: coastDay(340) })
  await add({ date: coastDay(340), email: '' })
  const after = new Date(`${coastDay(341)}T10:00:00+03:00`)
  assert.equal(await sendThanks(after), 0)
  await save({ googleReviews: 'https://g.page/r/example/review' })
  assert.equal(await sendThanks(after), 1)
  assert.equal(await sendThanks(after), 0)
  const [sent] = mail.assertSent({ to: email, subject: /Thank you for coming/ }, 1) as { html?: string }[]
  assert.match(JSON.stringify(sent), /g\.page\/r\/example\/review/)
  await save({})
})
