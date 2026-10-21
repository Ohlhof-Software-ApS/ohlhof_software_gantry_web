import type { ReactNode } from 'react'
import { RotateCw } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

/** Props of the loading skeleton: number of placeholder rows and extra classes. */
export type LoadingSkeletonProps = { rows?: number; className?: string }

/** Pulsing placeholder bars shown while a list or panel loads. */
export function LoadingSkeleton({ rows = 3, className = '' }: LoadingSkeletonProps) {
  const items = Array.from({ length: Math.max(1, rows) }, (_, i) => i)
  return (
    <div className={`flex flex-col gap-2 ${className}`} aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      {items.map((i) => (
        <div key={i} className="flex animate-pulse flex-col gap-1.5 rounded-card border border-border bg-surface p-3">
          <div className="h-3 w-2/5 rounded-badge bg-surface-muted" />
          <div className="h-3 w-4/5 rounded-badge bg-surface-muted" />
        </div>
      ))}
    </div>
  )
}

/** Props of the empty state: optional icon, title, hint line and action. */
export type EmptyStateProps = { icon?: LucideIcon; title: string; hint?: string; action?: ReactNode }

/** Centred, muted empty state with a hint what to do next. */
export function EmptyState({ icon: Icon, title, hint, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
      {Icon && <Icon className="h-6 w-6 text-fg-subtle" strokeWidth={1.75} aria-hidden="true" />}
      <p className="text-sm font-medium text-fg-muted">{title}</p>
      {hint && <p className="max-w-xs text-xs text-fg-subtle">{hint}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  )
}

/** Props of the error state: the message and an optional retry callback. */
export type ErrorStateProps = { message: string; onRetry?: () => void }

/** Error state with the message and a Retry button as recovery action. */
export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-card border border-danger/30 bg-danger/10 p-3 text-sm text-danger" role="alert">
      <p className="break-words">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-1 text-xs font-medium text-fg hover:bg-surface-muted"
        >
          <RotateCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
  )
}
