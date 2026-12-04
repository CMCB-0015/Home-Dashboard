// The TVs pop-up and the bedroom fan pop-up (1.35.0), both opened from the Connections menu.
//
// TVs: both TVs side by side with Power (turn OFF only: Home Assistant can't turn the LG
// on without Wake-on-LAN, and Connor wants off only for now), Volume −/+ and Mute.
// The Frame is in Home Assistant through Google Cast only, which says Unavailable when the
// TV is off, so Unavailable counts as "TV Off" for it (HOME.tvs[].unavailableIsOff).
//
// Bedroom fan: HubSpace fan + light by exact id. Commands go to exactly those two ids.

import type { BedroomFan, TvState } from '../src/types.ts'
import { HOME, matchName } from '../src/config/home.ts'
import { ha, type HAState } from './ha.ts'

const ON = new Set(['on', 'playing', 'paused', 'idle', 'buffering'])
const OFF = new Set(['off', 'standby'])

type TvCfg = (typeof HOME.tvs)[number]

/** The media player for one TV: first integration in its list with a matching player */
function findTv(cfg: TvCfg): { s?: HAState; reason?: string } {
  const players = ha.all('media_player')
  let reason = `No media player from ${cfg.platforms.join(' / ')} in Home Assistant`
  for (const platform of cfg.platforms) {
    const list = players.filter((p) => ha.platform(p.entity_id) === platform)
    if (!list.length) continue
    if (!cfg.match) {
      if (list.length === 1) return { s: list[0] }
      reason = `${list.length} ${platform} players; set a name to match in HOME.tvs`
      continue
    }
    const m = matchName(cfg.match, list.map((p) => ({ name: ha.name(p), p })))
    if (m.item) return { s: m.item.p }
    reason = `${platform}: ${m.reason}`
  }
  return { reason }
}

/** The media player ids the TVs pop-up uses (left out of their integrations' own rows) */
export function tvEntityIds(): string[] {
  return HOME.tvs.map((t) => findTv(t).s?.entity_id).filter((x): x is string => !!x)
}

