import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createTestClient, render, respond, type TestClient } from '@tylix/cli/testing'
import { Story } from '../app/models/Story.js'
import { User } from '../app/models/User.js'
import { coastDay } from '../app/validators/BookingValidator.js'

type Person = { id: number; email: string }
type Saved = { id: number; slug: string; title: string; body: string; cover_image: string | null; cover_alt: string | null; published: number; published_on: string | null }
let client: TestClient
let staff: Person
let guest: Person
const listed = process.env.STAFF_EMAILS
const made: number[] = []
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const text = { title: 'Dolphins at dawn', body: 'We left early.\n\nThen they came.' }

const write = async (body: object) => {
  const res = await client.post('/api/staff/stories', body, { as: staff })
  if (res.status === 201) made.push(res.data.id)
  return res as { status: number; data: Saved & { errors: Record<string, string[]> } }
}
const edit = (id: number, body: object) => client.put(`/api/staff/stories/${id}`, body, { as: staff })
const list = async (lang = 'en') => (await client.get(`/api/public/stories?lang=${lang}`)).data as Record<string, string>[]
const read = (slug: string, lang = 'en') => client.get(`/api/public/stories/${slug}?lang=${lang}`)

before(async () => {
  client = await createTestClient()
  const make = async (name: string) => (await User.create({ name, email: `${name}-${Date.now()}@example.com`, password: 'a-long-test-password' })) as unknown as Person
  staff = await make('author')
  guest = await make('visitor')
  await User.markEmailVerified(staff.id)
  process.env.STAFF_EMAILS = staff.email
})
after(async () => {
  if (listed === undefined) delete process.env.STAFF_EMAILS
  else process.env.STAFF_EMAILS = listed
  for (const id of made) await client.delete(`/api/staff/stories/${id}`, { as: staff }).catch(() => {})
  await Story.query().whereIn('id', [0, ...made]).delete()
  for (const user of [staff, guest]) if (user) await User.delete(user.id)
  await client.close()
})

test('only staff can write, change, delete or see drafts', async () => {
  for (const [as, status] of [[undefined, 401], [guest, 403]] as const) {
    assert.equal((await client.get('/api/staff/stories', { as })).status, status)
    assert.equal((await client.post('/api/staff/stories', text, { as })).status, status)
    assert.equal((await client.put('/api/staff/stories/1', text, { as })).status, status)
    assert.equal((await client.delete('/api/staff/stories/1', { as })).status, status)
  }
})

test('a draft needs only a title and stays off the site until it is published', async () => {
  assert.deepEqual(Object.keys((await write({ title: '  ', body: 'x' })).data.errors), ['title'])
  const { data: draft } = await write({ title: 'Dolphins' })
  assert.deepEqual([draft.slug, draft.published, draft.published_on], ['dolphins', 0, null])
  assert.ok(!(await list()).some((s) => s.slug === draft.slug))
  assert.equal((await read(draft.slug)).status, 404)

  assert.deepEqual(Object.keys((await edit(draft.id, { title: 'Dolphins', published: true })).data.errors), ['body'])
  // Not published yet, so the address follows the title.
  const live = (await edit(draft.id, { ...text, published: true })).data as Saved
  assert.deepEqual([live.slug, live.published, live.published_on], ['dolphins-at-dawn', 1, coastDay()])
  const shown = (await read(live.slug)).data
  assert.deepEqual([shown.title, shown.body, shown.excerpt, shown.day], [text.title, text.body, 'We left early. Then they came.', coastDay()])
  assert.ok(!('user_id' in shown) && !('body' in (await list())[0]))

  // Published: the link people have keeps working, also after a break.
  const renamed = (await edit(live.id, { ...text, title: 'Another title', published: false })).data as Saved
  assert.equal(renamed.slug, live.slug)
  assert.equal((await read(live.slug)).status, 404)
  await edit(live.id, { ...text, title: 'Another title', published: true })
  assert.equal((await read(live.slug)).data.title, 'Another title')
  assert.equal((await client.delete(`/api/staff/stories/${live.id}`, { as: staff })).status, 200)
  assert.equal((await read(live.slug)).status, 404)
  assert.equal((await edit(live.id, text)).status, 404)
})

test('every story gets its own address, and the newest comes first', async () => {
  const titles = ['Whale season', 'Whale season', 'Pwani ya Café’s', '🐬🐬']
  const slugs = []
  for (const title of titles) slugs.push((await write({ ...text, title, published: true })).data.slug)
  assert.deepEqual(slugs, ['whale-season', 'whale-season-2', 'pwani-ya-cafes', 'story'])
  assert.deepEqual((await list()).slice(0, 4).map((s) => s.slug), [...slugs].reverse())
})

test('Swahili readers get the Swahili story, or the English one marked as English', async () => {
  const { data: half } = await write({ ...text, titleSw: 'Pomboo' })
  assert.deepEqual(Object.keys((await edit(half.id, { ...text, titleSw: 'Pomboo', published: true })).data.errors), ['bodySw'])
  assert.deepEqual(Object.keys((await edit(half.id, { ...text, bodySw: 'Tuliondoka mapema.', published: true })).data.errors), ['titleSw'])
  const english = (await edit(half.id, { ...text, published: true })).data as Saved
  const before = (await read(english.slug, 'sw')).data
  assert.deepEqual([before.lang, before.title], ['en', text.title])
  await edit(half.id, { ...text, titleSw: 'Pomboo alfajiri', bodySw: 'Tuliondoka mapema.', published: true })
  const now = (await read(english.slug, 'sw')).data
  assert.deepEqual([now.lang, now.title, now.body], ['sw', 'Pomboo alfajiri', 'Tuliondoka mapema.'])
  assert.equal((await read(english.slug)).data.lang, 'en')
})

