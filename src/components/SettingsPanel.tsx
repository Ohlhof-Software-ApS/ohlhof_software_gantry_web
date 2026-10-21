import { useEffect, useState } from 'react'
import { getToken, setToken } from '../api/client'

/** Props of the settings overlay. */
export type SettingsPanelProps = {
  open: boolean
  onClose: () => void
  onSaved: () => void
}

/** Overlay to enter or clear the optional bearer token, kept in localStorage via the client helpers. */
export default function SettingsPanel(props: SettingsPanelProps) {
  const { open, onClose, onSaved } = props
  const [value, setValue] = useState('')
  const [stored, setStored] = useState(false)

  useEffect(() => {
    if (!open) return
    const current = getToken()
    setValue(current ?? '')
    setStored(current !== null)
  }, [open])

  if (!open) return null

  function save() {
    const trimmed = value.trim()
    setToken(trimmed ? trimmed : null)
    setStored(getToken() !== null)
    onSaved()
    onClose()
  }

  function clear() {
    setToken(null)
    setValue('')
    setStored(false)
    onSaved()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-lg bg-white p-4 shadow-xl">
        <h2 className="mb-3 text-lg font-semibold">Settings</h2>
        <label className="mb-1 block text-sm font-medium" htmlFor="gantry-token">
          Bearer token
        </label>
        <input
          id="gantry-token"
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="w-full rounded border border-neutral-300 px-2 py-1 text-sm"
        />
        <p className="mt-2 text-xs text-neutral-600">
          {stored ? 'token stored' : 'no token – using the server session cookie'}
        </p>
        <p className="mt-1 text-xs text-neutral-500">The token is only kept in this browser's localStorage.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={clear} className="rounded bg-neutral-200 px-3 py-1 text-sm hover:bg-neutral-300">
            Clear
          </button>
          <button type="button" onClick={onClose} className="rounded bg-neutral-200 px-3 py-1 text-sm hover:bg-neutral-300">
            Close
          </button>
          <button type="button" onClick={save} className="rounded bg-neutral-900 px-3 py-1 text-sm text-white hover:bg-neutral-700">
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
