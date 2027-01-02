import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useHome } from '../../lib/useHome'
import type { SonosSpeaker, SonosState } from '../../types'

// Which speakers play together, and how loud each one is. Both change on screen at once and
// are sent a moment later: taps in a row become one regrouping, a slide becomes a few volumes.
// What was asked for stays on screen until Sonos reports it, so nothing jumps back and forth.

/** Taps on speakers this close together go out as one change */
const TAP_MS = 380
/** Give up waiting for Sonos to report a group after this */
const GROUP_WAIT_MS = 15_000
/** While sliding, send at most this often */
const VOLUME_MS = 180
/** After the last change, how long Sonos gets to report it before the screen checks */
const VOLUME_CHECK_MS = 2500
/** Home Assistant hasn't even answered: the longest our own number may stay up */
const VOLUME_HOLD_MS = 6000

const NONE: SonosSpeaker[] = []
export const isIdle = (p: SonosState) => p.title === 'Nothing playing'

export interface Speakers {
  all: SonosSpeaker[]
  /** Playing together now */
  crew: string[]
  /** Asked to join, not there yet */
  joining: string[]
  tap: (id: string) => void
  group: (ids: string[]) => void
  /** The volume shown for a speaker, or for the whole group (their average) */
  loud: (id: string | 'group') => number
  /** Every speaker's volume that `id` stands for, to slide from */
  base: (id: string | 'group') => Record<string, number>
  /** Move them all by the same whole number, from `base` */
  setFrom: (base: Record<string, number>, by: number) => void
}

const Ctx = createContext<Speakers | null>(null)
/** One set of speakers for the music strip and its window, so a change in one shows in the other */
export function SpeakersProvider({ children }: { children: ReactNode }) {
  const { data } = useHome()
  return createElement(Ctx.Provider, { value: useSpeakerState(data?.sonos ?? null) }, children)
}
export function useSpeakers(): Speakers {
  const s = useContext(Ctx)
  if (!s) throw new Error('useSpeakers needs the SpeakersProvider')
  return s
}