test('a photo is checked, kept, replaced and removed', async () => {
  for (const photo of ['x', 'data:image/svg+xml;base64,PHN2Zz4=', `data:image/png;base64,${Buffer.from('<script>').toString('base64')}`]) assert.ok((await write({ ...text, photo })).data.errors.photo, photo)
  assert.deepEqual(Object.keys((await write({ ...text, photo: PIXEL, published: true })).data.errors), ['alt'])
  const { data: first } = await write({ ...text, photo: PIXEL, alt: 'A dolphin', published: true })
  const one = first.cover_image!
  assert.match(one, /^\/uploads\/[a-f0-9]{32}\.png$/)
  // Left out: stays. Sent: replaces the old file. null: gone.
  assert.equal(((await edit(first.id, { ...text, alt: 'A dolphin', published: true })).data as Saved).cover_image, one)
  const two = ((await edit(first.id, { ...text, photo: PIXEL, alt: 'Two dolphins', published: true })).data as Saved).cover_image!
  assert.deepEqual([existsSync(`public${one}`), existsSync(`public${two}`)], [false, true])
  const shown = (await read(first.slug)).data
  assert.deepEqual([shown.image, shown.imageAlt], [two, 'Two dolphins'])
  const none = (await edit(first.id, { ...text, photo: null, alt: 'Two dolphins', published: true })).data as Saved
  assert.deepEqual([none.cover_image, none.cover_alt, existsSync(`public${two}`)], [null, null, false])
  const { data: last } = await write({ ...text, photo: PIXEL })
  await client.delete(`/api/staff/stories/${last.id}`, { as: staff })
  assert.ok(!existsSync(`public${last.cover_image}`))
})

// ── The pages ──────────────────────────────────────────────────────────

type View = Awaited<ReturnType<typeof render>>
type Sent = { body: Record<string, unknown> }
const seen = (view: View, selector: string) => view.getAll(selector).map((e) => e.textContent?.replace(/\s+/g, ' ').trim())
const api = { 'GET /api/public/catalogue': { site: {}, packages: [], origin: 'https://example.com' }, 'GET /api/me': respond(401) }
const card = { slug: 'dolphins-at-dawn', lang: 'en', title: text.title, excerpt: 'We left early.', image: null, imageAlt: '', day: '2027-01-01', date: '1 January 2027' }

test('the stories page lists stories, or says there are none', async () => {
  const view = await render('app/pages/stories.tyx', { url: '/stories', api: { ...api, 'GET /api/public/stories': [card] } })
  assert.deepEqual(seen(view, 'a.wd-trip h2'), [text.title])
  assert.ok(view.get('a[href="/stories/dolphins-at-dawn"]'))
  const none = await render('app/pages/stories.tyx', { url: '/stories', api: { ...api, 'GET /api/public/stories': [] } })
  assert.deepEqual(seen(none, '.wd-summary'), ['There are no stories here yet. Come back soon.'])
})

test('a story is shown in paragraphs, as text and not as code', async () => {
  const body = 'One <b>bold</b>\nline\n\n\nTwo'
  const view = await render('app/pages/stories/[slug].tyx', { url: '/stories/dolphins-at-dawn', props: { slug: card.slug }, api: { ...api, 'GET /api/public/stories/:slug': { ...card, body } } })
  assert.deepEqual(seen(view, 'article p.whitespace-pre-line'), ['One <b>bold</b> line', 'Two'])
  assert.equal(view.getAll('article b').length, 0)
})

test('staff write a story, see what is missing, and publish it', async () => {
  const sent: Sent['body'][] = []
  const view = await render('app/pages/staff/stories.tyx', {
    url: '/staff/stories',
    api: {
      ...api,
      'GET /api/me': { id: 1, email: 'crew@example.com', is_staff: true },
      'GET /api/staff/stories': [],
      'POST /api/staff/stories': (req: Sent) => {
        sent.push(req.body)
        return req.body.body ? respond(201, { id: 7, slug: card.slug, title: req.body.title, body: req.body.body, published: 1, published_on: '2027-01-01' }) : respond(422, { errors: { body: ['Write the story before you publish it.'] } })
      },
    },
  })
  await view.click(view.getByText('Write a story'))
  await view.type('#s-title', text.title)
  await view.click(view.getByText('Publish'))
  assert.deepEqual(seen(view, '.wd-error'), ['Write the story before you publish it.'])
  assert.equal(view.get<HTMLInputElement>('#s-title').value, text.title)
  await view.type('#s-body', text.body)
  await view.click(view.getByText('Publish'))
  assert.deepEqual(sent[1], { ...text, titleSw: '', bodySw: '', alt: '', altSw: '', published: true })
  assert.deepEqual(seen(view, '[role=status]'), [`On the website: ${text.title}.`])
  assert.deepEqual(seen(view, '[data-story] .wd-status'), ['On the website'])
  assert.ok(view.get('a[href="/stories/dolphins-at-dawn"]'))
})
