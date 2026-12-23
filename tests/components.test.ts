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
  await view.select('#b-from', 'Diani Beach')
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
        return respond(201, { reference: 'WD1-ABC234', phone: '+254700000000', package_name: 'Kisite Snorkelling', trip_date: '2027-03-04', departure: 'Diani Beach' })
      },
    },
  })
  assert.equal(view.get<HTMLSelectElement>('#b-trip').value, 'dolphin-watching')
  await fillIn(view)
  await view.submit('form')
  assert.deepEqual(sent, { package: 'kisite-snorkelling', departure: 'Diani Beach', date: '2027-03-04', adults: 3, children: 0, phone: '+254700000000', notes: '' })
  assert.match(view.text(), /WD1-ABC234/)
})

test('a visitor without an account keeps what they typed', async () => {
  const view = await render('app/pages/book.tyx', {
    url: '/book',
    allowErrors: true,
    api: { ...api, 'GET /api/me': respond(401), 'POST /api/bookings': respond(401, { error: 'Unauthorized' }) },
  })
  await fillIn(view)
  await view.submit('form')
  const draft = JSON.parse(view.window.localStorage.getItem('wd:booking') ?? '{}')
  assert.equal(draft.package, 'kisite-snorkelling')

  const back = await render('app/pages/book.tyx', { url: '/book', storage: { 'wd:booking': draft }, api: { ...api, 'GET /api/me': { id: 1 } } })
  assert.equal(back.get<HTMLInputElement>('#b-phone').value, '+254700000000')
  assert.equal(back.get<HTMLSelectElement>('#b-from').value, 'Diani Beach')
})
