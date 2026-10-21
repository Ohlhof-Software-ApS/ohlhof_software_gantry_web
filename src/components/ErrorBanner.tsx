import { RotateCw, TriangleAlert, X } from 'lucide-react'

/** Props of the global error banner. */
export type ErrorBannerProps = { message: string | null; onDismiss: () => void; onRetry?: () => void }

/** Slim dismissible banner below the header; renders nothing without a message. */
export function ErrorBanner({ message, onDismiss, onRetry }: ErrorBannerProps) {
  if (!message) return null
  return (
    <div
      role="alert"
      className="flex items-center gap-2 border-b border-danger/30 bg-danger/10 px-3 py-1.5 text-sm text-danger"
    >
      <TriangleAlert className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span className="min-w-0 flex-1 break-words">{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-xs font-medium hover:bg-danger/10"
        >
          <RotateCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Retry
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="inline-flex h-8 w-8 items-center justify-center rounded-control hover:bg-danger/10"
      >
        <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  )
}

export default ErrorBanner
