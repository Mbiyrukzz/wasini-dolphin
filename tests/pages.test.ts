import { test } from 'node:test'
import assert from 'node:assert/strict'
import { render, respond } from '@tylix/cli/testing'
import { departures, packages } from '../app/data/packages.js'

// The contact and reviews pages, and prices by place on the booking page.

const site = { phone: '', email: '', reviews: [] }
const catalogue = { site, packages, departures, maxGuests: 20, firstDay: '2027-01-01', lastDay: '2027-12-31' }
const api = { 'GET /api/public/catalogue': catalogue, 'GET /api/me': respond(401) }
type Sent = { body: Record<string, unknown> }
type View = Awaited<ReturnType<typeof render>>

/** What these elements say. view.text() also holds the page's script, where every message appears. */
const seen = (view: View, selector: string) => view.getAll(selector).map((e) => e.textContent?.replace(/\s+/g, ' ').trim())

test('the contact form names what is missing, then sends', async () => {
  const sent: Sent['body'][] = []
  const view = await render('app/pages/contact.tyx', { url: '/contact', api: { ...api, 'POST /api/public/messages': (req: Sent) => { sent.push(req.body); return respond(201, { ok: true }) } } })
  assert.deepEqual(seen(view, 'aside h2'), ['Where trips start'])
  await view.submit('form')
  assert.deepEqual(seen(view, '.wd-error'), ['Enter your name.', 'Enter your email address.', 'Write your message.'])
  assert.equal(sent.length, 0)
  await view.type('#c-name', 'Amina')
  await view.type('#c-email', 'amina@example.com')
  await view.type('#c-body', 'Do you sail on Sundays?')
  await view.submit('form')
  assert.deepEqual(sent, [{ name: 'Amina', email: 'amina@example.com', phone: '', body: 'Do you sail on Sundays?', website: '', locale: 'en' }])
  assert.match(seen(view, '[role=status]')[0] ?? '', /Message sent.*amina@example\.com/)
  assert.equal(view.getAll('form').length, 0)
})

test('the reviews page lists reviews and takes a new one', async () => {
  const sent: Sent['body'][] = []
  const view = await render('app/pages/reviews.tyx', {
    url: '/reviews',
    api: { ...api, 'GET /api/public/reviews': [{ name: 'Juma', text: 'Great crew', rating: 4 }, { name: 'Anna', text: 'Lovely lunch' }], 'POST /api/public/reviews': (req: Sent) => { sent.push(req.body); return respond(201, { ok: true }) } },
  })
  assert.deepEqual(seen(view, 'figure'), ['★★★★☆Great crewJuma', 'Lovely lunchAnna'])
  assert.equal(view.get('.wd-stars').getAttribute('aria-label'), '4 of 5 stars')
  await view.submit('form')
  assert.deepEqual(seen(view, '.wd-error'), ['Choose how many stars.', 'Write your review.', 'Enter your name.', 'Enter your email address.'])
  await view.select('#r-rating', '5')
  await view.type('#r-body', 'A lovely day')
  await view.type('#r-name', 'Amina')
  await view.type('#r-email', 'amina@example.com')
  await view.submit('form')
  assert.deepEqual([sent.length, sent[0].rating, sent[0].body], [1, 5, 'A lovely day'])
  assert.match(seen(view, '[role=status]')[0] ?? '', /We read every review/)
})

test('the booking page shows the price for the place and the guest', async () => {
  const view = await render('app/pages/book.tyx', { url: '/book?package=wasini-island-day', api })
  const price = () => seen(view, 'aside dd').at(-1)
  assert.equal(price(), 'Depends on where you start')
  await view.select('#b-from', 'Ukunda / Diani')
  assert.equal(price(), 'US$180')
  await view.click('#b-resident')
  assert.equal(price(), 'KES 12,000')
  await view.select('#b-trip', 'private-tour')
  assert.equal(price(), 'KES 30,000')
  assert.equal(view.getAll('#b-resident').length, 0)
})
