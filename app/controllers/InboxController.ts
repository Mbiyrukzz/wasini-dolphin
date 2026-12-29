import type { TylixRequest, TylixResponse } from '@tylix/core'
import { GuestReview } from '../models/GuestReview.js'
import { Message } from '../models/Message.js'
import { allowed } from './StaffController.js'

const LIMIT = 200

/** Messages and reviews from the website, for staff. */
export class InboxController {
  async index(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const [messages, reviews] = await Promise.all([
      Message.query().orderBy('answered').orderBy('id', 'DESC').limit(LIMIT).get(),
      GuestReview.query().orderBy('published').orderBy('id', 'DESC').limit(LIMIT).get(),
    ])
    return res.json({ messages, reviews })
  }

  async answered(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const answered = (req.body as { answered?: unknown } | null)?.answered === false ? 0 : 1
    if (!(await Message.find(req.params.id))) return res.status(404).json({ error: 'Message not found.' })
    await Message.update(req.params.id, { answered })
    return res.json(await Message.find(req.params.id))
  }

  async publish(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    if (!(await GuestReview.find(req.params.id))) return res.status(404).json({ error: 'Review not found.' })
    await GuestReview.update(req.params.id, { published: 1 })
    return res.json(await GuestReview.find(req.params.id))
  }

  async removeMessage(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    await Message.query().where('id', Number(req.params.id)).delete()
    return res.json({ ok: true })
  }

  async removeReview(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    await GuestReview.query().where('id', Number(req.params.id)).delete()
    return res.json({ ok: true })
  }
}
