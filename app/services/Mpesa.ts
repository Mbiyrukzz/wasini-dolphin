/**
 * M-Pesa Express (STK push) through Safaricom's Daraja API. The guest gets
 * a prompt on their phone and types their PIN there; we never see it. Off
 * until the MPESA_ settings are in .env.
 */
interface Settings {
  base: string
  key: string
  secret: string
  shortcode: string
  passkey: string
  till: string
}

function settings(): Settings | null {
  const env = process.env
  const { MPESA_CONSUMER_KEY: key, MPESA_CONSUMER_SECRET: secret, MPESA_SHORTCODE: shortcode, MPESA_PASSKEY: passkey } = env
  if (!key || !secret || !shortcode || !passkey) return null
  const live = env.MPESA_ENV === 'production'
  const base = env.MPESA_BASE_URL || (live ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke')
  return { base, key, secret, shortcode, passkey, till: env.MPESA_TILL ?? '' }
}

export const mpesaReady = (): boolean => settings() !== null

/** 0712 345 678, +254 712…, 254712… -> 254712345678, or null. */
export function mpesaPhone(value: unknown): string | null {
  const digits = String(value ?? '').replace(/\D/g, '')
  const local = digits.replace(/^(?:254|0)/, '')
  return /^[17]\d{8}$/.test(local) ? `254${local}` : null
}

function stamp(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const get = (type: string) => parts.find((p) => p.type === type)!.value
  return ['year', 'month', 'day', 'hour', 'minute', 'second'].map(get).join('')
}

async function call(s: Settings, path: string, body: Record<string, unknown>) {
  const auth = await fetch(`${s.base}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${Buffer.from(`${s.key}:${s.secret}`).toString('base64')}` },
    signal: AbortSignal.timeout(15_000),
  })
  if (!auth.ok) throw new Error(`M-Pesa sign-in answered ${auth.status}`)
  const { access_token: token } = (await auth.json()) as { access_token: string }
  const Timestamp = stamp()
  const res = await fetch(s.base + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ BusinessShortCode: s.shortcode, Password: Buffer.from(s.shortcode + s.passkey + Timestamp).toString('base64'), Timestamp, ...body }),
    signal: AbortSignal.timeout(20_000),
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  return { ok: res.ok, status: res.status, data }
}

/** Sends the prompt to the phone. Resolves to Safaricom's id for it. */
export async function askForPayment(options: { phone: string; amount: number; reference: string; callbackUrl: string }): Promise<string> {
  const s = settings()
  if (!s) throw new Error('M-Pesa is not set up')
  const { ok, status, data } = await call(s, '/mpesa/stkpush/v1/processrequest', {
    TransactionType: s.till ? 'CustomerBuyGoodsOnline' : 'CustomerPayBillOnline',
    Amount: options.amount,
    PartyA: options.phone,
    PartyB: s.till || s.shortcode,
    PhoneNumber: options.phone,
    CallBackURL: options.callbackUrl,
    AccountReference: options.reference.slice(0, 12),
    TransactionDesc: 'Trip deposit',
  })
  if (!ok || String(data.ResponseCode) !== '0' || !data.CheckoutRequestID) {
    throw new Error(`M-Pesa refused the request (${status}): ${String(data.errorMessage ?? data.ResponseDescription ?? 'no reason given')}`)
  }
  return String(data.CheckoutRequestID)
}

/** Asks how a prompt ended: 'paid', 'failed', or null while it is unknown. */
export async function checkPayment(checkoutId: string): Promise<{ outcome: 'paid' | 'failed' | null; detail: string }> {
  const s = settings()
  if (!s) return { outcome: null, detail: '' }
  try {
    const { ok, data } = await call(s, '/mpesa/stkpushquery/v1/query', { CheckoutRequestID: checkoutId })
    const detail = String(data.ResultDesc ?? '')
    // Errors and "still being processed" carry no usable ResultCode.
    if (!ok || data.ResultCode === undefined || /process/i.test(detail) && String(data.ResultCode) !== '0') return { outcome: null, detail }
    return { outcome: String(data.ResultCode) === '0' ? 'paid' : 'failed', detail }
  } catch (err) {
    console.error('M-Pesa status check failed:', err)
    return { outcome: null, detail: '' }
  }
}