function appName(s: HAState): string | null {
  const a = s.attributes
  const v = a.app_name ?? a.source
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

export function tvsState(): TvState[] {
  return HOME.tvs.map((cfg) => {
    const base = { id: cfg.id, room: cfg.room, name: cfg.name, image: cfg.image, ratio: cfg.ratio }
    const { s, reason } = findTv(cfg)
    if (!s) return { ...base, state: 'offline', reason }
    if (ON.has(s.state)) return { ...base, state: 'on', app: appName(s), muted: s.attributes.is_volume_muted === true }
    if (OFF.has(s.state)) return { ...base, state: 'off' }
    // unavailable / unknown
    return cfg.unavailableIsOff ? { ...base, state: 'off' } : { ...base, state: 'offline', reason: 'Home Assistant can’t reach it' }
  })
}

const TV_ACTIONS: Record<string, [string, Record<string, unknown>?]> = {
  off: ['turn_off'],
  'volume-down': ['volume_down'],
  'volume-up': ['volume_up'],
  mute: ['volume_mute', { is_volume_muted: true }],
  unmute: ['volume_mute', { is_volume_muted: false }],
}

/** Power (off), volume and mute for a configured TV; only while it's on */
export async function tvCommand(b: { tv?: unknown; action?: unknown }) {
  const cfg = HOME.tvs.find((t) => t.id === b.tv)
  if (!cfg) throw new Error('Unknown TV')
  const action = TV_ACTIONS[String(b.action ?? '')]
  if (!action) throw new Error('Unknown action')
  const { s } = findTv(cfg)
  if (!s) throw new Error(`${cfg.name} isn’t in Home Assistant`)
  if (!ON.has(s.state)) throw new Error(`${cfg.name} is off`)
  await ha.callService('media_player', action[0], action[1] ?? {}, [s.entity_id])
}

// ── Bedroom fan (HubSpace) ───────────────────────────────────────────────

const FAN = HOME.bedroomFan
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function fanEntityIds(): string[] { return [FAN.fan, FAN.light] }

export function bedroomFanState(): BedroomFan | null {
  const f = ha.states.get(FAN.fan)
  const l = ha.states.get(FAN.light)
  if (!f && !l) return null
  const light: BedroomFan['light'] = l ? {
    on: l.state === 'on',
    available: l.state !== 'unavailable',
    brightness: l.state === 'on' && num(l.attributes.brightness) !== null ? Math.max(1, Math.round((num(l.attributes.brightness) as number) / 2.55)) : 0,
    kelvin: num(l.attributes.color_temp_kelvin),
    minK: num(l.attributes.min_color_temp_kelvin),
    maxK: num(l.attributes.max_color_temp_kelvin),
  } : null
  const step = num(f?.attributes.percentage_step)
  const modes = Array.isArray(f?.attributes.preset_modes) ? (f!.attributes.preset_modes as unknown[]).filter((x): x is string => typeof x === 'string') : []
  const fan: BedroomFan['fan'] = f ? {
    on: f.state === 'on',
    available: f.state !== 'unavailable',
    percentage: num(f.attributes.percentage) ?? 0,
    speeds: step ? Math.max(1, Math.min(10, Math.round(100 / step))) : 3,
    // Comfort Breeze: whichever preset mode the fan offers with "breeze" in its name (none = row hidden)
    breeze: modes.find((m) => /breeze/i.test(m)) ?? null,
    preset: typeof f.attributes.preset_mode === 'string' ? f.attributes.preset_mode : null,
  } : null
  return { name: FAN.name, room: FAN.room, light, fan }
}

/** The fan pop-up's controls. Only ever touches the two configured ids. */
export async function fanCommand(b: { action?: unknown; on?: unknown; value?: unknown }) {
  const st = bedroomFanState()
  if (!st) throw new Error('The bedroom fan isn’t in Home Assistant')
  const on = b.on === true
  const value = Number(b.value)
  const needLight = () => { if (!st.light?.available) throw new Error('The fan light isn’t reachable right now') }
  const needFan = () => { if (!st.fan?.available) throw new Error('The fan isn’t reachable right now') }
  switch (b.action) {
    case 'all': {
      const jobs: Promise<unknown>[] = []
      if (st.fan?.available) jobs.push(ha.callService('fan', on ? 'turn_on' : 'turn_off', {}, [FAN.fan]))
      if (st.light?.available) jobs.push(ha.callService('light', on ? 'turn_on' : 'turn_off', {}, [FAN.light]))
      if (!jobs.length) throw new Error('The bedroom fan isn’t reachable right now')
      await Promise.all(jobs)
      return
    }
    case 'light':
      needLight()
      await ha.callService('light', on ? 'turn_on' : 'turn_off', {}, [FAN.light])
      return
    case 'brightness':
      needLight()
      if (!Number.isFinite(value)) throw new Error('Bad brightness')
      await ha.callService('light', 'turn_on', { brightness_pct: Math.max(1, Math.min(100, Math.round(value))) }, [FAN.light])
      return
    case 'kelvin': {
      needLight()
      if (!Number.isFinite(value)) throw new Error('Bad color temperature')
      const lo = st.light!.minK ?? 2000, hi = st.light!.maxK ?? 6500
      await ha.callService('light', 'turn_on', { color_temp_kelvin: Math.max(lo, Math.min(hi, Math.round(value))) }, [FAN.light])
      return
    }
    case 'fan':
      needFan()
      await ha.callService('fan', on ? 'turn_on' : 'turn_off', {}, [FAN.fan])
      return
    case 'speed': {
      needFan()
      const n = Math.round(value), speeds = st.fan!.speeds
      if (!(n >= 1 && n <= speeds)) throw new Error('Bad speed')
      await ha.callService('fan', 'set_percentage', { percentage: Math.round((n * 100) / speeds) }, [FAN.fan])
      return
    }
    case 'breeze': {
      needFan()
      const fan = st.fan!
      if (!fan.breeze) throw new Error('This fan has no Comfort Breeze')
      if (!fan.on) throw new Error('Turn the fan on first')
      if (on) await ha.callService('fan', 'set_preset_mode', { preset_mode: fan.breeze }, [FAN.fan])
      // Off: back to the steady speed it was on (setting a speed leaves the preset)
      else await ha.callService('fan', 'set_percentage', { percentage: fan.percentage || Math.round(100 / fan.speeds) }, [FAN.fan])
      return
    }
    default:
      throw new Error('Unknown action')
  }
}
