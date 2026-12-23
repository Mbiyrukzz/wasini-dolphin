import { Mailable, type MailConfig } from '@tylix/mail'
import { say } from '../services/Say.js'

export interface AccountLetter {
  subject: string
  heading: string
  intro: string
  button: string
  link: string
  /** Small print under the link. */
  end: string
  /** Extra lines: label and value. */
  rows?: [string, string][]
}

/** Emails about an account. Every text is English and is also the key in app/lang/sw.json. */
export class AccountMail extends Mailable {
  constructor(private letter: AccountLetter, private locale: string) {
    super()
  }

  build() {
    const l = this.letter
    const tr = (text: string) => say(this.locale, text)
    return {
      subject: tr(l.subject),
      view: 'account',
      data: {
        heading: tr(l.heading), intro: tr(l.intro), button: tr(l.button), link: l.link, end: tr(l.end),
        paste: tr('Or paste this link into your browser:'),
        rows: (l.rows ?? []).map(([label, value]) => ({ label: tr(label), value })),
      },
    }
  }
}

export const sendAccountMail = (to: string, letter: AccountLetter, locale: string, config: unknown) => new AccountMail(letter, locale).send(to, config as MailConfig)
