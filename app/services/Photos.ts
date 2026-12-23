import { randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

const MAX_BYTES = 2 * 1024 * 1024
const DATA_URL = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/
const OURS = /^\/uploads\/[a-f0-9]{32}\.(png|jpg|webp)$/

const looksLike: Record<string, (b: Buffer) => boolean> = {
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
}

/** Saves a photo sent as a data URL. The file's own bytes are checked. */
export async function savePhoto(data: unknown): Promise<{ url: string } | { error: string }> {
  const match = DATA_URL.exec(String(data ?? ''))
  if (!match) return { error: 'Choose a JPEG, PNG or WebP photo.' }
  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.length > MAX_BYTES) return { error: 'The photo must be 2 MB or smaller.' }
  if (!looksLike[match[1]](bytes)) return { error: "That file isn't a photo we can read." }
  const name = `${randomBytes(16).toString('hex')}.${match[1] === 'jpeg' ? 'jpg' : match[1]}`
  const folder = path.join(process.cwd(), 'public', 'uploads')
  await fs.mkdir(folder, { recursive: true })
  await fs.writeFile(path.join(folder, name), bytes)
  return { url: `/uploads/${name}` }
}

/** Removes an uploaded photo, and never anything else. */
export async function removePhoto(url: unknown): Promise<void> {
  if (OURS.test(String(url))) await fs.rm(path.join(process.cwd(), 'public', String(url)), { force: true })
}
