import { useEffect, useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { THEME_STORAGE_KEY, readStoredTheme, resolveTheme } from '../lib/theme'
import type { ThemePreference } from '../lib/theme'

const NEXT: Record<ThemePreference, ThemePreference> = { system: 'light', light: 'dark', dark: 'system' }

const LABELS: Record<ThemePreference, string> = {
  system: 'Theme: system',
  light: 'Theme: light',
  dark: 'Theme: dark',
}

function initialPreference(): ThemePreference {
  try {
    return readStoredTheme(window.localStorage) ?? 'system'
  } catch {
    return 'system'
  }
}

/** Header icon button cycling the theme system, light, dark; the override is stored in localStorage. */
export default function ThemeToggle() {
  const [pref, setPref] = useState<ThemePreference>(initialPreference)

  useEffect(() => {
    const mql = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null
    const apply = () => {
      const theme = resolveTheme(pref, mql?.matches ?? false)
      const root = document.documentElement
      root.classList.toggle('dark', theme === 'dark')
      root.style.colorScheme = theme
    }
    apply()
    try {
      if (pref === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY)
      else window.localStorage.setItem(THEME_STORAGE_KEY, pref)
    } catch {
      // Storage unavailable: the override only lasts for this page.
    }
    if (pref !== 'system' || !mql) return
    mql.addEventListener('change', apply)
    return () => mql.removeEventListener('change', apply)
  }, [pref])

  const Icon = pref === 'system' ? Monitor : pref === 'light' ? Sun : Moon
  return (
    <button
      type="button"
      onClick={() => setPref((p) => NEXT[p])}
      title={LABELS[pref]}
      aria-label={LABELS[pref]}
      className="inline-flex h-9 w-9 items-center justify-center rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg"
    >
      <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
}
