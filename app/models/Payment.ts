import { Model } from '@tylix/orm'

export interface PaymentAttributes {
  id: number
  booking_id: number
  amount: number
  phone: string
  checkout_id: string | null
  status: 'pending' | 'paid' | 'failed'
  receipt: string | null
  detail: string | null
  /** When the prompt was asked for, in milliseconds since 1970, as text. */
  asked_at: string
  created_at: string
  updated_at: string
}

export class Payment extends Model {
  static table = 'payments'
  static fillable: string[] = ['booking_id', 'amount', 'phone', 'asked_at', 'checkout_id', 'status', 'receipt', 'detail']
}
