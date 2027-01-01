import { Model } from '@tylix/orm'

/** A story staff write for /stories. */
export interface StoryAttributes {
  id: number
  /** The address: /stories/<slug>. Fixed once the story has been published. */
  slug: string
  title: string
  /** Plain text. An empty line starts a new paragraph. */
  body: string | null
  title_sw: string | null
  body_sw: string | null
  cover_image: string | null
  /** What the photo shows, for guests who can't see it. */
  cover_alt: string | null
  cover_alt_sw: string | null
  /** 1 while it is on the site, 0 for a draft. */
  published: number
  /** YYYY-MM-DD, the day it first went onto the site. */
  published_on: string | null
  /** The staff member who started it. Never shown. */
  user_id: number | null
  created_at: string
  updated_at: string
}

export class Story extends Model {
  static table = 'posts'
  static fillable: string[] = ['slug', 'title', 'body', 'title_sw', 'body_sw', 'cover_image', 'cover_alt', 'cover_alt_sw', 'published', 'published_on', 'user_id']
}
