import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createTestClient, type TestClient } from '@tylix/cli/testing'
import { Mail } from '@tylix/mail'
import { GuestReview } from '../app/models/GuestReview.js'
import { Message } from '../app/models/Message.js'
import { User } from '../app/models/User.js'

type Person = { id: number; email: string }
let client: TestClient
let mail: ReturnType<typeof Mail.fake>
let staff: Person
let guest: Person
const saved = { staff: process.env.STAFF_EMAILS, office: process.env.BOOKINGS_EMAIL }
const email = `writer-${Date.now()}@example.com`
const letter = { name: 'Amina', email, body: 'Do you sail on Sundays?\nWe are six.' }
const review = { name: 'Amina', email, rating: 5, body: 'A lovely day.' }

/** Emails go out in the background: wait for one instead of guessing how long it takes. */
async function sentTo(to: string, subject: RegExp) {
  for (let i = 0; i < 100; i++) {
    const found = mail.find({ to, subject })
    if (found.length) return found as unknown as { replyTo: { address: string }[]; html: string }[]
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return []
}

before(async () => {
  client = await createTestClient()
  mail = Mail.fake()
  const make = async (name: string) => (await User.create({ name, email: `${name}-${Date.now()}@example.com`, password: 'a-long-test-password' })) as unknown as Person
  staff = await make('inbox')
  guest = await make('reader')
  await User.markEmailVerified(staff.id)
  process.env.STAFF_EMAILS = staff.email
  process.env.BOOKINGS_EMAIL = 'office@example.com'
})
after(async () => {
  Mail.restore()
  for (const [key, value] of [['STAFF_EMAILS', saved.staff], ['BOOKINGS_EMAIL', saved.office]] as const) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  await Message.query().where('email', email).delete()
  await GuestReview.query().where('email', email).delete()
  for (const user of [staff, guest]) if (user) await User.delete(user.id)
  await client.close()
})

test('mistakes in both forms are named, in the visitor’s language', async () => {
  const cases: [string, object, string][] = [
    ['messages', { ...letter, body: '  ' }, 'body'], ['messages', { ...letter, email: 'x' }, 'email'], ['messages', { ...letter, name: 'a <b>' }, 'name'], ['messages', { ...letter, phone: 'call me' }, 'phone'],
    ['reviews', { ...review, rating: 6 }, 'rating'], ['reviews', { ...review, rating: null }, 'rating'], ['reviews', { ...review, body: '' }, 'body'],
  ]
  for (const [path, body, field] of cases) {
    const res = await client.post(`/api/public/${path}`, body)
    assert.equal(res.status, 422, field)
    assert.deepEqual(Object.keys(res.data.errors), [field])
  }
  assert.equal((await client.post('/api/public/messages', { ...letter, body: '', locale: 'sw' })).data.errors.body[0], 'Andika ujumbe wako.')
  assert.equal((await Message.where('email', email).get()).length, 0)
})

test('a message reaches the office and the staff page; robots are ignored', async () => {
  assert.equal((await client.post('/api/public/messages', { ...letter, website: 'https://spam.example' })).status, 201)
  assert.equal((await Message.where('email', email).get()).length, 0)

  assert.equal((await client.post('/api/public/messages', { ...letter, body: `${letter.body} <b>x</b>`, phone: '', answered: 1 })).status, 201)
  const [sent] = await sentTo('office@example.com', /Message from Amina/)
  assert.equal(sent.replyTo[0].address, email)
  assert.match(sent.html, /Sundays/)
  assert.doesNotMatch(sent.html, /<b>x/)

  const mine = (await client.get('/api/staff/inbox', { as: staff })).data.messages.find((m: { email: string }) => m.email === email)
  assert.equal(mine.answered, 0)
  const url = `/api/staff/messages/${mine.id}`
  assert.equal((await client.post(`${url}/answered`, { answered: true }, { as: staff })).data.answered, 1)
  assert.equal((await client.post(`${url}/answered`, { answered: false }, { as: staff })).data.answered, 0)
  assert.equal((await client.delete(url, { as: staff })).status, 200)
  assert.equal((await client.post(`${url}/answered`, {}, { as: staff })).status, 404)
})

test('a review shows only after staff publish it, without the email address', async () => {
  const shown = async () => (await client.get('/api/public/reviews')).data as { text: string; rating: number }[]
  assert.equal((await client.post('/api/public/reviews', { ...review, published: 1 })).status, 201)
  assert.ok(!(await shown()).some((r) => r.text === review.body))
  const { id } = (await client.get('/api/staff/inbox', { as: staff })).data.reviews.find((r: { email: string }) => r.email === email)
  assert.equal((await client.post(`/api/staff/reviews/${id}/publish`, {}, { as: staff })).data.published, 1)

  assert.deepEqual((await shown())[0], { name: 'Amina', text: review.body, rating: 5 })
  const home = (await client.get('/api/public/catalogue')).data.site.reviews
  assert.equal(home[0].text, review.body)
  assert.doesNotMatch(JSON.stringify([await shown(), home]), new RegExp(email))

  await client.delete(`/api/staff/reviews/${id}`, { as: staff })
  assert.ok(!(await shown()).some((r) => r.text === review.body))
})

test('only staff reach the inbox', async () => {
  for (const [as, status] of [[undefined, 401], [guest, 403]] as const) {
    assert.equal((await client.get('/api/staff/inbox', { as })).status, status)
    assert.equal((await client.post('/api/staff/messages/1/answered', {}, { as })).status, status)
    assert.equal((await client.post('/api/staff/reviews/1/publish', {}, { as })).status, status)
    assert.equal((await client.delete('/api/staff/messages/1', { as })).status, status)
    assert.equal((await client.delete('/api/staff/reviews/1', { as })).status, status)
  }
})
