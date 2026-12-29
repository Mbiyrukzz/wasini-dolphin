import { Model } from '@tylix/orm'

/** A message from the contact page. */
export interface MessageAttributes {
  id: number
  name: string
  email: string
  phone: string | null
  body: string
  /** The language the guest used: 'en' or 'sw'. */
  locale: string
  /** 1 once staff have dealt with it. */
  answered: number
  created_at: string
}

export class Message extends Model {
  static table = 'messages'
  static fillable: string[] = ['name', 'email', 'phone', 'body', 'locale', 'answered']
}