function useSpeakerState(p: SonosState | null): Speakers {
  const { send, update, say, resync } = useHome()
  const all = p?.speakers ?? NONE
  const real = useMemo(() => all.find((s) => s.id === p?.id)?.group.filter((id) => all.some((s) => s.id === id)) ?? [], [all, p?.id])

  // ── Who's playing ──
  const [wish, setWish] = useState<string[] | null>(null)
  const wishRef = useRef(wish)
  wishRef.current = wish
  const tapTimer = useRef(0), waitTimer = useRef(0)
  const same = !!wish && wish.length === real.length && wish.every((id) => real.includes(id))
  const sent = useRef(false)
  useEffect(() => { if (same && sent.current) { clearTimeout(waitTimer.current); setWish(null) } }, [same])
  useEffect(() => () => { clearTimeout(tapTimer.current); clearTimeout(waitTimer.current) }, [])

  const ask = useCallback((ids: string[]) => {
    setWish(ids); wishRef.current = ids
    sent.current = false
    clearTimeout(tapTimer.current); clearTimeout(waitTimer.current)
    tapTimer.current = window.setTimeout(() => {
      sent.current = true
      waitTimer.current = window.setTimeout(() => setWish(null), GROUP_WAIT_MS)
      void send('sonos/command', { command: 'group', speakerIds: ids }).then((ok) => { if (!ok) setWish(null) })
    }, TAP_MS)
  }, [send])

  const playing = !!p?.playing
  const tap = useCallback((id: string) => {
    const now = wishRef.current ?? real
    if (!now.includes(id)) return ask([...now, id])
    if (now.length > 1) return ask(now.filter((x) => x !== id))
    // The last one: there's nothing left to play on, so the music pauses
    if (!playing) return
    update((s) => (s.sonos ? { ...s, sonos: { ...s.sonos, playing: false } } : s))
    void send('sonos/command', { command: 'pause' })
  }, [ask, real, playing, send, update])

  const crew = useMemo(() => (wish ? real.filter((id) => wish.includes(id)) : real), [wish, real])
  const joining = useMemo(() => (wish ? wish.filter((id) => !real.includes(id)) : []), [wish, real])

  // ── How loud ──
  const [mine, setMine] = useState<Record<string, number>>({})
  const mineRef = useRef(mine)
  const out = useRef<Record<string, number>>({})
  const lastSent = useRef(0), sendTimer = useRef(0), holdTimer = useRef(0)
  /** The request on its way (0 = none): one at a time, so changes arrive in order and can't pile up */
  const flight = useRef(0), flightNo = useRef(0), changeNo = useRef(0)
  const allRef = useRef(all)
  allRef.current = all
  const vol = useCallback((id: string) => mineRef.current[id] ?? allRef.current.find((s) => s.id === id)?.volumePct ?? 0, [])
  useEffect(() => () => { clearTimeout(sendTimer.current); clearTimeout(holdTimer.current) }, [])
  // Sonos agrees with what's on screen, and nothing more is on its way: back to its own numbers
  useEffect(() => {
    const ids = Object.keys(mine)
    if (!ids.length || Object.keys(out.current).length || Date.now() - lastSent.current < 900) return
    if (ids.every((id) => all.find((s) => s.id === id)?.volumePct === mine[id])) { mineRef.current = {}; setMine({}) }
  }, [all, mine])

  const flushRef = useRef(() => {})
  const flush = useCallback(() => {
    clearTimeout(sendTimer.current); sendTimer.current = 0
    const volumes = out.current
    if (flight.current || !Object.keys(volumes).length) return // the newest number goes out when the answer is in
    out.current = {}
    lastSent.current = Date.now()
    const no = flight.current = ++flightNo.current
    void send('sonos/command', { command: 'volumes', volumes }).then((ok) => {
      if (flight.current !== no) return // the screen already gave up on this one
      flight.current = 0
      if (ok) return flushRef.current()
      clearTimeout(holdTimer.current)
      out.current = {}; mineRef.current = {}; setMine({})
    })
  }, [send])
  flushRef.current = flush

  // Did the speakers keep it? If not, show their real volume and say so, rather than quietly
  // going back to the old number. Asks the server, so a dropped live connection can't fool it.
  const check = useCallback((due: number, last: number) => {
    holdTimer.current = window.setTimeout(async () => {
      const now = Date.now(), no = changeNo.current
      if (flight.current && now < last) return check(Math.min(now + 250, last), last)
      const asked = mineRef.current, unanswered = flight.current > 0
      if (!Object.keys(asked).length) return
      if (unanswered) { flight.current = 0; out.current = {} } // nothing may go out long after the message
      const real = unanswered ? allRef.current : (await resync())?.sonos?.speakers
      if (no !== changeNo.current) return // changed again meanwhile: that one gets its own check
      mineRef.current = {}; setMine({})
      if (now - due > 2000) return // the screen was asleep: old news
      if (!real) return say('Lost touch with the dashboard server, so the volume may not have changed')
      const off = real.filter((s) => asked[s.id] !== undefined && s.volumePct !== asked[s.id])
      if (!off.length) return
      const why = unanswered ? 'Home Assistant hasn’t answered yet' : 'Sonos didn’t take the change'
      say(off.length === 1 ? `${off[0].name} is at ${off[0].volumePct}, not ${asked[off[0].id]}. ${why}` : `${off.map((s) => s.name).join(', ')}: the volume didn’t change as asked. ${why}`)
    }, due - Date.now())
  }, [resync, say])

  const group = wish ? wish.filter((id) => all.some((s) => s.id === id)) : real
  const groupRef = useRef(group)
  groupRef.current = crew.length ? crew : group
  const base = useCallback((id: string) => Object.fromEntries((id === 'group' ? groupRef.current : [id]).map((x) => [x, vol(x)])), [vol])
  const setFrom = useCallback((from: Record<string, number>, by: number) => {
    const next = Object.fromEntries(Object.entries(from).map(([id, v]) => [id, Math.max(0, Math.min(100, v + by))]))
    mineRef.current = { ...mineRef.current, ...next }
    setMine(mineRef.current)
    out.current = { ...out.current, ...next }
    const wait = VOLUME_MS - (Date.now() - lastSent.current)
    if (wait <= 0) flush()
    else if (!sendTimer.current) sendTimer.current = window.setTimeout(flush, wait)
    clearTimeout(holdTimer.current)
    changeNo.current++
    check(Date.now() + VOLUME_CHECK_MS, Date.now() + VOLUME_HOLD_MS)
  }, [flush, check])
  const loud = (id: string) => {
    const ids = id === 'group' ? groupRef.current : [id]
    return ids.length ? Math.round(ids.reduce((t, x) => t + (mine[x] ?? all.find((s) => s.id === x)?.volumePct ?? 0), 0) / ids.length) : 0
  }
  return { all, crew, joining, tap, group: ask, loud, base, setFrom }
}
