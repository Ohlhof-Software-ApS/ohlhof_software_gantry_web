/** The default dev proxy target: a local `gantry serve`. */
export const DEFAULT_GANTRY_URL = 'http://127.0.0.1:8080'

/** The path prefix the dev server proxies to Gantry. */
export const ROOM_PROXY_PREFIX = '/room'

/** One proxy entry; structurally compatible with vite's proxy options. */
export interface ProxyTarget {
  target: string
  changeOrigin: boolean
}

/** Resolves the proxy target from an env value: trimmed, trailing slashes stripped, the default when blank. */
export function resolveGantryTarget(envValue: string | undefined): string {
  if (envValue === undefined) return DEFAULT_GANTRY_URL
  const value = envValue.trim().replace(/\/+$/, '')
  return value === '' ? DEFAULT_GANTRY_URL : value
}

/** The dev server proxy config: only the `/room` prefix, forwarded to the resolved Gantry target. */
export function roomProxyConfig(envValue: string | undefined): Record<string, ProxyTarget> {
  return { [ROOM_PROXY_PREFIX]: { target: resolveGantryTarget(envValue), changeOrigin: true } }
}
