import { randomBytes } from 'node:crypto'
import { sendBookingMail } from '../mail/BookingMail.js'
import { Booking, type BookingAttributes } from '../models/Booking.js'
import { Payment, type PaymentAttributes } from '../models/Payment.js'
import { getSite } from './Catalogue.js'
import { askForPayment, checkPayment, mpesaPhone } from './Mpesa.js'
import { checkCard, openCardPage } from './Paystack.js'
import { depositFor, guestOf, paymentsFor, present, sign, tripUrl } from './Trips.js'

// The prompt on the phone lasts about a minute; the callback usually beats it.
const ASK_AFTER_MS = 25_000
const GIVE_UP_AFTER_MS = 5 * 60_000

/** Secret part of a payment's callback URL, so only M-Pesa can report on it. */
export const callbackKey = (paymentId: number | string) => sign(`mpesa:${paymentId}`).slice(0, 32)

// asked_at is in milliseconds, as text: timestamps read from MySQL come back
// shifted by the server's timezone.
const age = (p: PaymentAttributes) => Date.now() - Number(p.asked_at)

async function settle(payment: PaymentAttributes, outcome: 'paid' | 'failed', receipt: string | null, detail: string) {
  // One statement and only from pending, so a repeated callback changes
  // nothing and sends no second email.
  const values: Record<string, unknown> = { status: outcome, detail: detail.slice(0, 250) }
  if (receipt) values.receipt = receipt
  let changed = await Payment.updateWhere({ id: payment.id, status: 'pending' }, values)
  // Money that arrives after we gave up on the prompt still counts.
  if (!changed && outcome === 'paid') changed = await Payment.updateWhere({ id: payment.id, status: 'failed' }, values)
  if (!changed) {
    // The status check can win the race; the callback still brings the receipt.
    if (receipt) await Payment.updateWhere({ id: payment.id, status: 'paid' }, { receipt })
    return
  }
  if (outcome !== 'paid') return
  const booking = (await Booking.find(payment.booking_id)) as unknown as BookingAttributes | null
  if (!booking) return
  void sendBookingMail('paid', booking, { amount: payment.amount, receipt })
  void sendBookingMail('office-paid', booking, { amount: payment.amount, receipt })
}

/** Asks M-Pesa or Paystack about a payment we haven't heard about. */
export async function refreshPayment(booking: BookingAttributes): Promise<PaymentAttributes | undefined> {
  const last = async () => (await paymentsFor([booking.id])).get(booking.id)?.at(-1)
  const payment = await last()
  if (!payment || payment.status !== 'pending' || !payment.checkout_id) return payment
  if (payment.method === 'card') await settleCard(payment)
  else {
    if (age(payment) < ASK_AFTER_MS) return payment
    const { outcome, detail } = await checkPayment(payment.checkout_id)
    if (outcome) await settle(payment, outcome, null, detail)
  }
  return last()
}

async function settleCard(payment: PaymentAttributes) {
  const { outcome, detail } = await checkCard(payment.checkout_id!, payment.amount)
  if (outcome) await settle(payment, outcome, outcome === 'paid' ? payment.checkout_id : null, detail)
}

/** Starts a card payment. Resolves to the page to send the guest to. */
export async function payDepositByCard(booking: BookingAttributes): Promise<{ status: number; error?: string; url?: string }> {
  const site = await getSite()
  await refreshPayment(booking)
  const view = present(booking, site, (await paymentsFor([booking.id])).get(booking.id))
  const guest = await guestOf(booking)
  if (!view.pay_with.includes('card') || !guest) return { status: 409, error: 'There is no deposit to pay for this trip right now.' }
  if (view.payment === 'pending' && view.payment_method === 'mpesa') return { status: 409, error: 'We already sent a request. Check your phone, or try again in a few minutes.' }

  const amount = depositFor(booking, site)
  const reference = `${booking.reference}-${randomBytes(8).toString('hex')}`
  const payment = (await Payment.create({ booking_id: booking.id, amount, method: 'card', checkout_id: reference, status: 'pending', asked_at: String(Date.now()) })) as unknown as PaymentAttributes
  try {
    return { status: 202, url: await openCardPage({ email: guest.email, amount, reference, returnUrl: tripUrl(booking) }) }
  } catch (err) {
    console.error(`Card payment for ${booking.reference} failed:`, err)
    await Payment.updateWhere({ id: payment.id, status: 'pending' }, { status: 'failed', detail: String((err as Error).message).slice(0, 250) })
    return { status: 502, error: 'Card payments are not working right now. Try again in a moment.' }
  }
}

