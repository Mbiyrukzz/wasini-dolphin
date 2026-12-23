import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createTestClient, type TestClient } from '@tylix/cli/testing'
import { Mail } from '@tylix/mail'
import { packages } from '../app/data/packages.js'
import { Booking } from '../app/models/Booking.js'
import { PasswordReset } from '../app/models/PasswordReset.js'
import { User } from '../app/models/User.js'
import { coastDay } from '../app/validators/BookingValidator.js'

// Runs against the database in .env. Point tests at their own database
// with a separate env file, e.g. DATABASE_FILENAME=database.test.sqlite.

let client: TestClient
let guest: { id: number; email: string }
let other: { id: number; email: string }
let mail: ReturnType<typeof Mail.fake>

const trip = {
  package: 'wasini-island-day',
  departure: 'Shimoni',
  date: coastDay(10),
  adults: 2,
  children: 1,
  phone: '+254 700 000 000',
  notes: 'One of us is allergic to prawns',
}

before(async () => {
  client = await createTestClient()
  mail = Mail.fake()
  const stamp = Date.now()
  guest = (await User.create({ name: 'Test Guest', email: `guest-${stamp}@example.com`, password: 'a-long-test-password' })) as typeof guest
  other = (await User.create({ name: 'Other Guest', email: `other-${stamp}@example.com`, password: 'a-long-test-password' })) as typeof other
})
after(async () => {
  Mail.restore()
  for (const user of [guest, other]) {
    if (!user) continue
    await Booking.query().where('user_id', user.id).delete()
    await PasswordReset.query().where('email', user.email).delete()
    await User.delete(user.id)
  }
  await client.close()
})

test('the catalogue is open to everyone', async () => {
  const res = await client.get('/api/public/catalogue')
  assert.equal(res.status, 200)
  assert.equal(res.data.packages.length, packages.length)
  assert.equal((await client.get('/api/public/packages/shimoni-caves')).data.slug, 'shimoni-caves')
  assert.equal((await client.get('/api/public/packages/nope')).status, 404)
})

test('booking needs a login', async () => {
  assert.equal((await client.post('/api/bookings', trip)).status, 401)
  assert.equal((await client.get('/api/bookings')).status, 401)
})

test('a guest books, sees and cancels a trip; nobody else can', async () => {
  const made = await client.post('/api/bookings', { ...trip, status: 'confirmed', total_price: 1, user_id: other.id }, { as: guest })
  assert.equal(made.status, 201)
  assert.match(made.data.reference, /^WD1-[A-Z2-9]{6}$/)
  // Status, price and owner come from the server, whatever was sent.
  assert.equal(made.data.status, 'requested')
  assert.notEqual(made.data.total_price, 1)
  assert.equal(made.data.can_cancel, true)

  const mine = await client.get('/api/bookings', { as: guest })
  assert.deepEqual(mine.data.map((b: { id: number }) => b.id), [made.data.id])
  assert.deepEqual((await client.get('/api/bookings', { as: other })).data, [])

  assert.equal((await client.post(`/api/bookings/${made.data.id}/cancel`, {}, { as: other })).status, 404)
  const cancelled = await client.post(`/api/bookings/${made.data.id}/cancel`, {}, { as: guest })
  assert.equal(cancelled.data.status, 'cancelled')
  assert.equal((await client.post(`/api/bookings/${made.data.id}/cancel`, {}, { as: guest })).status, 409)

  await new Promise((resolve) => setTimeout(resolve, 200))
  mail.assertSent({ to: guest.email, view: 'booking' })
})

test('bad bookings are refused with a message per field', async () => {
  const cases: [Record<string, unknown>, string][] = [
    [{ package: 'moon-trip' }, 'package'],
    [{ departure: 'Paris' }, 'departure'],
    [{ date: coastDay(0) }, 'date'],
    [{ date: '2027-02-31' }, 'date'],
    [{ date: coastDay(400) }, 'date'],
    [{ adults: 0 }, 'adults'],
    [{ adults: 15, children: 15 }, 'adults'],
    [{ children: -1 }, 'children'],
    [{ phone: 'call me' }, 'phone'],
  ]
  for (const [change, field] of cases) {
    const res = await client.post('/api/bookings', { ...trip, ...change }, { as: guest })
    assert.equal(res.status, 422, JSON.stringify(change))
    assert.ok(res.data.errors[field], `${JSON.stringify(change)} should name ${field}`)
  }
})

test('a password reset link works once, and not after it expires', async () => {
  const { rawToken } = await PasswordReset.issue(guest.email)
  const record = await PasswordReset.findValid(rawToken, guest.email)
  assert.ok(record)
  await PasswordReset.updateWhere({ id: record.id }, { expires_at: new Date(Date.now() - 60_000).toISOString() })
  assert.equal(await PasswordReset.findValid(rawToken, guest.email), null)
  await PasswordReset.updateWhere({ id: record.id }, { expires_at: new Date(Date.now() + 60_000).toISOString() })
  assert.equal(await PasswordReset.consume(record), true)
  assert.equal(await PasswordReset.findValid(rawToken, guest.email), null)
})
