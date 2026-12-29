import { createRateLimiter } from '@tylix/core'
import type { TylixRequest, TylixResponse } from '@tylix/core'
import { sendOfficeMail } from '../mail/OfficeMail.js'
import { GuestReview } from '../models/GuestReview.js'
import { Message } from '../models/Message.js'
import { getSite, toLocale } from '../services/Catalogue.js'
import { publishedReviews } from '../services/Reviews.js'
import { say } from '../services/Say.js'
import { validateLetter } from '../validators/MessageValidator.js'

const limiter = createRateLimiter({ name: 'letter-ip', max: 6, windowMs: 60 * 60 * 1000, store: 'shared' })
const PAGE_REVIEWS = 100

/** What visitors send without booking: messages and reviews. */
export class ContactController {
  async message(req: TylixRequest, res: TylixResponse) {
    const value = await this.read('message', req, res)
    if (!value) return
    const { name, email, phone, body, locale } = value
    await Message.create({ name, email, phone: phone ?? null, body, locale, answered: 0 })
    // Not awaited: a slow mail server must not hold up the answer.
    void sendOfficeMail('message', { name: String(name), email: String(email), phone: phone ? String(phone) : '', body: String(body) })
    return res.status(201).json({ ok: true })
  }

  async reviews(_req: TylixRequest, res: TylixResponse) {
    const [sent, site] = await Promise.all([publishedReviews(PAGE_REVIEWS), getSite()])
    return res.json([...sent, ...site.reviews])
  }

  /** Saved, but shown only once staff publish it. */
  async review(req: TylixRequest, res: TylixResponse) {
    const value = await this.read('review', req, res)
    if (!value) return
    const { name, email, rating, body, locale } = value
    await GuestReview.create({ name, email, rating, body, locale, published: 0 })
    void sendOfficeMail('review', { name: String(name), email: String(email), phone: '', body: String(body), rating: Number(rating) })
    return res.status(201).json({ ok: true })
  }

  /** The checked form, or null when the answer has already been sent. */
  private async read(kind: 'message' | 'review', req: TylixRequest, res: TylixResponse): Promise<Record<string, unknown> | null> {
    const sent = (req.body ?? {}) as Record<string, unknown>
    const locale = toLocale(sent.locale)
    // People can't see this field; programs that fill in every form do.
    if (sent.website) {
      res.status(201).json({ ok: true })
      return null
    }
    const { value, errors } = validateLetter(kind, sent, locale)
    if (errors) {
      res.status(422).json({ errors })
      return null
    }
    if (!(await limiter((req as unknown as { ip?: string }).ip ?? 'unknown')).allowed) {
      res.status(429).json({ error: say(locale, 'You have sent us a lot in a short time. Try again in an hour.') })
      return null
    }
    return { ...value, email: String(value.email).toLowerCase(), locale }
  }
}
