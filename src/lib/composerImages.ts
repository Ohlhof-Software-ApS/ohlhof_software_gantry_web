import { MAX_IMAGES_PER_TURN, checkImage } from '../api/client'
import type { TurnImageInput } from '../api/types'

/** What the composer rules need to know about an image: its name, mime type and size in bytes. */
export interface ImageCandidate {
  name: string
  mimeType: string
  size: number
}

/** An image attached in the composer: id, metadata, raw base64 (no data: prefix) and a preview data URL. */
export interface ComposerImage extends ImageCandidate {
  id: number
  base64: string
  previewUrl: string
}

/** The result of `addImages`: the new list and one rejection message per refused candidate. */
export interface AddImagesResult<T> {
  images: T[]
  rejected: string[]
}

/** Appends the candidates that are PNG, JPEG or WebP, at most 5 MB and fit the per-turn limit of 6; every other candidate gets a `name: reason` message. */
export function addImages<T extends ImageCandidate>(current: readonly T[], candidates: readonly T[]): AddImagesResult<T> {
  const images = [...current]
  const rejected: string[] = []
  for (const c of candidates) {
    const name = c.name || 'image'
    const reason = checkImage(c.mimeType, c.size)
    if (reason) {
      rejected.push(`${name}: ${reason}`)
      continue
    }
    if (images.length >= MAX_IMAGES_PER_TURN) {
      rejected.push(`${name}: at most ${MAX_IMAGES_PER_TURN} images per turn`)
      continue
    }
    images.push(c)
  }
  return { images, rejected }
}

/** The raw base64 of a data URL ('' for a data URL without payload); any other value is returned trimmed. */
export function base64FromDataUrl(value: string): string {
  const v = value.trim()
  if (!v.startsWith('data:')) return v
  const comma = v.indexOf(',')
  return comma >= 0 ? v.slice(comma + 1) : ''
}

/** The images of a turn as `postTurn` takes them: mime type plus raw base64 without a data-URL prefix (sent as `{mimeType, data}`). */
export function toTurnImages(list: readonly Pick<ComposerImage, 'mimeType' | 'base64'>[]): TurnImageInput[] {
  return list.map((i) => ({ mimeType: i.mimeType, base64: base64FromDataUrl(i.base64) }))
}

/** The `images` argument of `postTurn`: the turn images, or undefined when nothing is attached. */
export function imagesForPost(list: readonly Pick<ComposerImage, 'mimeType' | 'base64'>[]): TurnImageInput[] | undefined {
  return list.length > 0 ? toTurnImages(list) : undefined
}

/** The composer list once the stream of a turn started: every image that was sent is removed. */
export function imagesAfterStreamStart<T extends { id: number }>(current: readonly T[], sent: readonly { id: number }[]): T[] {
  const ids = new Set(sent.map((s) => s.id))
  return current.filter((i) => !ids.has(i.id))
}
