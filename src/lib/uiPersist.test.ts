import { describe, expect, it } from 'vitest'
import {
  UI_STORAGE_PREFIX,
  UI_VIEWS,
  readActiveView,
  readDraft,
  readPanelCollapsed,
  readVoice,
  writeActiveView,
  writeDraft,
  writePanelCollapsed,
  writeVoice,
} from './uiPersist'
import type { StorageLike } from './uiPersist'

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k, v) => {
      data.set(k, v)
    },
    removeItem: (k) => {
      data.delete(k)
    },
  }
}

const throwing: StorageLike = {
  getItem: () => {
    throw new Error('denied')
  },
  setItem: () => {
    throw new Error('denied')
  },
  removeItem: () => {
    throw new Error('denied')
  },
}

describe('round trips', () => {
  it('panel collapsed', () => {
    const s = memoryStorage()
    expect(readPanelCollapsed(s)).toBe(false)
    writePanelCollapsed(s, true)
    expect(s.data.get(`${UI_STORAGE_PREFIX}panelCollapsed`)).toBe('1')
    expect(readPanelCollapsed(s)).toBe(true)
    writePanelCollapsed(s, false)
    expect(readPanelCollapsed(s)).toBe(false)
  })

  it('active view', () => {
    const s = memoryStorage()
    expect(readActiveView(s)).toBeNull()
    for (const v of UI_VIEWS) {
      writeActiveView(s, v)
      expect(readActiveView(s)).toBe(v)
    }
    expect(UI_VIEWS).toEqual(['chat', 'inbox', 'actions', 'status', 'spend'])
  })

  it('drafts per room, isolated by room id', () => {
    const s = memoryStorage()
    writeDraft(s, 'general', '  hello\n')
    writeDraft(s, 'ws-a', 'other')
    expect(readDraft(s, 'general')).toBe('  hello\n')
    expect(readDraft(s, 'ws-a')).toBe('other')
    expect(readDraft(s, 'ws-b')).toBe('')
    writeDraft(s, 'general', '   ')
    expect(s.data.has(`${UI_STORAGE_PREFIX}draft.general`)).toBe(false)
    expect(readDraft(s, 'ws-a')).toBe('other')
    writeDraft(s, '', 'x')
    expect(readDraft(s, '')).toBe('')
    expect(s.data.size).toBe(1)
  })

  it('voices per room, isolated by room id', () => {
    const s = memoryStorage()
    writeVoice(s, 'general', 'critic')
    writeVoice(s, 'ws-a', 'ux')
    expect(readVoice(s, 'general')).toBe('critic')
    expect(readVoice(s, 'ws-a', ['lead', 'ux'])).toBe('ux')
    expect(readVoice(s, 'ws-b')).toBeNull()
  })
})

describe('tolerance', () => {
  it('missing storage gives defaults and writes do not throw', () => {
    for (const s of [null, undefined]) {
      expect(readPanelCollapsed(s)).toBe(false)
      expect(readActiveView(s)).toBeNull()
      expect(readDraft(s, 'general')).toBe('')
      expect(readVoice(s, 'general')).toBeNull()
      expect(() => {
        writePanelCollapsed(s, true)
        writeActiveView(s, 'spend')
        writeDraft(s, 'general', 'x')
        writeDraft(s, 'general', '')
        writeVoice(s, 'general', 'lead')
      }).not.toThrow()
    }
  })

  it('throwing storage gives defaults and does not throw', () => {
    expect(readPanelCollapsed(throwing)).toBe(false)
    expect(readActiveView(throwing)).toBeNull()
    expect(readDraft(throwing, 'general')).toBe('')
    expect(readVoice(throwing, 'general')).toBeNull()
    expect(() => {
      writePanelCollapsed(throwing, true)
      writeActiveView(throwing, 'chat')
      writeDraft(throwing, 'general', 'x')
      writeDraft(throwing, 'general', ' ')
      writeVoice(throwing, 'general', 'lead')
    }).not.toThrow()
  })

  it('garbage values give defaults', () => {
    const s = memoryStorage()
    s.setItem(`${UI_STORAGE_PREFIX}panelCollapsed`, 'yes')
    s.setItem(`${UI_STORAGE_PREFIX}view`, 'panel')
    s.setItem(`${UI_STORAGE_PREFIX}voice.general`, '  ')
    s.setItem(`${UI_STORAGE_PREFIX}voice.ws-a`, 'pirate')
    expect(readPanelCollapsed(s)).toBe(false)
    expect(readActiveView(s)).toBeNull()
    expect(readVoice(s, 'general')).toBeNull()
    expect(readVoice(s, 'ws-a', ['lead', 'critic'])).toBeNull()
    expect(readVoice(s, 'ws-a')).toBe('pirate')
    s.setItem(`${UI_STORAGE_PREFIX}view`, ' chat')
    expect(readActiveView(s)).toBeNull()
  })
})
