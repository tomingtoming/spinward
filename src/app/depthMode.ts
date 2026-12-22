// Depth-buffer strategy. Log depth writes gl_FragDepth, which disables
// early-Z: on tile GPUs (Quest, phones) every occluded fragment of the city
// still shades. Plain depth restores early-Z but z-fights at colony scale.
// Reversed depth in a float buffer (depthReversed.ts) keeps early-Z without
// the far-field z-fight, but only where the depth buffer can be float: inside
// a WebXR session. Measured on Quest 3S, 2026-12-22, same pose: log 26.5 fps,
// plain 46, reversed 43, and reversed matched log's far field.
export type DepthMode = 'log' | 'plain' | 'reversed'

const isDepthMode = (value: string | null): value is DepthMode =>
  value === 'log' || value === 'plain' || value === 'reversed'

// v2: choices stored before reversed depth existed (2026-12) were made between
// log and plain only, and would pin a headset to the slow default forever.
const STORAGE_KEY = 'spinward.depthMode.v2'

// URL param (?depth=plain) wins over the persisted choice; anything
// unrecognized falls through to the default.
export const resolveDepthMode = (
  urlValue: string | null,
  storedValue: string | null,
  fallback: DepthMode = 'log'
): DepthMode => {
  if (isDepthMode(urlValue)) {
    return urlValue
  }

  if (isDepthMode(storedValue)) {
    return storedValue
  }

  return fallback
}

// The headset browser spends its time in XR, where reversed depth is both
// faster and clean. Its flat page keeps a 24-bit canvas depth buffer, so the
// far field z-fights there as with plain depth until the session starts.
export const defaultDepthMode = (questBrowser: boolean): DepthMode =>
  questBrowser ? 'reversed' : 'log'

export const nextDepthMode = (current: DepthMode): DepthMode =>
  current === 'log' ? 'plain' : current === 'plain' ? 'reversed' : 'log'

export const loadDepthMode = (fallback: DepthMode = 'log'): DepthMode => {
  let stored: string | null = null

  try {
    stored = window.localStorage.getItem(STORAGE_KEY)
  } catch {
    // Storage can be unavailable (private mode); the URL param still works.
  }

  return resolveDepthMode(
    new URLSearchParams(window.location.search).get('depth'),
    stored,
    fallback
  )
}

// A renderer cannot change its depth strategy after creation, so the switch
// persists the flip and reloads. The ?depth= param is stripped from the URL
// or it would override the persisted choice and the button would look stuck.
export const toggleDepthModeAndReload = (current: DepthMode) => {
  const next = nextDepthMode(current)

  try {
    window.localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Without storage the reload below still applies the flip via the URL.
    const fallback = new URL(window.location.href)
    fallback.searchParams.set('depth', next)
    window.location.replace(fallback.toString())
    return
  }

  const url = new URL(window.location.href)
  url.searchParams.delete('depth')
  window.location.replace(url.toString())
}
