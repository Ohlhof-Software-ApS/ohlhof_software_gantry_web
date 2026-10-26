import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { ApiError, getVoices, isUnauthorized, listTurns, postTurn } from '../api/client'
import type { Turn, TurnEvent, VoiceState } from '../api/types'
import { GENERAL_ROOM_ID, VOICE_IDS } from '../api/types'
import { imagesForPost } from '../lib/composerImages'
import type { ComposerImage } from '../lib/composerImages'
import { createDraftPersister } from '../lib/draftPersist'
import type { DraftPersister } from '../lib/draftPersist'
import { initialRoomChats, isStreaming, reduceRoomChats, roomChat } from '../lib/roomState'
import type { RoomChatsEvent, RoomChatsState } from '../lib/roomState'
import { readDraft, readVoice, writeDraft, writeVoice } from '../lib/uiPersist'
import type { StorageLike } from '../lib/uiPersist'

/** The phases of a streaming answer shown on the pending card. */
export type PhaseName = 'sending' | 'started' | 'context' | 'tool' | 'answer'

/** The pending or streaming answer of one room, built from the turn SSE events. */
export type PendingCard = {
  voice: string
  prompt: string
  created: string
  phase: PhaseName
  contextCount: number
  contextLabels: string[]
  memoryTokens: number
  tools: string[]
  warnings: string[]
  answer?: { voice: string; model: string; content: string }
  error?: string
  problems: string[]
  finished: boolean
  stopped: boolean
}

/** The loaded turns of one room with their load state. */
export type RoomTurnsState = { turns: Turn[]; loading: boolean; error: string | null; loaded: boolean }

/** The loaded voice state of one room with its warning. */
export type RoomVoicesState = { voices: VoiceState[]; warning: string | null; loaded: boolean }

/** Per-room chat state and actions held above the chat panel so a room switch never disturbs another room. */
export type RoomChats = {
  state: RoomChatsState<PendingCard>
  turnsOf: (roomId: string) => RoomTurnsState
  voicesOf: (roomId: string) => RoomVoicesState
  draftOf: (roomId: string) => string
  cardOf: (roomId: string) => PendingCard | null
  streaming: (roomId: string) => boolean
  scrollOf: (roomId: string) => number | null
  errorOf: (roomId: string) => string | null
  dismissError: (roomId: string) => void
  selectRoom: (roomId: string) => void
  setDraft: (roomId: string, text: string) => void
  send: (
    roomId: string,
    text: string,
    voice: string,
    images?: ComposerImage[],
    onStarted?: () => void,
  ) => Promise<void>
  stop: (roomId: string) => void
  dismissCard: (roomId: string) => void
  saveScroll: (roomId: string, top: number) => void
  loadTurns: (roomId: string, mode?: 'initial' | 'refresh') => Promise<void>
  loadVoices: (roomId: string) => Promise<void>
  voiceFor: (roomId: string) => string
  setVoice: (roomId: string, voice: string) => void
}

type LoadStatus = 'loading' | 'ok' | 'error'

const EMPTY_TURNS: RoomTurnsState = { turns: [], loading: false, error: null, loaded: false }
const EMPTY_VOICES: RoomVoicesState = { voices: [], warning: null, loaded: false }
const DEFAULT_VOICE = 'lead'
// The scroll value ChatPanel saves for a room scrolled to the bottom.
const BOTTOM = Number.MAX_SAFE_INTEGER

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 503) return `Room store unavailable (${err.message})`
    return err.message
  }
  if (err instanceof Error) return err.message
  return String(err)
}

// localStorage, or null when it is missing or access throws.
function uiStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function newCard(voice: string, prompt: string): PendingCard {
  return {
    voice,
    prompt,
    created: new Date().toISOString(),
    phase: 'sending',
    contextCount: 0,
    contextLabels: [],
    memoryTokens: 0,
    tools: [],
    warnings: [],
    problems: [],
    finished: false,
    stopped: false,
  }
}

