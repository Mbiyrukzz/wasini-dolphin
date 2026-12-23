import type { TylixRequest, TylixResponse } from '@tylix/core'
import { callbackKey, recordCallback, recordCardNotice } from '../services/Deposits.js'
import { sameText } from '../services/Trips.js'

export class PaymentController {
  /** Paystack's notice that something happened to a card payment. */
  async card(req: TylixRequest, res: TylixResponse) {
    await recordCardNotice(req.body)
    return res.json({ ok: true })
  }

  async mpesa(req: TylixRequest, res: TylixResponse) {
    if (!sameText(String(req.params.key ?? ''), callbackKey(req.params.id))) return res.status(404).json({ error: 'Not found.' })
    await recordCallback(req.params.id, req.body)
    // M-Pesa expects this answer; anything else counts as a failed delivery.
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' })
  }
}
