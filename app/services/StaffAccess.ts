import type { UserAttributes } from '../models/User.js'

/**
 * Staff are the accounts whose email is listed in STAFF_EMAILS (.env,
 * comma separated). Only a confirmed email counts, so nobody gets in by
 * signing up with an address that isn't theirs.
 */
export function isStaff(user: UserAttributes | null | undefined): boolean {
  if (!user?.email_verified_at) return false
  const allowed = (process.env.STAFF_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  return allowed.includes(user.email.toLowerCase())
}
