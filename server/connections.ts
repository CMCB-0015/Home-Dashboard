// The Connections menu (1.34.0): the plug in the page header opens a slide-out
// list of everything Panel is connected to.
//
// "On the dashboard" (the cards) is drawn by the screens from `sources`.
// "More connections" comes from here: every Home Assistant integration that has
// entities and no card (found on its own, so a new connection added in Home
// Assistant shows up with no code change), plus Panel's own feeds.
//
// Quick buttons for TVs and speakers (turn off, volume, mute) go through
// /api/connections/command, which only accepts media players from these rows.

import type { Connection } from '../src/types.ts'
import { HOME } from '../src/config/home.ts'
import { ha, type HAState } from './ha.ts'
import { sportsFeedStatus } from './sports.ts'
import { launchFeedStatus } from './launches.ts'
import { tideFeedStatus } from './tides.ts'
import { bedroomFanState, fanEntityIds, tvEntityIds, tvsState } from './tvs.ts'
import { rangeEntityIds, rangeState } from './range.ts'

const OK = '#4fd18b'
const GREY = '#8493a1'
const AMBER = '#f2c14e'
const DOT_TV = '#a7b4c2'

const cfg = HOME.connections
const skip = new Set([...cfg.cardPlatforms, ...cfg.hide])

/** "samsungtv" → "Samsungtv", "lg_thinq" → "Lg Thinq" (a name in HOME.connections.names wins) */
function niceName(platform: string): string {
  return cfg.names[platform] ?? platform.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ')
const PLAYER_ON = new Set(['on', 'playing', 'paused', 'idle', 'buffering'])

function haRow(platform: string, list: HAState[]): Connection {
  const id = `ha:${platform}`
  const name = niceName(platform)
  const live = list.filter((s) => s.state !== 'unavailable')
  if (!live.length) return { id, name, status: 'Offline', tone: 'idle', color: GREY }
  const player = list.find((s) => s.entity_id.startsWith('media_player.'))
  if (player) {
    if (player.state === 'unavailable') return { id, name, status: 'Unavailable', tone: 'idle', color: DOT_TV }
    const on = PLAYER_ON.has(player.state)
    return { id, name, status: title(player.state === 'idle' ? 'on' : player.state), tone: on ? 'ok' : 'idle', color: DOT_TV, player: on ? player.entity_id : undefined, muted: on ? player.attributes.is_volume_muted === true : undefined }
  }
  return { id, name, status: 'Live', tone: 'ok', color: '#9fb0c2' }
}

/** One row for both TVs: opens the TVs pop-up */
function tvsRow(): Connection {
  const tvs = tvsState()
  const on = tvs.filter((t) => t.state === 'on').length
  const offline = tvs.filter((t) => t.state === 'offline').length
  const status = on ? `${on} on` : offline === tvs.length ? 'Offline' : 'Off'
  return { id: 'tvs', name: 'TVs', status, tone: on ? 'ok' : offline === tvs.length ? 'warn' : 'idle', color: DOT_TV, opens: 'tvs' }
}

/** The GE range (1.36.0): opens the Range window */
function rangeRow(): Connection | null {
  const r = rangeState()
  if (!r) return null
  const oven = r.oven.on, top = !!r.cooktop?.on
  const status = !r.available ? 'Offline' : oven && top ? 'On' : oven ? 'Oven on' : top ? 'Cooktop on' : 'Off'
  return { id: 'range', name: r.name, status, tone: !r.available ? 'warn' : oven || top ? 'ok' : 'idle', color: '#e5484d', opens: 'range' }
}

/** The bedroom fan: opens its pop-up */
function fanRow(): Connection | null {
  const f = bedroomFanState()
  if (!f) return null
  const fanOn = !!f.fan?.on, lightOn = !!f.light?.on
  const up = !!(f.fan?.available || f.light?.available)
  const status = !up ? 'Offline' : fanOn && lightOn ? 'On' : fanOn ? 'Fan on' : lightOn ? 'Light on' : 'Off'
  return { id: 'fan', name: f.name, status, tone: !up ? 'warn' : fanOn || lightOn ? 'ok' : 'idle', color: '#35c2d6', opens: 'fan' }
}

function feedRow(id: string, name: string, color: string, s: { configured: boolean; lastOk: string | null; error: string | null }, app?: Connection['app']): Connection {
  if (!s.configured) return { id, name, status: 'No key', tone: 'warn', color }
  if (s.lastOk && !s.error) return { id, name, status: 'Live', tone: 'ok', color, app }
  return { id, name, status: s.lastOk ? 'Not updating' : 'Not reached', tone: 'warn', color, app }
}

export function connectionsState(): Connection[] {
  const rows: Connection[] = []
  if (ha.status === 'connected') {
    // The TVs, the bedroom fan (1.35.0) and the range (1.36.0) have rows of their own; an integration
    // left with nothing else (webOS, Google Cast with just the Frame, HubSpace, GE Home) isn't listed
    const own = new Set([...tvEntityIds(), ...fanEntityIds(), ...rangeEntityIds()])
    for (const [platform, all] of ha.byPlatform()) {
      if (skip.has(platform)) continue
      const list = all.filter((s) => !own.has(s.entity_id))
      // An integration that only offers update checks (e.g. the Marketplace's) isn't a connection
      if (all.every((s) => s.entity_id.startsWith('update.'))) continue
      if (!list.length || (list.length < all.length && !list.some((s) => /^(media_player|light|fan|switch|climate|cover|lock)\./.test(s.entity_id)))) continue
      rows.push(haRow(platform, list))
    }
    rows.push(tvsRow())
    const fan = fanRow()
    if (fan) rows.push(fan)
    const range = rangeRow()
    if (range) rows.push(range)
    rows.sort((a, b) => a.name.localeCompare(b.name))
  }
  const brief = HOME.statusBar.briefUrl
  const twilight = HOME.statusBar.twilightUrl
  rows.push(feedRow('feed:brief', 'The Brief', '#e8edf2', sportsFeedStatus(), brief ? { kind: 'brief', url: brief } : undefined))
  rows.push(feedRow('feed:twilight', 'Twilight', '#5b6fb5', launchFeedStatus(), twilight ? { kind: 'twilight', url: twilight } : undefined))
  const t = tideFeedStatus()
  rows.push({ id: 'feed:tides', name: 'Tides', status: t.ok ? 'Live' : 'Not reached', tone: t.ok ? 'ok' : 'warn', color: '#35c2d6' })
  return rows
}

const ACTIONS: Record<string, [string, Record<string, unknown>?]> = {
  off: ['turn_off'],
  'volume-down': ['volume_down'],
  'volume-up': ['volume_up'],
  mute: ['volume_mute', { is_volume_muted: true }],
  unmute: ['volume_mute', { is_volume_muted: false }],
}

/** A quick button on a "More connections" row: only media players those rows show */
export async function connectionsCommand(b: { player?: unknown; action?: unknown }) {
  const player = String(b.player ?? '')
  const action = ACTIONS[String(b.action ?? '')]
  if (!action) throw new Error('Unknown action')
  const platform = ha.platform(player)
  if (!player.startsWith('media_player.') || !platform || skip.has(platform)) throw new Error('That device isn’t in Connections')
  if (ha.states.get(player)?.state === 'unavailable') throw new Error(`${niceName(platform)} isn’t reachable right now`)
  await ha.callService('media_player', action[0], action[1] ?? {}, [player])
}
