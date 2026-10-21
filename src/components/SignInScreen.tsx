import { useState } from 'react'
import type { FormEvent } from 'react'
import { KeyRound } from 'lucide-react'
import { setToken } from '../api/client'

/** Props of the sign-in screen: called after the token was stored, with an optional notice line. */
export type SignInScreenProps = { onSignedIn: () => void; message?: string }

/** Full-viewport sign-in card asking for the room token after a 401; the token is kept in sessionStorage. */
export function SignInScreen({ onSignedIn, message }: SignInScreenProps) {
  const [value, setValue] = useState('')
  const blank = value.trim() === ''

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (blank) return
    setToken(value)
    onSignedIn()
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-neutral-50 p-4 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <form
        onSubmit={submit}
        className="flex w-full max-w-sm flex-col gap-4 rounded-xl border border-neutral-200 bg-white p-6 shadow-lg dark:border-neutral-800 dark:bg-neutral-900"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
            <KeyRound size={20} strokeWidth={2} aria-hidden="true" />
          </span>
          <h1 className="text-lg font-semibold">Sign in to Gantry</h1>
        </div>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Enter the room token. It is kept for this browser session only.
        </p>
        {message && (
          <p className="text-sm text-red-600 dark:text-red-400" role="alert">
            {message}
          </p>
        )}
        <div className="flex flex-col gap-1">
          <label htmlFor="gantry-sign-in-token" className="text-sm font-medium">
            Room token
          </label>
          <input
            id="gantry-sign-in-token"
            type="password"
            autoFocus
            autoComplete="current-password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="h-10 rounded-lg border border-neutral-300 bg-white px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-neutral-700 dark:bg-neutral-950"
          />
        </div>
        <button
          type="submit"
          disabled={blank}
          className="h-10 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:focus-visible:ring-offset-neutral-900"
        >
          Sign in
        </button>
      </form>
    </div>
  )
}

export default SignInScreen
