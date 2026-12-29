import { Model } from '@tylix/orm'

/** A review from the reviews page. */
export interface GuestReviewAttributes {
  id: number
  name: string
  /** For staff only, to check who wrote it. */
  email: string
  /** 1 to 5 */
  rating: number
  body: string
  locale: string
  /** 1 once staff let it onto the site. */
  published: number
  created_at: string
}

export class GuestReview extends Model {
  static table = 'guest_reviews'
  static fillable: string[] = ['name', 'email', 'rating', 'body', 'locale', 'published']
}
