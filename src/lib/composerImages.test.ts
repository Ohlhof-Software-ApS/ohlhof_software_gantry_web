import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_IMAGE_BYTES, postTurn } from '../api/client'
import {
  addImages,
  base64FromDataUrl,
  imagesAfterStreamStart,
  imagesForPost,
  toTurnImages,
} from './composerImages'
import type { ComposerImage } from './composerImages'

let seq = 0
function img(partial: Partial<ComposerImage> = {}): ComposerImage {
  seq++
  return {
    id: seq,
    name: `shot${seq}.png`,
    mimeType: 'image/png',
    size: 1000,
    base64: 'iVBORw0KGgo=',
    previewUrl: 'data:image/png;base64,iVBORw0KGgo=',
    ...partial,
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('addImages', () => {
  it('accepts PNG, JPEG and WebP', () => {
    const list = [img(), img({ mimeType: 'image/jpeg' }), img({ mimeType: 'image/webp' })]
    const res = addImages([], list)
    expect(res.images).toEqual(list)
    expect(res.rejected).toEqual([])
  })

  it('rejects other types', () => {
    const res = addImages([], [img({ name: 'a.gif', mimeType: 'image/gif' })])
    expect(res.images).toEqual([])
    expect(res.rejected).toHaveLength(1)
    expect(res.rejected[0]).toMatch(/^a\.gif: unsupported type image\/gif/)
  })

  it('rejects images larger than 5 MB and accepts exactly 5 MB', () => {
    const big = img({ name: 'big.png', size: MAX_IMAGE_BYTES + 1 })
    const edge = img({ name: 'edge.png', size: MAX_IMAGE_BYTES })
    const res = addImages([], [big, edge])
    expect(res.images).toEqual([edge])
    expect(res.rejected).toEqual(['big.png: larger than 5 MB'])
  })

  it('rejects images beyond 6 per turn, counting the current ones', () => {
    const current = [img(), img(), img(), img(), img()]
    const extra = [img({ name: 'six.png' }), img({ name: 'seven.png' })]
    const res = addImages(current, extra)
    expect(res.images).toHaveLength(6)
    expect(res.images[5].name).toBe('six.png')
    expect(res.rejected).toEqual(['seven.png: at most 6 images per turn'])
  })

  it('never mutates the current list', () => {
    const current = [img()]
    addImages(current, [img()])
    expect(current).toHaveLength(1)
  })
})

describe('turn payload', () => {
  it('builds mime type and raw base64 without a data-URL prefix', () => {
    const list = [img({ base64: 'AAAA' }), img({ mimeType: 'image/jpeg', base64: 'data:image/jpeg;base64,BBBB' })]
    expect(toTurnImages(list)).toEqual([
      { mimeType: 'image/png', base64: 'AAAA' },
      { mimeType: 'image/jpeg', base64: 'BBBB' },
    ])
  })

  it('sends no images argument when nothing is attached', () => {
    expect(imagesForPost([])).toBeUndefined()
    expect(imagesForPost([img({ base64: 'AAAA' })])).toEqual([{ mimeType: 'image/png', base64: 'AAAA' }])
  })

  it('reads base64 from a data URL', () => {
    expect(base64FromDataUrl('data:image/png;base64,QUJD')).toBe('QUJD')
    expect(base64FromDataUrl('data:')).toBe('')
    expect(base64FromDataUrl(' QUJD ')).toBe('QUJD')
  })

  it('passes the toTurnImages output to POST /room/rooms/<id>/turns as {mimeType, data}', async () => {
    const fn = vi.fn(async () => new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fn)
    const list = [img({ base64: 'AAAA' }), img({ mimeType: 'image/webp', base64: 'data:image/webp;base64,CCCC' })]
    await postTurn('ws-x', 'look at this', 'lead', () => {}, undefined, undefined, imagesForPost(list))
    const calls = fn.mock.calls as unknown as [string, RequestInit][]
    expect(calls[0][0]).toBe('/room/rooms/ws-x/turns')
    expect(JSON.parse(String(calls[0][1].body))).toEqual({
      prompt: 'look at this',
      voice: 'lead',
      images: [
        { mimeType: 'image/png', data: 'AAAA' },
        { mimeType: 'image/webp', data: 'CCCC' },
      ],
    })
  })

  it('omits images from the body when none are attached', async () => {
    const fn = vi.fn(async () => new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fn)
    await postTurn('general', 'hi', 'lead', () => {}, undefined, undefined, imagesForPost([]))
    const calls = fn.mock.calls as unknown as [string, RequestInit][]
    expect(JSON.parse(String(calls[0][1].body))).toEqual({ prompt: 'hi', voice: 'lead' })
  })
})

describe('clearing after the stream starts', () => {
  it('removes every sent image', () => {
    const sent = [img(), img()]
    expect(imagesAfterStreamStart(sent, sent)).toEqual([])
  })

  it('keeps images that were not part of the sent turn', () => {
    const sent = [img()]
    const later = img()
    expect(imagesAfterStreamStart([...sent, later], sent)).toEqual([later])
  })
})
