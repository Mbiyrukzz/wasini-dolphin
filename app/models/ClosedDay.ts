import { Model } from '@tylix/orm'

export interface ClosedDayAttributes {
  id: number
  /** YYYY-MM-DD */
  day: string
  /** For staff only; guests just see that there are no trips. */
  reason: string | null
}

export class ClosedDay extends Model {
  static table = 'closed_days'
  static fillable: string[] = ['day', 'reason']
}
