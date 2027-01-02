// What happened to each volume change, written down.
//
// A change can be accepted by Home Assistant and still not stick on the speaker. So every
// change is followed for a few seconds: what Panel sent, how long Home Assistant took to
// answer, and every volume the speaker reported back. Taps close together are one entry.
// One line per entry goes to Panel's log; the last ones are kept in /data and listed
// under sonos.volumeChanges in /api/setup-check, so they survive a restart.

import { ha } from './ha.ts'
import { cacheGet, cacheSet } from './cache.ts'
import { env } from './env.ts'

/** How long after the last change a speaker is still followed */
const FOLLOW_MS = 8000
const KEEP = 100
const KEY = 'sonos-volume-changes'

interface Entry {
  at: number
  speaker: string
  /** What it was playing: "TV", a playlist, a song… */
  input: string
  before: number | null
  /** ms after the start: what was sent, and when Home Assistant answered (or why not) */
  sent: { ms: number; to: number; answeredMs?: number; error?: string }[]
  reported: { ms: number; volume: number | null }[]
  timer?: NodeJS.Timeout
}

const open = new Map<string, Entry>()
let lines: string[] = []
const loaded = cacheGet<string[]>(KEY).then((old) => { if (Array.isArray(old)) lines = [...old, ...lines].slice(-KEEP) }).catch(() => {})

const volumeOf = (id: string) => {
  const v = ha.states.get(id)?.attributes.volume_level
  return typeof v === 'number' ? Math.round(v * 100) : null
}
const when = (ms: number) => new Intl.DateTimeFormat('en-US', { timeZone: env('TIMEZONE') ?? 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(new Date(ms))
const sec = (ms: number) => `${(ms / 1000).toFixed(1)}s`

ha.onStateChange((id) => {
  const e = open.get(id)
  if (!e) return
  const volume = volumeOf(id), last = e.reported.length ? e.reported[e.reported.length - 1].volume : e.before
  if (volume !== last) e.reported.push({ ms: Date.now() - e.at, volume })
})

function finish(id: string, e: Entry) {
  open.delete(id)
  const want = e.sent[e.sent.length - 1].to, now = volumeOf(id)
  const sent = e.sent.map((s) => `${s.to} at ${sec(s.ms)} (${s.error ? `failed: ${s.error}` : s.answeredMs === undefined ? 'no answer yet' : `answered in ${s.answeredMs - s.ms} ms`})`)
  const reported = e.reported.map((r) => `${r.volume ?? 'nothing'} at ${sec(r.ms)}`)
  const line = `${when(e.at)} ${now === want ? 'kept' : 'NOT KEPT'} · ${e.speaker} (${e.input}) · was ${e.before ?? '?'}, asked ${want}, ended ${now ?? '?'} · sent ${sent.join(', ')} · Sonos reported ${reported.join(', ') || 'no change'}`
  if (now === want) console.log('[sonos volume]', line)
  else console.warn('[sonos volume]', line)
  lines = [...lines, line].slice(-KEEP)
  void loaded.then(() => cacheSet(KEY, lines)).catch(() => {})
}

/** Send one speaker's volume and follow what becomes of it. */
export async function followVolume(id: string, to: number, send: () => Promise<unknown>): Promise<void> {
  let e = open.get(id)
  if (!e) {
    const s = ha.states.get(id), a = s?.attributes ?? {}
    e = { at: Date.now(), speaker: s ? ha.name(s) : id, input: String(a.source ?? a.media_title ?? s?.state ?? 'unknown'), before: volumeOf(id), sent: [], reported: [] }
    open.set(id, e)
  }
  const entry = e, step: Entry['sent'][number] = { ms: Date.now() - entry.at, to }
  entry.sent.push(step)
  clearTimeout(entry.timer)
  entry.timer = setTimeout(() => finish(id, entry), FOLLOW_MS)
  try {
    await send()
    step.answeredMs = Date.now() - entry.at
  } catch (err) {
    step.error = err instanceof Error ? err.message : String(err)
    throw err
  }
}

/** The last volume changes, newest first */
export const volumeChanges = () => [...lines].reverse()
