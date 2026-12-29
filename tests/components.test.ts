import { test } from 'node:test'
import assert from 'node:assert/strict'
import { render, respond } from '@tylix/cli/testing'
import { departures, packages } from '../app/data/packages.js'

// render() compiles a page as tylix dev does and runs it in jsdom, with
// the API answered by the test.

const catalogue = { site: { phone: '', email: '' }, packages, departures, maxGuests: 20, firstDay: '2027-01-01', lastDay: '2027-12-31' }
const api = { 'GET /api/public/catalogue': catalogue }

async function fillIn(view: Awaited<ReturnType<typeof render>>) {
  await view.select('#b-trip', 'kisite-snorkelling')
  await view.select('#b-from', 'Ukunda / Diani')
  await view.type('#b-date', '2027-03-04')
  await view.type('#b-phone', '+254700000000')
}

test('the trip filter narrows the list', async () => {
  const view = await render('app/pages/components/TripGrid.tyx', { props: { packages } })
  assert.equal(view.getAll('.wd-trip').length, packages.length)
  await view.click(view.getByText('On land'))
  assert.equal(view.getAll('.wd-trip').length, packages.filter((p) => p.category === 'island').length)
})

test('the footer shows no contact details until they are filled in', async () => {
  const view = await render('app/pages/components/SiteFooter.tyx', { api })
  assert.doesNotMatch(view.text(), /Talk to us/)
  const filled = await render('app/pages/components/SiteFooter.tyx', {
    api: { 'GET /api/public/catalogue': { ...catalogue, site: { phone: '+254 700 000 000' } } },
  })
  assert.ok(filled.get('a[href="tel:+254700000000"]'))
})

test('an empty booking form says what is missing and sends nothing', async () => {
  const view = await render('app/pages/book.tyx', { url: '/book', api: { ...api, 'GET /api/me': respond(401) } })
  await view.submit('form')
  assert.match(view.text(), /Choose a trip\./)
  assert.match(view.text(), /Choose a date\./)
  assert.equal(view.requests.filter((r) => r.method === 'POST').length, 0)
})

test('a booking is sent and its reference shown', async () => {
  let sent: Record<string, unknown> = {}
  const view = await render('app/pages/book.tyx', {
    url: '/book?package=dolphin-watching&adults=3',
    api: {
      ...api,
      'GET /api/me': { id: 1, name: 'Amina' },
      'POST /api/bookings': (req: { body: Record<string, unknown> }) => {
        sent = req.body
        return respond(201, { reference: 'WD1-ABC234', phone: '+254700000000', package_name: 'Kisite Snorkelling', trip_date: '2027-03-04', departure: 'Ukunda / Diani' })
      },
    },
  })
  assert.equal(view.get<HTMLSelectElement>('#b-trip').value, 'dolphin-watching')
  await fillIn(view)
  await view.submit('form')
  assert.deepEqual(sent, { locale: 'en', resident: false, package: 'kisite-snorkelling', departure: 'Ukunda / Diani', date: '2027-03-04', adults: 3, children: 0, phone: '+254700000000', notes: '' })
  assert.match(view.text(), /WD1-ABC234/)
})

test('a visitor without an account gives a name and email and books', async () => {
  let sent: Record<string, unknown> = {}
  const view = await render('app/pages/book.tyx', {
    url: '/book',
    api: {
      ...api,
      'GET /api/me': respond(401),
      'POST /api/public/bookings': (req: { body: Record<string, unknown> }) => {
        sent = req.body
        return respond(201, { reference: 'WD1-ABC234', token: 'WD1-ABC234.key', phone: '+254700000000' })
      },
    },
  })
  await fillIn(view)
  await view.submit('form')
  assert.match(view.text(), /Enter your name\./)
  assert.deepEqual(sent, {})
  await view.type('#b-name', 'Amina')
  await view.type('#b-email', 'amina@example.com')
  await view.submit('form')
  assert.equal(sent.name, 'Amina')
  assert.equal(sent.email, 'amina@example.com')
  assert.ok(view.get('a[href="/trip/WD1-ABC234.key"]'))
})

test('an expired confirmation link offers a new one', async () => {
  let asked: unknown = null
  const view = await render('app/pages/Login.tyx', {
    url: '/login?verified=0',
    api: {
      ...api,
      'GET /api/me': respond(401),
      'POST /api/auth/resend-verification': (req: { body: unknown }) => {
        asked = req.body
        return { ok: true }
      },
    },
  })
  await view.type('#email', 'amina@example.com')
  await view.click(view.getByText('Send me a new link'))
  assert.deepEqual(asked, { email: 'amina@example.com' })
  assert.match(view.text(), /a new link is on its way/)
})

test('the WhatsApp button names the trip and stays away without a number', async () => {
  const site = { phone: '', email: '', whatsapp: '+254 700 000 000' }
  const page = { url: '/packages/kisite-snorkelling' }
  const none = await render('app/pages/components/SiteFooter.tyx', { ...page, api })
  assert.equal(none.getAll('.wd-whatsapp').length, 0)
  const view = await render('app/pages/components/SiteFooter.tyx', { ...page, api: { 'GET /api/public/catalogue': { ...catalogue, site } } })
  const href = view.get('.wd-whatsapp').getAttribute('href') ?? ''
  assert.match(href, /^https:\/\/wa\.me\/254700000000\?text=/)
  assert.match(decodeURIComponent(href), /Kisite/)
})

test('staff edit a price and the business details', async () => {
  // A trip with one price for everyone, not one per place.
  const trips = packages.filter((p) => !p.fares && !p.priceBoat).map((p) => ({ ...p, hidden: false }))
  const site = { phone: '', whatsapp: '', email: '', instagram: '', facebook: '', googleReviews: '', tripadvisor: '', seats: null, depositPercent: 0, reviews: [] }
  const sent: Record<string, any> = {}
  const view = await render('app/pages/staff/settings.tyx', {
    url: '/staff/settings',
    api: {
      ...api,
      'GET /api/me': { id: 1, email: 'crew@example.com', is_staff: true },
      'GET /api/staff/settings': { site, trips, mpesa: false },
      'PUT /api/staff/settings/trips/:slug': (req: { body: any }) => {
        sent.trip = req.body
        return { ...trips[0], priceAdult: req.body.priceAdult }
      },
      'PUT /api/staff/settings/site': (req: { body: any }) => {
        sent.site = req.body
        return req.body.seats === 0 ? respond(422, { errors: { seats: ['Enter at least 1, or leave it empty.'] } }) : { ...site, ...req.body }
      },
    },
  })
  await view.click(view.get(`[aria-label="Edit ${trips[0].name}"]`))
  await view.type('#t-priceAdult', 8500)
  await view.submit('form')
  assert.deepEqual([sent.trip.priceAdult, sent.trip.priceChild, sent.trip.name], [8500, null, trips[0].name])
  assert.match(view.text(), /KES 8,500 per adult/)

  await view.type('#f-seats', 0)
  await view.submit('[data-form="site"]')
  assert.match(view.text(), /Enter at least 1/)
  await view.type('#f-seats', 24)
  await view.type('#f-whatsapp', '+254 700 000 000')
  await view.click(view.getByText('Add a review'))
  await view.type('[aria-label="Name for review 1"]', 'Amina')
  await view.type('[aria-label="Text of review 1"]', 'Lovely day')
  await view.submit('[data-form="site"]')
  assert.deepEqual([sent.site.seats, sent.site.whatsapp, sent.site.reviews], [24, '+254 700 000 000', [{ name: 'Amina', text: 'Lovely day' }]])
  assert.match(view.text(), /Saved\./)
})
