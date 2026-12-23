import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import { createTestClient, type TestClient } from '@tylix/cli/testing'
import { Mail } from '@tylix/mail'
import { Booking } from '../app/models/Booking.js'
import { Payment } from '../app/models/Payment.js'
import { Setting } from '../app/models/Setting.js'
import { coastDay } from '../app/validators/BookingValidator.js'

// A stand-in for Paystack: nothing real is charged.
let server: Server
let client: TestClient
let mail: ReturnType<typeof Mail.fake>
const saved = { ...process.env }
const email = `card-${Date.now()}@example.com`
const made: number[] = []
const known = new Map<string, Record<string, unknown>>()
let asked: Record<string, unknown> = {}

before(async () => {
  server = createServer((req, res) => {
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json')
      if (req.headers.authorization !== 'Bearer sk_test') return res.writeHead(401).end('{"status":false}')
      if (req.method === 'POST') {
        asked = JSON.parse(raw)
        known.set(String(asked.reference), { reference: asked.reference, status: 'abandoned', amount: asked.amount, currency: asked.currency })
        return res.end(JSON.stringify({ status: true, data: { authorization_url: 'https://checkout.example/abc' } }))
      }
      const data = known.get(req.url!.split('/').pop()!)
      res.writeHead(data ? 200 : 404).end(JSON.stringify({ status: !!data, data }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  for (const key of Object.keys(process.env)) if (key.startsWith('MPESA_')) delete process.env[key]
  Object.assign(process.env, { PAYSTACK_SECRET_KEY: 'sk_test', PAYSTACK_BASE_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}` })
  client = await createTestClient()
  for (const key of Object.keys(process.env)) if (key.startsWith('MPESA_')) delete process.env[key]
  mail = Mail.fake()
  await Setting.query().where('name', 'site').delete()
  await Setting.create({ name: 'site', value: JSON.stringify({ depositPercent: 30 }) })
})
after(async () => {
  Mail.restore()
  if (made.length) await Payment.query().whereIn('booking_id', made).delete()
  await Booking.query().where('guest_email', email).delete()
  await Setting.query().where('name', 'site').delete()
  delete process.env.PAYSTACK_SECRET_KEY
  delete process.env.PAYSTACK_BASE_URL
  Object.assign(process.env, saved)
  await client.close()
  server.close()
})

test('a card deposit counts only when Paystack confirms the right amount', async () => {
  const { data } = await client.post('/api/public/bookings', { package: 'dolphin-watching', departure: 'Shimoni', date: coastDay(310), adults: 1, children: 0, phone: '+447700900000', name: 'Anna', email })
  made.push(data.id)
  const url = `/api/public/trips/${data.token}`
  assert.equal((await client.post(`${url}/card`, {})).status, 409)
  await Booking.update(data.id, { status: 'confirmed', total_price: 10001 })
  assert.deepEqual((await client.get(url)).data.pay_with, ['card'])

  const go = await client.post(`${url}/card`, {})
  assert.deepEqual([go.status, go.data.url], [202, 'https://checkout.example/abc'])
  assert.deepEqual([asked.amount, asked.currency, asked.email], [300100, 'KES', email])
  assert.ok(String(asked.callback_url).endsWith(`/trip/${data.token}`))
  const reference = String(asked.reference)

  // Not paid yet, whatever a stranger claims.
  const tell = (body: object) => client.post('/api/public/card', body)
  await tell({ event: 'charge.success', data: { reference, status: 'success', amount: 300100 } })
  await tell({ data: { reference: "x' OR 1=1" } })
  await tell({})
  assert.deepEqual([(await client.get(url)).data.paid, (await client.get(url)).data.can_pay], [0, true])

  known.set(reference, { reference, status: 'success', amount: 100, currency: 'KES' })
  await tell({ data: { reference } })
  assert.equal((await client.get(url)).data.paid, 0)

  known.set(reference, { reference, status: 'success', amount: 300100, currency: 'KES' })
  await tell({ data: { reference } })
  await tell({ data: { reference } })
  const seen = (await client.get(url)).data
  assert.deepEqual([seen.paid, seen.receipt, seen.can_pay], [3001, reference, false])
  await new Promise((resolve) => setTimeout(resolve, 250))
  mail.assertSent({ to: email, subject: /deposit/ }, 1)
  assert.equal((await client.post(`${url}/card`, {})).status, 409)
})

test('a guest coming back from the card page is checked right away', async () => {
  const { data } = await client.post('/api/public/bookings', { package: 'dolphin-watching', departure: 'Shimoni', date: coastDay(311), adults: 1, children: 0, phone: '+447700900000', name: 'Anna', email })
  made.push(data.id)
  await Booking.update(data.id, { status: 'confirmed', total_price: 1000 })
  await client.post(`/api/public/trips/${data.token}/card`, {})
  const reference = String(asked.reference)
  known.set(reference, { reference, status: 'success', amount: 30000, currency: 'KES' })
  assert.equal((await client.get(`/api/public/trips/${data.token}`)).data.paid, 300)
})
