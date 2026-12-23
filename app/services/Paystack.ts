/**
 * Card payments on Paystack's own page: card numbers never reach this site.
 * Off until PAYSTACK_SECRET_KEY is in .env. Amounts go out in cents.
 */
const settings = () => {
  const key = process.env.PAYSTACK_SECRET_KEY
  return key ? { key, base: process.env.PAYSTACK_BASE_URL || 'https://api.paystack.co' } : null
}

export const cardsReady = (): boolean => settings() !== null

async function call(path: string, body?: Record<string, unknown>) {
  const s = settings()
  if (!s) throw new Error('Card payments are not set up')
  const res = await fetch(s.base + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${s.key}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  })
  const data = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: Record<string, unknown> }
  if (!res.ok || !data.status || !data.data) throw new Error(`Paystack answered ${res.status}: ${data.message ?? 'no reason given'}`)
  return data.data
}

/** Opens a payment. Resolves to the page where the guest enters the card. */
export async function openCardPage(options: { email: string; amount: number; reference: string; returnUrl: string }): Promise<string> {
  const data = await call('/transaction/initialize', {
    email: options.email, amount: options.amount * 100, currency: 'KES', reference: options.reference, callback_url: options.returnUrl, channels: ['card'],
  })
  const url = String(data.authorization_url ?? '')
  if (!url.startsWith('https://') && !process.env.PAYSTACK_BASE_URL) throw new Error('Paystack sent no payment page')
  return url
}

/** How a card payment ended. null: not finished, or not known. */
export async function checkCard(reference: string, amount: number): Promise<{ outcome: 'paid' | 'failed' | null; detail: string }> {
  try {
    const data = await call(`/transaction/verify/${encodeURIComponent(reference)}`)
    const detail = String(data.gateway_response ?? data.status ?? '')
    if (data.status === 'success') {
      if (data.reference === reference && data.currency === 'KES' && Number(data.amount) === amount * 100) return { outcome: 'paid', detail }
      console.error(`Card payment ${reference} does not match: ${String(data.amount)} ${String(data.currency)}, expected ${amount * 100} KES. Not marked as paid.`)
      return { outcome: null, detail }
    }
    return { outcome: ['failed', 'reversed'].includes(String(data.status)) ? 'failed' : null, detail }
  } catch (err) {
    console.error('Card payment check failed:', err)
    return { outcome: null, detail: '' }
  }
}