/** Applies one turn SSE event to a pending card (pure). */
export function applyTurnEvent(c: PendingCard, e: TurnEvent): PendingCard {
  switch (e.type) {
    case 'started':
      return { ...c, phase: 'started', voice: e.data.voice || c.voice }
    case 'context': {
      const labels = Array.isArray(e.data.labels) ? e.data.labels : []
      const count = typeof e.data.items === 'number' ? e.data.items : labels.length
      return { ...c, phase: 'context', contextCount: count, contextLabels: labels, memoryTokens: e.data.memoryTokens ?? 0 }
    }
    case 'tool':
      return { ...c, phase: 'tool', tools: [...c.tools, e.data.label || e.data.tool] }
    case 'warning':
      return { ...c, warnings: [...c.warnings, e.data.message] }
    case 'answer':
      return { ...c, phase: 'answer', answer: { voice: e.data.voice, model: e.data.model, content: e.data.content } }
    case 'error':
      return { ...c, error: e.data.message || 'The voice call failed.' }
    case 'done':
      return { ...c, finished: true }
  }
}

/** True when a finished card must stay visible: stopped, failed, unreadable frames or warnings. */
export function cardNeedsKeeping(c: PendingCard): boolean {
  return c.stopped || !!c.error || c.problems.length > 0 || c.warnings.length > 0
}

function reducer(s: RoomChatsState<PendingCard>, e: RoomChatsEvent<PendingCard>): RoomChatsState<PendingCard> {
  return reduceRoomChats(s, e)
}

function seedFor(roomId: string): Record<string, { draft?: string; voice?: string | null }> {
  const storage = uiStorage()
  return { [roomId]: { draft: readDraft(storage, roomId), voice: readVoice(storage, roomId, VOICE_IDS) } }
}

