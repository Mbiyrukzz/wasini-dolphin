import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createTestClient, type TestClient } from '@tylix/cli/testing'
import { Mail } from '@tylix/mail'
import { Booking } from '../app/models/Booking.js'
import { Setting } from '../app/models/Setting.js'
import { User } from '../app/models/User.js'
import { sendReminders } from '../app/services/Reminders.js'
import { coastDay } from '../app/validators/BookingValidator.js'

type Person = { id: number; email: string }
let client: TestClient
let mail: ReturnType<typeof Mail.fake>
let staff: Person
let guest: Person
let kept: { name: string; value: string }[] = []
const listed = process.env.STAFF_EMAILS
const email = `visitor-${Date.now()}@example.com`
const later = `later-${Date.now()}@example.com`
// Far ahead, so real bookings on the same database aren't touched.
const day = coastDay(341)

const trip = { package: 'dolphin-watching', departure: 'Shimoni', date: day, adults: 2, children: 1, phone: '+254700000000', name: 'Amina', email }
const site = { phone: '', whatsapp: '', email: '', instagram: '', facebook: '', googleReviews: '', tripadvisor: '', seats: null, depositPercent: 0, reviews: [] }
const settle = () => new Promise((resolve) => setTimeout(resolve, 250))
const book = async (change = {}) => client.post('/api/public/bookings', { ...trip, ...change })
const save = (change: object) => client.put('/api/staff/settings/site', { ...site, ...change }, { as: staff })

before(async () => {
  client = await createTestClient()
  mail = Mail.fake()
  kept = ((await Setting.query().get()) as unknown as typeof kept).map(({ name, value }) => ({ name, value }))
  const make = async (name: string) => (await User.create({ name, email: `${name}-${Date.now()}@example.com`, password: 'a-long-test-password' })) as unknown as Person
  staff = await make('boss')
  guest = await make('someone')
  await User.markEmailVerified(staff.id)
  process.env.STAFF_EMAILS = staff.email
  assert.equal((await save({})).status, 200)
})
after(async () => {
  Mail.restore()
  if (listed === undefined) delete process.env.STAFF_EMAILS
  else process.env.STAFF_EMAILS = listed
  await Booking.query().whereIn('guest_email', [email, later]).delete()
  await Setting.query().where('id', '>', 0).delete()
  for (const row of kept) await Setting.create(row)
  for (const user of [staff, guest]) if (user) await User.delete(user.id)
  await client.close()
})

test('someone without an account books, follows the private link and cancels', async () => {
  const made = await book({ status: 'confirmed', total_price: 1, notes: 'visit https://bad.example' })
  assert.equal(made.status, 201)
  assert.equal(made.data.status, 'requested')
  assert.equal(made.data.guest_email, undefined)
  await settle()
  const [sent] = mail.find({ to: email })
  assert.ok(JSON.stringify(sent).includes(`/trip/${made.data.token}`))
  assert.ok(!JSON.stringify(sent).includes('bad.example'))

  const url = `/api/public/trips/${made.data.token}`
  assert.equal((await client.get(url)).data.reference, made.data.reference)
  for (const bad of [made.data.reference, `${made.data.reference}.${'A'.repeat(32)}`, `${made.data.token}x`, 'x'])
    assert.equal((await client.get(`/api/public/trips/${bad}`)).status, 404)
  assert.equal((await client.post(`/api/public/trips/${made.data.reference}.nope/cancel`, {})).status, 404)
  assert.equal((await client.post(`${url}/cancel`, {})).data.status, 'cancelled')
  assert.equal((await client.post(`${url}/cancel`, {})).status, 409)
})

test('a name or address that could be misused is refused', async () => {
  for (const [change, field] of [[{ name: '' }, 'name'], [{ name: 'Win at www.x.com/a' }, 'name'], [{ email: 'nope' }, 'email']] as const) {
    const res = await book(change)
    assert.equal(res.status, 422)
    assert.ok(res.data.errors[field])
  }
})

