// Swipe up to dismiss status chips (1.37.0, spec claude/chip-dismiss-spec.md).
//
// A dismissed chip's key is "<chip id>|<fingerprint>", built in src/lib/statusItems.ts
// (calendar: start + title; sports: start; launch: T-0 + firm/TBD; alert / motion:
// when it fired; quick run / vacuum run: time + state). When the item changes, the
// fingerprint changes, the key no longer matches and the chip shows again.
// Saved on the Lenovo, so it applies on every screen and the screensaver, and
// survives restarts. The range chip can never be dismissed.

import { cacheGet, cacheSet } from './cache.ts'

const KEY = 'status-dismissed'
/** Keys are dropped after this long: by then the item has ended (or changed) */
const KEEP_MS = 21 * 24 * 3_600_000
const MAX = 300

type Entry = { key: string; at: number }
let list: Entry[] = []
void cacheGet<Entry[]>(KEY).then((l) => { if (Array.isArray(l)) list = l.filter((e) => e && typeof e.key === 'string') })

function prune() {
  const cut = Date.now() - KEEP_MS
  list = list.filter((e) => e.at > cut).slice(-MAX)
}

/** For home-state: the keys of every dismissed chip */
export function dismissedChips(): string[] {
  return list.map((e) => e.key)
}

export async function dismissChip(b: { key?: unknown; undo?: unknown }) {
  const key = typeof b.key === 'string' ? b.key.slice(0, 400) : ''
  if (!key || !key.includes('|')) throw new Error('Unknown chip')
  if (key.startsWith('range|')) throw new Error('The range chip stays while the range is on')
  list = list.filter((e) => e.key !== key)
  if (b.undo !== true) list.push({ key, at: Date.now() })
  prune()
  await cacheSet(KEY, list)
}
