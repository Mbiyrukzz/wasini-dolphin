import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import { createTestClient, type TestClient } from '@tylix/cli/testing'
import { Mail } from '@tylix/mail'
import { Booking } from '../app/models/Booking.js'
import { Payment } from '../app/models/Payment.js'
import { Setting } from '../app/models/Setting.js'
import { callbackKey } from '../app/services/Deposits.js'
import { coastDay } from '../app/validators/BookingValidator.js'

// A stand-in for Safaricom's API: no real M-Pesa request leaves this test.
let server: Server
let client: TestClient
let mail: ReturnType<typeof Mail.fake>
let asked: Record<string, unknown>[] = []
let accept = true
let kept: { name: string; value: string }[] = []
const saved = { ...process.env }
const email = `payer-${Date.now()}@example.com`
const made: number[] = []

before(async () => {
  server = createServer((req, res) => {
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json')
      if (req.url!.startsWith('/oauth')) return res.end(JSON.stringify({ access_token: 'token' }))
      asked.push(JSON.parse(raw))
      if (!accept) return res.writeHead(500).end(JSON.stringify({ errorMessage: 'down' }))
      res.end(JSON.stringify({ ResponseCode: '0', CheckoutRequestID: `ws_CO_${Date.now()}_${asked.length}` }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  Object.assign(process.env, { MPESA_BASE_URL: `http://127.0.0.1:${port}`, MPESA_CONSUMER_KEY: 'k', MPESA_CONSUMER_SECRET: 's', MPESA_SHORTCODE: '174379', MPESA_PASSKEY: 'p', MPESA_TILL: '' })
  client = await createTestClient()
  mail = Mail.fake()
  kept = ((await Setting.query().get()) as unknown as typeof kept).map(({ name, value }) => ({ name, value }))
  await Setting.query().where('name', 'site').delete()
  await Setting.create({ name: 'site', value: JSON.stringify({ depositPercent: 30 }) })
})
after(async () => {
  Mail.restore()
  if (made.length) await Payment.query().whereIn('booking_id', made).delete()
  await Booking.query().where('guest_email', email).delete()
  await Setting.query().where('name', 'site').delete()
  for (const row of kept) if (row.name === 'site') await Setting.create(row)
  for (const key of Object.keys(process.env)) if (key.startsWith('MPESA_')) delete process.env[key]
  for (const [key, value] of Object.entries(saved)) if (key.startsWith('MPESA_')) process.env[key] = value
  await client.close()
  server.close()
})

async function confirmed() {
  const { data } = await client.post('/api/public/bookings', { package: 'dolphin-watching', departure: 'Shimoni', date: coastDay(340), adults: 1, children: 0, phone: '0712 345 678', name: 'Amina', email })
  made.push(data.id)
  await Booking.update(data.id, { status: 'confirmed', total_price: 10001 })
  const url = `/api/public/trips/${data.token}`
  const last = async () => ((await Payment.query().where('booking_id', data.id).orderBy('id').get()) as unknown as { id: number; status: string; receipt: string }[]).at(-1)!
  const report = async (code: number, amount = 3001, receipt = 'QAB1CD2EFG', key?: string) => {
    const p = await last()
    return client.post(`/api/public/mpesa/${p.id}/${key ?? callbackKey(p.id)}`, {
      Body: { stkCallback: { ResultCode: code, ResultDesc: 'x', ...(code === 0 ? { CallbackMetadata: { Item: [{ Name: 'Amount', Value: amount }, { Name: 'MpesaReceiptNumber', Value: receipt }] } } : {}) } },
    })
  }
  const see = async () => (await client.get(url)).data
  return { data, url, last, report, see }
}

test('a deposit is asked for, paid once and shown', async () => {
  const b = await confirmed()
  assert.deepEqual([(await b.see()).deposit, (await b.see()).can_pay], [3001, true])
  assert.equal((await client.post(`${b.url}/pay`, { phone: '12' })).status, 422)
  const paying = await client.post(`${b.url}/pay`, { phone: '0712 345 678', amount: 1 })
  assert.deepEqual([paying.status, paying.data.payment], [202, 'pending'])
  const request = asked.at(-1)!
  assert.deepEqual([request.Amount, request.PartyA, request.PartyB, request.TransactionType], [3001, '254712345678', '174379', 'CustomerPayBillOnline'])
  assert.ok(String(request.CallBackURL).endsWith(callbackKey((await b.last()).id)))
  assert.equal((await client.post(`${b.url}/pay`, { phone: '0712345678' })).status, 409)

  await b.report(0, 3001, 'FAKE', 'wrong-key')
  assert.equal((await b.last()).status, 'pending')
  await b.report(0, 1)
  assert.equal((await b.last()).status, 'pending')

  await b.report(0)
  await b.report(0)
  await b.report(1032)
  const seen = await b.see()
  assert.deepEqual([seen.paid, seen.receipt, seen.can_pay], [3001, 'QAB1CD2EFG', false])
  await new Promise((resolve) => setTimeout(resolve, 250))
  mail.assertSent({ to: email, subject: /deposit/ }, 1)
  assert.equal((await client.post(`${b.url}/pay`, { phone: '0712345678' })).status, 409)
})

test('a refused payment can be tried again, and late money still counts', async () => {
  const b = await confirmed()
  await client.post(`${b.url}/pay`, { phone: '0712345678' })
  await b.report(1032)
  assert.deepEqual([(await b.see()).payment, (await b.see()).can_pay], ['failed', true])
  await b.report(0)
  assert.equal((await b.see()).paid, 3001)
})

test('two clicks at once send one prompt', async () => {
  const b = await confirmed()
  const count = asked.length
  const both = await Promise.all([client.post(`${b.url}/pay`, { phone: '0712345678' }), client.post(`${b.url}/pay`, { phone: '0712345678' })])
  assert.deepEqual(both.map((r) => r.status).sort(), [202, 409])
  assert.equal(asked.length, count + 1)
})

test('when M-Pesa is down the guest is told', async () => {
  const b = await confirmed()
  accept = false
  assert.equal((await client.post(`${b.url}/pay`, { phone: '0712345678' })).status, 502)
  accept = true
  assert.equal((await b.see()).can_pay, true)
})
