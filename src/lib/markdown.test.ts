import { describe, expect, it } from 'vitest'
import { EXTERNAL_LINK_PROPS, detectCodeLanguage, extractText, preCodeInfo } from './markdown'

describe('detectCodeLanguage', () => {
  it('reads a single language token', () => {
    expect(detectCodeLanguage('language-ts')).toBe('ts')
  })
  it('reads the token among other classes', () => {
    expect(detectCodeLanguage('foo language-Dart bar')).toBe('dart')
  })
  it('lower-cases upper case languages', () => {
    expect(detectCodeLanguage('language-TS')).toBe('ts')
  })
  it('returns undefined without a token', () => {
    expect(detectCodeLanguage('foo bar')).toBeUndefined()
    expect(detectCodeLanguage('')).toBeUndefined()
  })
  it('returns undefined for non-strings', () => {
    expect(detectCodeLanguage(42)).toBeUndefined()
    expect(detectCodeLanguage(undefined)).toBeUndefined()
    expect(detectCodeLanguage(null)).toBeUndefined()
  })
})

describe('extractText', () => {
  it('concatenates nested arrays, numbers and element children', () => {
    const tree = ['a', ['b', 3], null, { props: { children: ['c', false] } }, undefined, true]
    expect(extractText(tree)).toBe('ab3c')
  })
  it('returns an empty string for null and objects without children', () => {
    expect(extractText(null)).toBe('')
    expect(extractText(undefined)).toBe('')
    expect(extractText({})).toBe('')
    expect(extractText({ props: {} })).toBe('')
  })
})

describe('preCodeInfo', () => {
  it('returns lang and text with the final newline stripped', () => {
    const child = { props: { className: 'language-ts', children: ['a', { props: { children: 'b' } }, '\n'] } }
    expect(preCodeInfo(child)).toEqual({ lang: 'ts', text: 'ab' })
  })
  it('keeps inner newlines and strips exactly one trailing newline', () => {
    const child = { props: { className: 'language-js', children: 'x\ny\n\n' } }
    expect(preCodeInfo(child)).toEqual({ lang: 'js', text: 'x\ny\n' })
  })
  it('takes the first element child of an array', () => {
    const info = preCodeInfo(['\n', { props: { className: 'language-js', children: 'q\n' } }])
    expect(info.lang).toBe('js')
    expect(info.text).toBe('q')
  })
  it('falls back to the plain text without an element child', () => {
    const info = preCodeInfo('plain\n')
    expect(info.lang).toBeUndefined()
    expect(info.text).toBe('plain\n')
  })
  it('has no lang when the child has no language class', () => {
    const info = preCodeInfo({ props: { children: 'code\n' } })
    expect(info.lang).toBeUndefined()
    expect(info.text).toBe('code')
  })
})

describe('EXTERNAL_LINK_PROPS', () => {
  it('opens links in a new tab without opener', () => {
    expect(EXTERNAL_LINK_PROPS.target).toBe('_blank')
    expect(EXTERNAL_LINK_PROPS.rel).toBe('noopener noreferrer')
  })
})
