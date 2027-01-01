import { Story, type StoryAttributes } from '../models/Story.js'
import type { Locale } from './Catalogue.js'

const ON_PAGE = 100
const EXCERPT = 160
const SLUG = 80

/** The start of a story, cut between words, for cards and search engines. */
function excerpt(body: string): string {
  const text = body.replace(/\s+/g, ' ').trim()
  if (text.length <= EXCERPT) return text
  const cut = text.slice(0, EXCERPT + 1)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : EXCERPT).replace(/[\s.,;:!?-]+$/, '')}…`
}

/** A story as anyone may see it. In English when it has no full Swahili version. */
function inLanguage(s: StoryAttributes, wanted: Locale) {
  const sw = wanted === 'sw' && !!s.title_sw && !!s.body_sw
  const body = (sw ? s.body_sw : s.body) ?? ''
  const day = s.published_on ?? ''
  return {
    slug: s.slug,
    /** The language of the words, which may not be the one asked for. */
    lang: sw ? 'sw' : 'en',
    title: sw ? s.title_sw! : s.title,
    body,
    excerpt: excerpt(body),
    image: s.cover_image,
    imageAlt: (wanted === 'sw' && s.cover_alt_sw) || s.cover_alt || '',
    day,
    date: day && new Date(`${day}T12:00:00Z`).toLocaleDateString(wanted === 'sw' ? 'sw-KE' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
  }
}

/** The newest stories on the site, without their full text. */
export async function publishedStories(locale: Locale) {
  const rows = (await Story.where('published', 1).orderBy('published_on', 'DESC').orderBy('id', 'DESC').limit(ON_PAGE).get()) as unknown as StoryAttributes[]
  return rows.map((row) => {
    const { body, ...card } = inLanguage(row, locale)
    return card
  })
}

/** One story, if it is on the site. */
export async function findStory(slug: string, locale: Locale) {
  const row = (await Story.where('slug', slug).where('published', 1).first()) as unknown as StoryAttributes | null
  return row ? inLanguage(row, locale) : null
}

/** An address made from the title that no other story has. */
export async function slugFor(title: string, id = 0): Promise<string> {
  const base = title.normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, SLUG).replace(/^-+|-+$/g, '') || 'story'
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`
    const taken = (await Story.where('slug', slug).first()) as unknown as StoryAttributes | null
    if (!taken || taken.id === id) return slug
  }
}
