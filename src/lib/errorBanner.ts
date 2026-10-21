/** The global error banner: a message or nothing. */
export type BannerState = { message: string } | null

/** Events that change the banner: a new error, a dismiss, a successful request or a room switch. */
export type BannerEvent =
  | { type: 'error'; message: string }
  | { type: 'dismiss' }
  | { type: 'success' }
  | { type: 'roomSwitch'; roomId: string }

/** Applies the clearing rule: an error replaces the banner, dismiss, success and room switch clear it; never mutates. */
export function reduceBanner(state: BannerState, event: BannerEvent): BannerState {
  switch (event.type) {
    case 'error': {
      const message = (event.message ?? '').trim()
      return message === '' ? state : { message }
    }
    case 'dismiss':
    case 'success':
    case 'roomSwitch':
      return null
  }
}
