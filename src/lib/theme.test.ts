import { describe, it, expect } from 'vitest'
import { THEME_STORAGE_KEY, nextTheme, parseStoredTheme, readStoredTheme, resolveTheme } from './theme'

describe('theme resolution', () => {
  it('lets a stored override win over the system preference', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })

  it('follows the system without a stored value', () => {
    expect(resolveTheme(null, true)).toBe('dark')
    expect(resolveTheme(null, false)).toBe('light')
    expect(resolveTheme(undefined, true)).toBe('dark')
    expect(resolveTheme(undefined, false)).toBe('light')
  })

  it('falls back to the system for invalid stored values', () => {
    for (const raw of ['blue', '', 'system', '{}', 'DARK ']) {
      expect(resolveTheme(raw, true)).toBe('dark')
      expect(resolveTheme(raw, false)).toBe('light')
    }
  })

  it('parses trimmed exact values only', () => {
    expect(parseStoredTheme(' dark ')).toBe('dark')
    expect(parseStoredTheme('light')).toBe('light')
    expect(parseStoredTheme('Dark')).toBeNull()
    expect(parseStoredTheme(null)).toBeNull()
  })
})

describe('readStoredTheme', () => {
  it('reads the override from storage', () => {
    const storage = { getItem: (k: string) => (k === THEME_STORAGE_KEY ? 'dark' : null) }
    expect(readStoredTheme(storage)).toBe('dark')
  })

  it('returns null when getItem throws', () => {
    const storage = {
      getItem: (): string | null => {
        throw new Error('denied')
      },
    }
    expect(readStoredTheme(storage)).toBeNull()
  })

  it('returns null without storage', () => {
    expect(readStoredTheme(undefined)).toBeNull()
    expect(readStoredTheme(null)).toBeNull()
  })
})

describe('nextTheme', () => {
  it('flips both ways', () => {
    expect(nextTheme('light')).toBe('dark')
    expect(nextTheme('dark')).toBe('light')
  })
})
