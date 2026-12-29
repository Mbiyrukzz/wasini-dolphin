import { Mailable, type MailConfig } from '@tylix/mail'
import { loadConfig } from '@tylix/shared'

interface Letter {
  name: string
  email: string
  phone: string
  body: string
  rating?: number
}

const TEXT = {
  message: { subject: 'Message from {name}', heading: 'New message', intro: 'Sent with the contact form. Reply to this email to answer the guest.' },
  review: { subject: 'Review from {name}', heading: 'New review', intro: 'Not on the website yet. Publish or delete it on the Messages page.' },
}

/** Tells the office about a message or a review. Always in English. */
class OfficeMail extends Mailable {
  constructor(private kind: keyof typeof TEXT, private letter: Letter) {
    super()
  }

  build() {
    const l = this.letter
    const text = TEXT[this.kind]
    const rows = [['Name', l.name], ['Email', l.email]]
    if (l.phone) rows.push(['Phone', l.phone])
    if (l.rating) rows.push(['Stars', `${l.rating} of 5`])
    return {
      subject: text.subject.replace('{name}', () => l.name),
      replyTo: l.email,
      view: 'booking',
      data: {
        heading: text.heading, intro: text.intro, note: l.body, deposit: '',
        rows: rows.map(([label, value]) => ({ label, value })), bringTitle: '', bring: [], keep: '',
        links: [{ text: 'Open the Messages page', url: `${(process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/staff/messages` }],
      },
    }
  }
}

/** Sends it to BOOKINGS_EMAIL. A mail problem never breaks what caused it: staff also see it on /staff/messages. */
export async function sendOfficeMail(kind: keyof typeof TEXT, letter: Letter): Promise<boolean> {
  const to = process.env.BOOKINGS_EMAIL
  if (!to) return false
  try {
    const config = await loadConfig(process.cwd(), 'typescript')
    await new OfficeMail(kind, letter).send(to, config.mail as unknown as MailConfig)
    return true
  } catch (err) {
    console.error(`Office email about a ${kind} failed:`, err)
    return false
  }
}
