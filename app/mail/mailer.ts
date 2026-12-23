import { sendAccountMail } from './AccountMail.js'

const APP_URL = process.env.APP_URL ?? 'http://localhost:3000'

interface MailableUser {
  email: string
  [key: string]: unknown
}

export async function sendVerificationEmail(user: MailableUser, token: string, mailConfig: unknown, locale = 'en') {
  await sendAccountMail(user.email, {
    subject: 'Verify your email',
    heading: 'Verify your email',
    intro: 'Confirm this address to finish setting up your account.',
    button: 'Verify email',
    link: `${APP_URL}/api/auth/verify-email?token=${token}`,
    end: 'The link expires in 24 hours. If you did not create an account, you can ignore this email.',
  }, locale, mailConfig)
}

export async function sendPasswordResetEmail(user: MailableUser, token: string, mailConfig: unknown, locale = 'en') {
  await sendAccountMail(user.email, {
    subject: 'Reset your password',
    heading: 'Reset your password',
    intro: 'Someone asked to reset the password for your account. Choose a new one below.',
    button: 'Choose a new password',
    link: `${APP_URL}/reset-password?token=${token}&email=${encodeURIComponent(user.email)}`,
    end: 'If you did not ask for this, ignore this email: your password stays the same.',
  }, locale, mailConfig)
}

export async function sendMagicLinkEmail(user: MailableUser, token: string, mailConfig: unknown, locale = 'en') {
  await sendAccountMail(user.email, {
    subject: 'Your sign-in link',
    heading: 'Log in',
    intro: 'Use this button to sign in to your account. It works once, for 15 minutes.',
    button: 'Log in',
    link: `${APP_URL}/api/auth/magic-link?token=${token}`,
    end: 'If you did not ask for this, ignore this email: nobody can sign in without the link.',
  }, locale, mailConfig)
}

// "New sign-in", "password changed", "passkey added": event is what
// createActivity (@tylix/auth) recorded.
export async function sendSecurityNotice(
  user: MailableUser,
  { title, message, event }: { title: string; message: string; event: { ip: string | null; userAgent: string | null } },
  mailConfig: unknown,
  locale = 'en',
) {
  await sendAccountMail(user.email, {
    subject: title,
    heading: title,
    intro: message,
    button: 'Set a new password',
    link: `${APP_URL}/forgot-password`,
    end: 'If this was you, there is nothing to do. If not, set a new password now: it signs every device out.',
    rows: [
      ['Time', `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`],
      ['IP address', event.ip ?? '-'],
      ['Browser', event.userAgent ?? '-'],
    ],
  }, locale, mailConfig)
}
