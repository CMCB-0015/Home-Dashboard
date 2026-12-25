import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

// Light, dark or auto. Auto is light from sunrise to sunset (the weather's own times for today).
// The choice stays on this screen, so the wall tablet and a phone can differ.
// index.html has the same few lines inline, so the first paint is already right.
export type ThemeMode = 'auto' | 'light' | 'dark'

const MODE_KEY = 'panel-theme'
const SUN_KEY = 'panel-sun'
/** Minutes after midnight, used until the first weather arrives */
const SUN_GUESS: [number, number] = [6 * 60 + 45, 18 * 60]

function read<T>(key: string, fallback: T, ok: (v: unknown) => boolean): T {
  try { const v = JSON.parse(localStorage.getItem(key) ?? 'null'); return ok(v) ? (v as T) : fallback } catch { return fallback }
}
const save = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* private window: it just won't be remembered */ } }

let mode: ThemeMode = read<ThemeMode>(MODE_KEY, 'auto', (v) => v === 'auto' || v === 'light' || v === 'dark')
let sun = read<[number, number]>(SUN_KEY, SUN_GUESS, (v) => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number'))
let dark = document.documentElement.classList.contains('light') ? false : true
const listeners = new Set<() => void>()

const minutes = (d: Date) => d.getHours() * 60 + d.getMinutes()
export const daylight = (d = new Date()) => { const m = minutes(d); return m >= sun[0] && m < sun[1] }
export const sunTimes = () => sun

function paint() {
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  root.classList.toggle('light', !dark)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0e1419' : '#dbe4eb')
  for (const l of listeners) l()
}

function check() {
  const next = mode === 'auto' ? !daylight() : mode === 'dark'
  if (next === dark) return
  const go = () => { dark = next; flushSync(paint) }
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // A hidden page can't fade; Chrome would skip it anyway
  if (calm || document.hidden || !('startViewTransition' in document)) go()
  else document.startViewTransition(go)
}

export function setThemeMode(m: ThemeMode) { mode = m; save(MODE_KEY, m); for (const l of listeners) l(); check() }

/** Today's sunrise and sunset, whenever the weather brings them */
export function setSun(sunrise?: string, sunset?: string) {
  if (!sunrise || !sunset) return
  const next: [number, number] = [minutes(new Date(sunrise)), minutes(new Date(sunset))]
  if (next.some(Number.isNaN) || (next[0] === sun[0] && next[1] === sun[1])) return
  sun = next
  save(SUN_KEY, next)
  check()
}

paint()
check()
setInterval(check, 15_000)
document.addEventListener('visibilitychange', check)

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useDark = () => useSyncExternalStore(subscribe, () => dark)
export const useThemeMode = () => useSyncExternalStore(subscribe, () => mode)
