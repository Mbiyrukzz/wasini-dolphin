import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createTestClient, render, respond, type TestClient } from '@tylix/cli/testing'
import { Mail } from '@tylix/mail'
import { Booking } from '../app/models/Booking.js'
import { User } from '../app/models/User.js'
import { coastDay } from '../app/validators/BookingValidator.js'

type Person = { id: number; email: string }
let client: TestClient
let mail: ReturnType<typeof Mail.fake>
let guest: Person
let staff: Person
let unverified: Person
const listed = process.env.STAFF_EMAILS

const book = async () =>
  (await client.post('/api/bookings', { package: 'dolphin-watching', departure: 'Shimoni', date: coastDay(9), adults: 2, children: 0, phone: '+254700000000' }, { as: guest })).data

before(async () => {
  client = await createTestClient()
  mail = Mail.fake()
  const make = async (name: string) =>
    (await User.create({ name, email: `${name}-${Date.now()}@example.com`, password: 'a-long-test-password' })) as unknown as Person
  guest = await make('guest')
  staff = await make('staff')
  unverified = await make('unverified')
  await User.markEmailVerified(guest.id)
  await User.markEmailVerified(staff.id)
  process.env.STAFF_EMAILS = ` ${staff.email.toUpperCase()} , ${unverified.email}`
})
after(async () => {
  Mail.restore()
  if (listed === undefined) delete process.env.STAFF_EMAILS
  else process.env.STAFF_EMAILS = listed
  for (const user of [guest, staff, unverified]) {
    if (!user) continue
    await Booking.query().where('user_id', user.id).delete()
    await User.delete(user.id)
  }
  await client.close()
})

test('only listed accounts with a confirmed email get in', async () => {
  const b = await book()
  assert.equal((await client.get('/api/staff/bookings')).status, 401)
  for (const as of [guest, unverified]) {
    assert.equal((await client.get('/api/staff/bookings', { as })).status, 403)
    for (const action of ['confirm', 'decline', 'cancel'])
      assert.equal((await client.post(`/api/staff/bookings/${b.id}/${action}`, { total_price: 1 }, { as })).status, 403)
  }
  assert.equal(((await Booking.find(b.id)) as { status: string }).status, 'requested')
  assert.equal((await client.get('/api/me', { as: guest })).data.is_staff, false)
  assert.equal((await client.get('/api/me', { as: staff })).data.is_staff, true)
})

test('staff confirm with a price, the guest sees it and is emailed, then staff cancel', async () => {
  const b = await book()
  const listing = await client.get('/api/staff/bookings', { as: staff })
  assert.equal(listing.data.bookings.find((x: { id: number }) => x.id === b.id).guest_email, guest.email)

  const url = `/api/staff/bookings/${b.id}`
  for (const total_price of [undefined, '', -5, 10.5]) assert.equal((await client.post(`${url}/confirm`, { total_price }, { as: staff })).status, 422)
  assert.equal((await client.post(`${url}/cancel`, {}, { as: staff })).status, 409)

  const done = await client.post(`${url}/confirm`, { total_price: 12000, note: 'Meet at the jetty' }, { as: staff })
  assert.equal(done.status, 200)
  assert.equal((await client.post(`${url}/decline`, {}, { as: staff })).status, 409)

  const seen = (await client.get('/api/bookings', { as: guest })).data.find((x: { id: number }) => x.id === b.id)
  assert.deepEqual([seen.status, seen.total_price, seen.staff_note], ['confirmed', 12000, 'Meet at the jetty'])

  assert.equal((await client.post(`${url}/cancel`, { note: 'Rough sea' }, { as: staff })).data.status, 'cancelled')
  await new Promise((resolve) => setTimeout(resolve, 200))
  mail.assertSent({ to: guest.email, subject: /is confirmed/ }, 1)
  mail.assertSent({ to: guest.email, subject: /is cancelled/ }, 1)
})

test('a declined or guest-cancelled booking is final', async () => {
  const declined = await book()
  assert.equal((await client.post(`/api/staff/bookings/${declined.id}/decline`, {}, { as: staff })).data.status, 'declined')
  assert.equal((await client.post(`/api/bookings/${declined.id}/cancel`, {}, { as: guest })).status, 409)

  const cancelled = await book()
  await client.post(`/api/bookings/${cancelled.id}/cancel`, {}, { as: guest })
  assert.equal((await client.post(`/api/staff/bookings/${cancelled.id}/confirm`, { total_price: 1 }, { as: staff })).status, 409)
})

test('the page asks for a price, confirms, and turns others away', async () => {
  const row = { id: 7, reference: 'WD1-AAAAAA', package_name: 'Dolphin Watching', departure: 'Shimoni', trip_date: '2027-03-04', adults: 2, children: 0, phone: '+254700000000', notes: null, staff_note: null, total_price: null, status: 'requested', guest_name: 'Amina', guest_email: 'amina@example.com', paid: 0, receipt: null, uses_boat: true, token: 'x' }
  let sent: unknown = null
  const view = await render('app/pages/staff.tyx', {
    url: '/staff',
    api: {
      'GET /api/me': { id: 1, email: 'crew@example.com', is_staff: true },
      'GET /api/staff/bookings': { today: '2027-01-01', seats: null, bookings: [row] },
      'POST /api/staff/bookings/:id/confirm': (req: { body: unknown }) => {
        sent = req.body
        return { ...row, status: 'confirmed', total_price: 9000 }
      },
    },
  })
  await view.click(view.getByText('Confirm'))
  await view.submit('form')
  assert.match(view.text(), /Enter the total price/)
  assert.equal(sent, null)
  await view.type('#s-price', 9000)
  await view.submit('form')
  assert.deepEqual(sent, { note: '', total_price: 9000, overbook: false })
  assert.match(view.text(), /To confirm \(0\).*Confirmed \(1\)/)

  const denied = await render('app/pages/staff.tyx', {
    url: '/staff', allowErrors: true,
    api: { 'GET /api/me': { id: 2, email: 'guest@example.com' }, 'GET /api/staff/bookings': respond(403, { error: 'no' }) },
  })
  assert.match(denied.text(), /for staff only/)
})
