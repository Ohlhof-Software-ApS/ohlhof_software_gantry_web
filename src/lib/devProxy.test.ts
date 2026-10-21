import { describe, it, expect } from 'vitest'
import { DEFAULT_GANTRY_URL, ROOM_PROXY_PREFIX, resolveGantryTarget, roomProxyConfig } from './devProxy'

describe('resolveGantryTarget', () => {
  it('uses the default for missing or blank values', () => {
    expect(resolveGantryTarget(undefined)).toBe(DEFAULT_GANTRY_URL)
    expect(resolveGantryTarget('')).toBe(DEFAULT_GANTRY_URL)
    expect(resolveGantryTarget('   ')).toBe(DEFAULT_GANTRY_URL)
    expect(DEFAULT_GANTRY_URL).toBe('http://127.0.0.1:8080')
  })

  it('uses a GANTRY_URL override', () => {
    expect(resolveGantryTarget('http://gantry.example:9000')).toBe('http://gantry.example:9000')
    expect(resolveGantryTarget(' http://h:1/ ')).toBe('http://h:1')
  })
})

describe('roomProxyConfig', () => {
  it('proxies exactly the /room prefix', () => {
    const cfg = roomProxyConfig(undefined)
    expect(ROOM_PROXY_PREFIX).toBe('/room')
    expect(Object.keys(cfg)).toEqual(['/room'])
    expect(cfg['/room']).toEqual({ target: DEFAULT_GANTRY_URL, changeOrigin: true })
  })

  it('carries the override target', () => {
    expect(roomProxyConfig('http://h:1/')['/room']).toEqual({ target: 'http://h:1', changeOrigin: true })
  })
})