test('Swahili guests get Swahili messages and emails', async () => {
  const bad = await book({ locale: 'sw', name: '' })
  assert.equal(bad.data.errors.name[0], 'Weka jina lako.')
  mail.clear()
  const made = await book({ locale: 'sw' })
  assert.equal(made.data.package_name, 'Kutazama Pomboo')
  await settle()
  mail.assertSent({ to: email, subject: /Tumepokea ombi lako/ }, 1)
  const names = async (lang: string) => (await client.get(`/api/public/catalogue?lang=${lang}`)).data.packages[1].name
  assert.notEqual(await names('en'), await names('sw'))
})

test('a full boat takes no more bookings, but staff can overrule', async () => {
  await save({ seats: 5 })
  const full = coastDay(342)
  const free = async (slug = 'dolphin-watching') => (await client.get(`/api/public/availability?date=${full}&package=${slug}`)).data.left
  const [a, b] = [await book({ date: full }), await book({ date: full })]
  assert.equal(await free(), 5) // requests hold no seats
  const confirm = (id: number, more = {}) => client.post(`/api/staff/bookings/${id}/confirm`, { total_price: 9000, ...more }, { as: staff })
  assert.equal((await confirm(a.data.id)).status, 200)
  assert.equal(await free(), 2)
  assert.equal(await free('shimoni-caves'), null)

  const refused = await confirm(b.data.id)
  assert.deepEqual([refused.status, refused.data.code], [409, 'FULL'])
  assert.ok((await book({ date: full })).data.errors.date)
  assert.equal((await confirm(b.data.id, { overbook: true })).status, 200)
  assert.equal(await free(), 0)
  await save({})
})

test('only staff change settings, and mistakes are named', async () => {
  for (const as of [undefined, guest]) {
    const status = as ? 403 : 401
    assert.equal((await client.get('/api/staff/settings', { as })).status, status)
    assert.equal((await client.put('/api/staff/settings/site', site, { as })).status, status)
    assert.equal((await client.put('/api/staff/settings/trips/shimoni-caves', {}, { as })).status, status)
  }
  const cases: [object, string][] = [
    [{ whatsapp: '0712345678' }, 'whatsapp'], [{ instagram: 'javascript:alert(1)' }, 'instagram'], [{ seats: 0 }, 'seats'],
    [{ depositPercent: 101 }, 'depositPercent'], [{ reviews: [{ name: 'A' }] }, 'reviews'], [{ email: 'x' }, 'email'],
  ]
  for (const [change, field] of cases) {
    const res = await save(change)
    assert.equal(res.status, 422, field)
    assert.ok(res.data.errors[field], field)
  }
})

test('a new price is used at once and a hidden trip can not be booked', async () => {
  const before = (await client.get('/api/staff/settings', { as: staff })).data.trips.find((t: { slug: string }) => t.slug === 'dolphin-watching')
  const edit = { name: before.name, summary: before.summary, description: before.description, nameSw: 'Safari ya Pomboo', summarySw: before.sw.summary, descriptionSw: before.sw.description, priceAdult: 5000, priceChild: 2000, hidden: false }
  const url = '/api/staff/settings/trips/dolphin-watching'
  assert.equal((await client.put(url, { ...edit, priceAdult: null }, { as: staff })).status, 422)
  assert.equal((await client.put(url, edit, { as: staff })).status, 200)
  const made = await book({ locale: 'sw' })
  assert.deepEqual([made.data.total_price, made.data.package_name], [12000, 'Safari ya Pomboo'])
  await client.put(url, { ...edit, hidden: true }, { as: staff })
  assert.equal((await client.get('/api/public/packages/dolphin-watching')).status, 404)
  assert.ok((await book()).data.errors.package)
  await client.put(url, edit, { as: staff })
})

test('the reminder goes out once, the day before, after nine', async () => {
  const made = await book({ date: coastDay(345), email: later })
  await client.post(`/api/staff/bookings/${made.data.id}/confirm`, { total_price: 9000, note: 'Meet at the jetty' }, { as: staff })
  await settle()
  const at = (offset: number, hour: string) => new Date(`${coastDay(offset)}T${hour}:00+03:00`)
  assert.equal(await sendReminders(at(344, '08:30')), 0)
  assert.equal(await sendReminders(at(343, '10:00')), 0)
  assert.equal(await sendReminders(at(344, '10:00')), 1)
  assert.equal(await sendReminders(at(344, '11:00')), 0)
  mail.assertSent({ to: later, subject: /^Tomorrow:/ }, 1)
})