/**
 * Paystack's notification only names a payment; whether it was paid is
 * always asked from Paystack itself, so a forged one achieves nothing.
 */
export async function recordCardNotice(body: unknown): Promise<void> {
  const reference = (body as { data?: { reference?: unknown } } | null)?.data?.reference
  if (typeof reference !== 'string' || !/^WD1-[A-Z2-9]{6}-[0-9a-f]{16}$/.test(reference)) return
  const payment = (await Payment.where('checkout_id', reference).first()) as unknown as PaymentAttributes | null
  if (payment && payment.status !== 'paid') await settleCard(payment)
}

export async function payDeposit(booking: BookingAttributes, phoneInput: unknown): Promise<{ status: number; error?: string }> {
  const site = await getSite()
  const before = await refreshPayment(booking)
  const view = present(booking, site, (await paymentsFor([booking.id])).get(booking.id))
  if (!view.pay_with.includes('mpesa')) return { status: 409, error: 'There is no deposit to pay for this trip right now.' }
  if (before?.status === 'pending' && before.method === 'mpesa' && age(before) < GIVE_UP_AFTER_MS) return { status: 409, error: 'We already sent a request. Check your phone, or try again in a few minutes.' }
  const phone = mpesaPhone(phoneInput)
  if (!phone) return { status: 422, error: 'Enter a Safaricom number, like 0712 345 678.' }

  const amount = depositFor(booking, site)
  const payment = (await Payment.create({ booking_id: booking.id, amount, method: 'mpesa', phone, status: 'pending', asked_at: String(Date.now()) })) as unknown as PaymentAttributes
  // Two clicks at once: only the first one goes on to M-Pesa.
  const rival = (await paymentsFor([booking.id])).get(booking.id)?.find((p) => p.id < payment.id && p.method === 'mpesa' && p.status === 'pending' && age(p) < GIVE_UP_AFTER_MS)
  if (rival) {
    await Payment.delete(payment.id)
    return { status: 409, error: 'We already sent a request. Check your phone, or try again in a few minutes.' }
  }
  try {
    const base = (process.env.APP_URL ?? '').replace(/\/$/, '')
    const checkoutId = await askForPayment({ phone, amount, reference: booking.reference, callbackUrl: `${base}/api/public/mpesa/${payment.id}/${callbackKey(payment.id)}` })
    await Payment.update(payment.id, { checkout_id: checkoutId })
    return { status: 202 }
  } catch (err) {
    console.error(`Deposit request for ${booking.reference} failed:`, err)
    await Payment.updateWhere({ id: payment.id, status: 'pending' }, { status: 'failed', detail: String((err as Error).message).slice(0, 250) })
    return { status: 502, error: 'We could not reach M-Pesa. Try again in a moment.' }
  }
}

/** M-Pesa's report on the prompt sent for one payment. */
export async function recordCallback(paymentId: string, body: unknown): Promise<void> {
  const report = (body as { Body?: { stkCallback?: Record<string, unknown> } } | null)?.Body?.stkCallback
  if (!report || report.ResultCode === undefined) return
  const payment = (await Payment.find(paymentId)) as unknown as PaymentAttributes | null
  if (!payment) return
  const detail = String(report.ResultDesc ?? '')
  if (String(report.ResultCode) !== '0') return settle(payment, 'failed', null, detail)

  const items = ((report.CallbackMetadata as { Item?: { Name: string; Value?: unknown }[] } | undefined)?.Item ?? [])
  const value = (name: string) => items.find((i) => i.Name === name)?.Value
  if (Number(value('Amount')) !== payment.amount) {
    console.error(`M-Pesa amount for payment ${payment.id} is ${String(value('Amount'))}, expected ${payment.amount}. Not marked as paid.`)
    return
  }
  await settle(payment, 'paid', String(value('MpesaReceiptNumber') ?? '') || null, detail)
}
