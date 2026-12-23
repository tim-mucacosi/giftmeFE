'use client'

import { useEffect, useSyncExternalStore } from 'react'

/**
 * Tiny global subject that lets event pages tell the Navbar what the visitor
 * is currently looking at. Used today to lock the language switcher when the
 * visitor isn't the host (guest or read-only viewer of someone else's event),
 * since gift names are user-generated and don't translate.
 *
 *  - 'guest'  : public guest view (/event/<id>)
 *  - 'viewer' : logged-in non-host on /event/<id>/edit (read-only banner)
 *  - 'editor' : logged-in host actively editing (/event/<id>/edit)
 *  - null     : not on an event page
 */
export type EventViewMode = 'guest' | 'viewer' | 'editor' | null

interface EventViewState {
  mode: EventViewMode
  /** Where the navbar's back link points, when the page asks for one. */
  backHref: string | null
}

const EMPTY: EventViewState = { mode: null, backHref: null }

let current: EventViewState = EMPTY
const listeners = new Set<() => void>()

function setState(next: EventViewState) {
  if (current.mode === next.mode && current.backHref === next.backHref) return
  current = next
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useEventViewMode(): EventViewMode {
  return useSyncExternalStore(
    subscribe,
    () => current.mode,
    () => null,
  )
}

/** Back link the current event page wants in the navbar, if any. */
export function useEventBackHref(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => current.backHref,
    () => null,
  )
}

/**
 * Page-side helper: publish `mode` while the component is mounted, and clear
 * it on unmount. Pass `null` to opt out (e.g. before event data has loaded).
 * `backHref` asks the navbar for a back link next to the logo.
 */
export function usePublishEventViewMode(mode: EventViewMode, backHref: string | null = null) {
  useEffect(() => {
    setState({ mode, backHref })
    return () => {
      // Only clear if we still own the value; otherwise a sibling page might
      // have already taken over (shouldn't happen in practice, but cheap).
      if (current.mode === mode && current.backHref === backHref) setState(EMPTY)
    }
  }, [mode, backHref])
}
