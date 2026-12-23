import { Model } from '@tylix/orm'

export interface PaymentAttributes {
  id: number
  booking_id: number
  /** In KES. Below zero for money given back. */
  amount: number
  method: 'mpesa' | 'card' | 'cash' | 'bank'
  phone: string | null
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
  static fillable: string[] = ['booking_id', 'amount', 'method', 'phone', 'asked_at', 'checkout_id', 'status', 'receipt', 'detail']
}
