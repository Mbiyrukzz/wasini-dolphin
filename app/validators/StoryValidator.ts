import { validate, required, nullable, isBoolean, isString, maxLength, withMessage } from '@tylix/shared/validation'

type Errors = Record<string, string[]>

export interface StoryInput {
  title: string
  body: string | null
  titleSw: string | null
  bodySw: string | null
  alt: string | null
  altSw: string | null
  published: boolean
}

const title = [isString, maxLength(120, 'Keep the title under 120 characters.')]
const body = [isString, maxLength(15_000, 'Keep the story under 15,000 characters.')]
const alt = [isString, maxLength(200, 'Keep it under 200 characters.')]

/** A draft only needs a title. What is missing matters once the story goes onto the site. */
export function validateStory(data: unknown, hasPhoto: boolean): { value: StoryInput | null; errors: Errors } {
  // Spaces alone count as empty.
  const sent = Object.fromEntries(Object.entries((data ?? {}) as Record<string, unknown>).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v]))
  const live = sent.published === true
  const errors = {
    ...(validate(sent, {
      title: [withMessage(required, 'Give the story a title.'), ...title],
      body: [live ? withMessage(required, 'Write the story before you publish it.') : nullable, ...body],
      titleSw: [live && sent.bodySw ? withMessage(required, 'Add the Swahili title too, or empty the Swahili story.') : nullable, ...title],
      bodySw: [live && sent.titleSw ? withMessage(required, 'Add the Swahili story too, or empty the Swahili title.') : nullable, ...body],
      alt: [live && hasPhoto ? withMessage(required, 'Say what the photo shows, for guests who can’t see it.') : nullable, ...alt],
      altSw: [nullable, ...alt],
      published: [nullable, isBoolean],
    }).errors as Errors),
  }
  if (Object.keys(errors).length) return { value: null, errors }
  const text = (key: string) => (sent[key] as string | null | undefined) ?? null
  return { value: { title: sent.title as string, body: text('body'), titleSw: text('titleSw'), bodySw: text('bodySw'), alt: text('alt'), altSw: text('altSw'), published: live }, errors }
}
