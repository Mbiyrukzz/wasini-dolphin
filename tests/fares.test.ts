import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createTestClient, type TestClient } from '@tylix/cli/testing'
import { Mail } from '@tylix/mail'
import { Booking } from '../app/models/Booking.js'
import { Setting } from '../app/models/Setting.js'
import { User } from '../app/models/User.js'
import { priceText } from '../app/services/Say.js'
import { coastDay } from '../app/validators/BookingValidator.js'

let client: TestClient
let staff: { id: number; email: string }
const listed = process.env.STAFF_EMAILS
const stamp = Date.now()
const made: number[] = []
let n = 0

const book = async (change: object) => {
  // A new address each time: one address may only book a few times an hour.
  const res = await client.post('/api/public/bookings', { package: 'wasini-island-day', departure: 'Shimoni', date: coastDay(300), adults: 2, children: 0, phone: '+254700000000', name: 'Amina', email: `fare-${stamp}-${n++}@example.com`, ...change })
  assert.equal(res.status, 201)
  made.push(res.data.id)
  return [res.data.total_price, res.data.quote_usd, res.data.resident]
}

before(async () => {
  client = await createTestClient()
  Mail.fake()
  staff = (await User.create({ name: 'fares', email: `fares-${stamp}@example.com`, password: 'a-long-test-password' })) as unknown as typeof staff
  await User.markEmailVerified(staff.id)
  process.env.STAFF_EMAILS = staff.email
})
after(async () => {
  Mail.restore()
  if (listed === undefined) delete process.env.STAFF_EMAILS
  else process.env.STAFF_EMAILS = listed
  if (made.length) await Booking.query().whereIn('id', made).delete()
  await Setting.query().where('name', 'trip:wasini-island-day').delete()
  await User.delete(staff.id)
  await client.close()
})

test('citizens pay shillings and foreigners are quoted dollars, by place', async () => {
  for (const [departure, kes, usd] of [['Shimoni', 9000, 140], ['Ukunda / Diani', 12000, 180], ['Mombasa', 14000, 220]] as const) {
    assert.deepEqual(await book({ departure, resident: true }), [kes, null, 1])
    assert.deepEqual(await book({ departure }), [null, usd, 0])
  }
  // No child price is set, so staff price a family.
  assert.deepEqual(await book({ children: 1, resident: true }), [null, null, 1])
})

test('the marine tour says what its price covers, in both languages', async () => {
  const tour = async (lang: string) => (await client.get(`/api/public/packages/wasini-island-day?lang=${lang}`)).data
  const [en, sw] = [await tour('en'), await tour('sw')]
  assert.equal(en.name, 'Kisite-Mpunguti Marine Tour')
  for (const item of ['Transport', 'boat trip', 'park fees', 'diving, with all the gear', 'Meals']) assert.ok(en.includes.some((x: string) => x.includes(item)), item)
  assert.ok(!en.excludes?.length && !sw.excludes?.length)
  assert.equal(sw.includes.length, en.includes.length)
  assert.notDeepEqual(sw.includes, en.includes)
})

test('a private tour costs the same for any group', async () => {
  assert.deepEqual(await book({ package: 'private-tour', adults: 1, resident: true }), [30000, null, 0])
  assert.deepEqual(await book({ package: 'private-tour', adults: 6, children: 3, departure: 'Mombasa' }), [30000, null, 0])
})

test('staff change the prices by place, and mistakes are named', async () => {
  const { trips, departures } = (await client.get('/api/staff/settings', { as: staff })).data
  const t = trips.find((x: { slug: string }) => x.slug === 'wasini-island-day')
  const edit = { name: t.name, summary: t.summary, description: t.description, nameSw: t.sw.name, summarySw: t.sw.summary, descriptionSw: t.sw.description, hidden: false }
  const save = (change: object) => client.put('/api/staff/settings/trips/wasini-island-day', { ...edit, ...change }, { as: staff })
  assert.equal(departures.length, 3)
  for (const fares of [[{ from: 'Nairobi', citizen: 1 }], [{ from: 'Shimoni', citizen: -1 }], [{ from: 'Shimoni', foreigner: 7.5 }], 'x', [null]])
    assert.ok((await save({ fares })).data.errors.fares, JSON.stringify(fares))
  assert.ok((await save({ priceBoat: 0 })).data.errors.priceBoat)

  const res = await save({ fares: [{ from: 'Shimoni', citizen: 5000, foreigner: null }, { from: 'Mombasa', citizen: null, foreigner: null }] })
  assert.deepEqual(res.data.fares, [{ from: 'Shimoni', citizen: 5000, foreigner: null }])
  assert.deepEqual(await book({ resident: true }), [10000, null, 1])
  assert.deepEqual(await book({}), [null, null, 0])
  assert.deepEqual(await book({ departure: 'Mombasa', resident: true }), [null, null, 1])
})

test('a price reads the same in emails before and after staff confirm it', () => {
  assert.equal(priceText({ total_price: null, quote_usd: 140 }), 'US$140')
  assert.equal(priceText({ total_price: 18200, quote_usd: 140 }), 'KES 18,200 (US$140)')
  assert.equal(priceText({ total_price: 9000, quote_usd: null }), 'KES 9,000')
  assert.equal(priceText({ total_price: null, quote_usd: null }), '')
})
