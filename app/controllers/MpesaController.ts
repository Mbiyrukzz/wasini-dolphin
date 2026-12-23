import type { TylixRequest, TylixResponse } from '@tylix/core'
import { callbackKey, recordCallback } from '../services/Deposits.js'
import { sameText } from '../services/Trips.js'

export class MpesaController {
  async callback(req: TylixRequest, res: TylixResponse) {
    if (!sameText(String(req.params.key ?? ''), callbackKey(req.params.id))) return res.status(404).json({ error: 'Not found.' })
    await recordCallback(req.params.id, req.body)
    // M-Pesa expects this answer; anything else counts as a failed delivery.
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' })
  }
}