/** Holds the per-room chat state (pure roomState reducer), turns, voices and stream controllers keyed by room id; the returned object is stable until chat data changes. */
export function useRoomChats(initialRoomId: string = GENERAL_ROOM_ID): RoomChats {
  const [state, dispatch] = useReducer(reducer, initialRoomId, (id: string) =>
    initialRoomChats<PendingCard>(id, seedFor(id)),
  )
  const [turnsByRoom, setTurnsByRoom] = useState<Record<string, RoomTurnsState>>({})
  const [voicesByRoom, setVoicesByRoom] = useState<Record<string, RoomVoicesState>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})

  const stateRef = useRef(state)
  const turnsRef = useRef(turnsByRoom)
  const voicesRef = useRef(voicesByRoom)
  const errorsRef = useRef(errors)
  const controllers = useRef(new Map<string, AbortController>())
  const streamSeq = useRef(0)
  const seeded = useRef(new Set<string>([initialRoomId]))
  const turnStatus = useRef(new Map<string, LoadStatus>())
  const voiceStatus = useRef(new Map<string, LoadStatus>())
  const turnSeq = useRef(new Map<string, number>())
  const voiceSeq = useRef(new Map<string, number>())
  const persisterRef = useRef<DraftPersister | null>(null)

  // Fresh during render so the stable accessors always read the current data.
  stateRef.current = state
  turnsRef.current = turnsByRoom
  voicesRef.current = voicesByRoom
  errorsRef.current = errors

  const persister = useCallback((): DraftPersister => {
    if (!persisterRef.current) {
      persisterRef.current = createDraftPersister({
        write: (roomId: string, text: string) => writeDraft(uiStorage(), roomId, text),
      })
    }
    return persisterRef.current
  }, [])

  useEffect(() => {
    const map = controllers.current
    return () => {
      for (const c of map.values()) c.abort()
      map.clear()
    }
  }, [])

  // Pending draft writes are flushed when the page is hidden or closed and on unmount.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onPageHide = () => persister().flush()
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') persister().flush()
    }
    window.addEventListener('pagehide', onPageHide)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
      persister().flush()
    }
  }, [persister])

  const setRoomError = useCallback((roomId: string, message: string | null) => {
    setErrors((e) => {
      if (message === null) {
        if (!(roomId in e)) return e
        const next = { ...e }
        delete next[roomId]
        return next
      }
      return { ...e, [roomId]: message }
    })
  }, [])

  const ensureSeeded = useCallback((roomId: string) => {
    if (seeded.current.has(roomId)) return
    seeded.current.add(roomId)
    const storage = uiStorage()
    const draft = readDraft(storage, roomId)
    const voice = readVoice(storage, roomId, VOICE_IDS)
    if (draft) dispatch({ type: 'setDraft', roomId, text: draft })
    if (voice) dispatch({ type: 'setVoice', roomId, voice })
  }, [])

  const loadTurns = useCallback(
    async (roomId: string, mode: 'initial' | 'refresh' = 'initial') => {
      const seq = (turnSeq.current.get(roomId) ?? 0) + 1
      turnSeq.current.set(roomId, seq)
      if (mode === 'initial') {
        turnStatus.current.set(roomId, 'loading')
        setTurnsByRoom((m) => ({ ...m, [roomId]: { ...(m[roomId] ?? EMPTY_TURNS), loading: true, error: null } }))
      }
      try {
        const res = await listTurns(roomId)
        if (turnSeq.current.get(roomId) !== seq) return
        turnStatus.current.set(roomId, 'ok')
        setTurnsByRoom((m) => ({ ...m, [roomId]: { turns: res.turns ?? [], loading: false, error: null, loaded: true } }))
        setRoomError(roomId, null)
      } catch (err) {
        if (turnSeq.current.get(roomId) !== seq) return
        const unauthorized = isUnauthorized(err)
        if (mode === 'initial') {
          turnStatus.current.set(roomId, 'error')
          setTurnsByRoom((m) => ({
            ...m,
            [roomId]: { ...(m[roomId] ?? EMPTY_TURNS), loading: false, error: unauthorized ? null : describeError(err) },
          }))
        } else if (!unauthorized) {
          setRoomError(roomId, `Turns could not be refreshed: ${describeError(err)}`)
        }
      }
    },
    [setRoomError],
  )

  const loadVoices = useCallback(async (roomId: string) => {
    const seq = (voiceSeq.current.get(roomId) ?? 0) + 1
    voiceSeq.current.set(roomId, seq)
    voiceStatus.current.set(roomId, 'loading')
    try {
      const res = await getVoices(roomId)
      if (voiceSeq.current.get(roomId) !== seq) return
      voiceStatus.current.set(roomId, 'ok')
      setVoicesByRoom((m) => ({ ...m, [roomId]: { voices: res.voices ?? [], warning: null, loaded: true } }))
    } catch (err) {
      if (voiceSeq.current.get(roomId) !== seq) return
      voiceStatus.current.set(roomId, 'error')
      if (isUnauthorized(err)) return
      setVoicesByRoom((m) => ({ ...m, [roomId]: { voices: [], warning: describeError(err), loaded: true } }))
    }
  }, [])

  const selectRoom = useCallback(
    (roomId: string) => {
      persister().flush()
      ensureSeeded(roomId)
      // A switch only changes the selected id: it never aborts another room's controller,
      // never clears another room's draft, card or scroll and never refetches another room.
      dispatch({ type: 'selectRoom', roomId })
      const ts = turnStatus.current.get(roomId)
      if (ts === undefined || ts === 'error') void loadTurns(roomId, 'initial')
      const vs = voiceStatus.current.get(roomId)
      if (vs === undefined || vs === 'error') void loadVoices(roomId)
    },
    [persister, ensureSeeded, loadTurns, loadVoices],
  )

  const setDraft = useCallback(
    (roomId: string, text: string) => {
      dispatch({ type: 'setDraft', roomId, text })
      persister().schedule(roomId, text)
    },
    [persister],
  )

  const setVoice = useCallback((roomId: string, voice: string) => {
    dispatch({ type: 'setVoice', roomId, voice })
    writeVoice(uiStorage(), roomId, voice)
  }, [])

  const dismissCard = useCallback((roomId: string) => {
    dispatch({ type: 'dismissCard', roomId })
  }, [])

  const saveScroll = useCallback((roomId: string, top: number) => {
    dispatch({ type: 'saveScroll', roomId, scrollTop: top, atBottom: top >= BOTTOM })
  }, [])

  const stop = useCallback((roomId: string) => {
    controllers.current.get(roomId)?.abort()
  }, [])

  const send = useCallback(
    async (roomId: string, prompt: string, voice: string, images: ComposerImage[] = [], onStarted?: () => void) => {
      const text = prompt.trim()
      if (!text || controllers.current.has(roomId)) return
      const controller = new AbortController()
      controllers.current.set(roomId, controller)
      const streamId = String(++streamSeq.current)
      const live = () => controllers.current.get(roomId) === controller
      const update = (fn: (c: PendingCard) => PendingCard) => {
        if (live()) dispatch({ type: 'streamUpdate', roomId, streamId, update: fn })
      }

      dispatch({ type: 'streamStart', roomId, streamId, card: newCard(voice, text) })
      setDraft(roomId, '')
      // The cleared draft is the last value persisted for this room; no late timer re-persists the prompt.
      persister().cancel(roomId)
      writeDraft(uiStorage(), roomId, '')
      setRoomError(roomId, null)

      let started = false
      let failedBeforeStart = false
      let failure: unknown = null
      const onEvent = (e: TurnEvent) => {
        if (!live()) return
        if (!started) {
          started = true
          onStarted?.()
        }
        update((c) => applyTurnEvent(c, e))
      }
      const onProblem = (problem: string) => {
        update((c) => ({ ...c, problems: [...c.problems, problem] }))
      }

      try {
        await postTurn(roomId, text, voice, onEvent, controller.signal, onProblem, imagesForPost(images))
      } catch (err) {
        if (!live()) return
        if (controller.signal.aborted) {
          update((c) => ({ ...c, stopped: true, finished: true }))
        } else if (!started) {
          failedBeforeStart = true
          failure = err
        } else {
          update((c) => ({ ...c, error: c.error ?? describeError(err), finished: true }))
        }
      }

      if (!live()) return
      update((c) => ({ ...c, finished: true }))
      dispatch({ type: 'streamEnd', roomId, streamId, keepCard: true })
      controllers.current.delete(roomId)

      if (failedBeforeStart) {
        dispatch({ type: 'dismissCard', roomId })
        const current = roomChat(stateRef.current, roomId).draft
        if (!current.trim()) setDraft(roomId, text)
        if (!isUnauthorized(failure)) setRoomError(roomId, `Message not sent: ${describeError(failure)}`)
        return
      }
      if (!started && !controller.signal.aborted) return

      // The stream-end refresh targets the stream's own room, never the selected one.
      await Promise.all([loadTurns(roomId, 'refresh'), loadVoices(roomId)])
      if (controllers.current.has(roomId)) return
      const card = roomChat(stateRef.current, roomId).card
      if (card && card.finished && !cardNeedsKeeping(card)) dispatch({ type: 'dismissCard', roomId })
    },
    [persister, loadTurns, loadVoices, setDraft, setRoomError],
  )

  const turnsOf = useCallback((roomId: string) => turnsRef.current[roomId] ?? EMPTY_TURNS, [])
  const voicesOf = useCallback((roomId: string) => voicesRef.current[roomId] ?? EMPTY_VOICES, [])
  const draftOf = useCallback((roomId: string) => roomChat(stateRef.current, roomId).draft, [])
  const cardOf = useCallback((roomId: string) => roomChat(stateRef.current, roomId).card ?? null, [])
  const streaming = useCallback((roomId: string) => isStreaming(stateRef.current, roomId), [])
  const scrollOf = useCallback((roomId: string) => roomChat(stateRef.current, roomId).scrollTop ?? null, [])
  const errorOf = useCallback((roomId: string) => errorsRef.current[roomId] ?? null, [])
  const dismissError = useCallback((roomId: string) => setRoomError(roomId, null), [setRoomError])
  const voiceFor = useCallback((roomId: string) => roomChat(stateRef.current, roomId).voice || DEFAULT_VOICE, [])

  return useMemo<RoomChats>(
    () => ({
      state,
      turnsOf,
      voicesOf,
      draftOf,
      cardOf,
      streaming,
      scrollOf,
      errorOf,
      dismissError,
      selectRoom,
      setDraft,
      send,
      stop,
      dismissCard,
      saveScroll,
      loadTurns,
      loadVoices,
      voiceFor,
      setVoice,
    }),
    // turnsByRoom, voicesByRoom and errors are read through refs; listing them gives the object a new identity exactly when chat data changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      state,
      turnsByRoom,
      voicesByRoom,
      errors,
      turnsOf,
      voicesOf,
      draftOf,
      cardOf,
      streaming,
      scrollOf,
      errorOf,
      dismissError,
      selectRoom,
      setDraft,
      send,
      stop,
      dismissCard,
      saveScroll,
      loadTurns,
      loadVoices,
      voiceFor,
      setVoice,
    ],
  )
}

export default useRoomChats
