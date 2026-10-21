/** The localStorage key holding the explicit theme override of the header toggle. */
export const THEME_STORAGE_KEY = 'gantry.theme'

/** A concrete theme applied to the document. */
export type ResolvedTheme = 'light' | 'dark'

/** A theme choice; `system` means no override, follow the OS preference. */
export type ThemePreference = ResolvedTheme | 'system'

/** Parses a stored override: only `light` or `dark` (trimmed, case-sensitive) count, everything else is null. */
export function parseStoredTheme(raw: string | null | undefined): ResolvedTheme | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  if (value === 'light' || value === 'dark') return value
  return null
}

/** Resolves the theme: a valid stored override wins, otherwise the system preference. */
export function resolveTheme(stored: string | null | undefined, systemPrefersDark: boolean): ResolvedTheme {
  return parseStoredTheme(stored) ?? (systemPrefersDark ? 'dark' : 'light')
}

/** Reads and parses the stored override from a storage-like object; null when missing or throwing. */
export function readStoredTheme(
  storage: { getItem(key: string): string | null } | null | undefined,
): ResolvedTheme | null {
  if (!storage) return null
  try {
    return parseStoredTheme(storage.getItem(THEME_STORAGE_KEY))
  } catch {
    return null
  }
}

/** The opposite theme; the toggle stores it as the new override. */
export function nextTheme(current: ResolvedTheme): ResolvedTheme {
  return current === 'dark' ? 'light' : 'dark'
}
