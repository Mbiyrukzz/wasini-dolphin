import type { TylixRequest, TylixResponse } from '@tylix/core'
import { Story, type StoryAttributes } from '../models/Story.js'
import { toLocale } from '../services/Catalogue.js'
import { removePhoto, savePhoto } from '../services/Photos.js'
import { findStory, publishedStories, slugFor } from '../services/Stories.js'
import { coastDay } from '../validators/BookingValidator.js'
import { validateStory } from '../validators/StoryValidator.js'
import { allowed } from './StaffController.js'

const LIMIT = 200

const find = async (id: unknown) => (await Story.find(String(id))) as unknown as StoryAttributes | null

/** The stories on /stories, and the staff page where they are written. */
export class StoryController {
  async index(req: TylixRequest, res: TylixResponse) {
    return res.json(await publishedStories(toLocale(req.query?.lang)))
  }

  async show(req: TylixRequest, res: TylixResponse) {
    const story = await findStory(String(req.params.slug), toLocale(req.query?.lang))
    return story ? res.json(story) : res.status(404).json({ error: 'Story not found.' })
  }

  // ── Staff ────────────────────────────────────────────────────────────

  /** Drafts too, the newest first. */
  async all(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    return res.json(await Story.query().orderBy('id', 'DESC').limit(LIMIT).get())
  }

  async create(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    return this.save(req, res, null)
  }

  async update(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const story = await find(req.params.id)
    return story ? this.save(req, res, story) : res.status(404).json({ error: 'Story not found.' })
  }

  async remove(req: TylixRequest, res: TylixResponse) {
    if (!(await allowed(req, res))) return
    const story = await find(req.params.id)
    if (story) {
      await Story.query().where('id', story.id).delete()
      await removePhoto(story.cover_image)
    }
    return res.json({ ok: true })
  }

  /** photo: a new one as a data URL, null to take it off, left out to keep the one there is. */
  private async save(req: TylixRequest, res: TylixResponse, story: StoryAttributes | null) {
    const { photo } = (req.body ?? {}) as { photo?: unknown }
    const before = story?.cover_image ?? null
    const status = story ? 200 : 201
    const { value, errors } = validateStory(req.body, photo === undefined ? !!before : !!photo)
    if (!value) return res.status(422).json({ errors })

    let image = photo === undefined ? before : null
    if (photo) {
      const saved = await savePhoto(photo)
      if ('error' in saved) return res.status(422).json({ errors: { photo: [saved.error] } })
      image = saved.url
    }

    const values = {
      // Once people may have the link, a new title doesn't change it.
      slug: story?.published_on ? story.slug : await slugFor(value.title, story?.id),
      title: value.title,
      body: value.body,
      title_sw: value.titleSw,
      body_sw: value.bodySw,
      cover_image: image,
      cover_alt: image ? value.alt : null,
      cover_alt_sw: image ? value.altSw : null,
      published: value.published ? 1 : 0,
      published_on: story?.published_on ?? (value.published ? coastDay() : null),
    }
    try {
      if (story) await Story.update(story.id, values)
      else story = (await Story.create({ ...values, user_id: (req.user as { userId: number }).userId })) as unknown as StoryAttributes
    } catch (err) {
      if (image !== before) await removePhoto(image)
      throw err
    }
    if (before && before !== image) await removePhoto(before)
    return res.status(status).json(await find(story.id))
  }
}
