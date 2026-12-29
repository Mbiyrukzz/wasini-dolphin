import type { Review } from '../data/site.js'
import { GuestReview, type GuestReviewAttributes } from '../models/GuestReview.js'

/** The newest reviews staff have published, as anyone may see them. */
export async function publishedReviews(limit: number): Promise<Review[]> {
  const rows = (await GuestReview.where('published', 1).orderBy('id', 'DESC').limit(limit).get()) as unknown as GuestReviewAttributes[]
  return rows.map(({ name, body, rating }) => ({ name, text: body, rating }))
}
