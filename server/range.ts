// The GE Profile range (1.36.0): the Range window in the Connections menu and the red
// "on" chip that's always first in the status bar and can't be dismissed.
//
// Through the GE Home (SmartHQ) integration (platform ge_home). What Connor's range reports
// (tested Dec 4–5, 2026):
//   · Oven control (water_heater …_oven): mode list, target temperature, "Currently" (= raw temp).
//     Remote start and remote off both work (off takes effect almost immediately).
//   · Current State: "Off" · "Preheat" → "Bake" at the beep · "Keep Warm" …
//   · Cook Mode: "Bake (350°F)", "Keep Warm (170°F)", "Off".
//   · Display Temperature: what the range's own display shows while it's on (100 → 204 → 350),
//     stale after it turns off, 0 during Warm. Raw temperature overshoots after preheat (399).
//   · Cooktop Status: on/off only (no burners), within about a second.
//   · Elapsed Cook Time never counts (always 0h): Panel times the oven itself.
//
// Setting a mode: the integration reuses the current target temperature (350 when there is
// none). Setting a temperature reuses the current mode, or plain Bake if the oven is off. So
// Start sets the mode first, waits until Home Assistant shows it, then sets the temperature.

import type { RangeModeId, RangeState } from '../src/types.ts'
import { HOME } from '../src/config/home.ts'
import { ha, type HAState } from './ha.ts'

const CFG = HOME.range
const BAD = new Set(['unavailable', 'unknown'])
const num = (v: unknown): number | null => { const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN; return Number.isFinite(n) ? n : null }

interface Ids {
  oven: string
  currentState?: string
  cookMode?: string
  displayTemp?: string
  rawTemp?: string
  cookTimer?: string
  kitchenTimer?: string
  cooktop?: string
  remote?: string
  light?: string
  /** Every entity on the range's device (left out of the Connections menu's generic rows) */
  all: string[]
}

const SUFFIX: Record<Exclude<keyof Ids, 'oven' | 'all'>, RegExp> = {
  currentState: /^sensor\..*_current_state$/,
  cookMode: /^sensor\..*_cook_mode$/,
  displayTemp: /^sensor\..*_display_temperature$/,
  rawTemp: /^sensor\..*_raw_temperature$/,
  cookTimer: /^sensor\..*_cook_time_remaining$/,
  kitchenTimer: /^sensor\..*_kitchen_timer$/,
  cooktop: /^binary_sensor\..*_cooktop_status$/,
  remote: /^binary_sensor\..*_remote_enabled$/,
  light: /^select\..*_light$/,
}

/** The range's entities: its oven control, then everything else on the same device */
function findRange(): Ids | null {
  const fromPlatform = ha.entitiesOf(CFG.platform)
  const pool = fromPlatform.length ? fromPlatform : [...ha.states.values()].filter((s) => s.entity_id.includes(CFG.hint))
  const ovens = pool.filter((s) => /^water_heater\..*_oven$/.test(s.entity_id))
  const oven = ovens.find((s) => s.entity_id.includes(CFG.hint)) ?? ovens[0]
  if (!oven) return null
  const device = ha.deviceOf(oven.entity_id)
  const prefix = oven.entity_id.replace(/^water_heater\./, '').replace(/_oven$/, '')
  const mine = device ? ha.entitiesOnDevice(device) : pool.filter((s) => s.entity_id.split('.')[1].startsWith(prefix))
  const ids: Ids = { oven: oven.entity_id, all: mine.map((s) => s.entity_id) }
  if (!ids.all.includes(oven.entity_id)) ids.all.push(oven.entity_id)
  for (const [key, re] of Object.entries(SUFFIX) as [keyof typeof SUFFIX, RegExp][]) {
    const hits = mine.filter((s) => re.test(s.entity_id))
    // Single oven: prefer the one without upper_/lower_ in its name
    ids[key] = (hits.find((s) => !/_(upper|lower)_oven_/.test(s.entity_id)) ?? hits[0])?.entity_id
  }
  return ids
}

/** Entities the range's own row covers (not listed again under the integration's name) */
export function rangeEntityIds(): string[] { return findRange()?.all ?? [] }

const get = (id?: string): HAState | undefined => (id ? ha.states.get(id) : undefined)

/** A duration sensor in seconds (the integration reports hours, "h"; minutes/seconds also handled) */
function seconds(s?: HAState): number | null {
  if (!s || BAD.has(s.state)) return null
  const v = num(s.state)
  if (v === null || v <= 0) return null
  const unit = String(s.attributes.unit_of_measurement ?? 'h').toLowerCase()
  const k = unit.startsWith('h') ? 3600 : unit.startsWith('min') || unit === 'm' ? 60 : unit === 's' ? 1 : unit === 'd' ? 86400 : 3600
  return Math.round(v * k)
}

/** The five buttons, matched to the oven's own mode names */
function modeList(oven: HAState) {
  const list = Array.isArray(oven.attributes.operation_list) ? (oven.attributes.operation_list as unknown[]).filter((x): x is string => typeof x === 'string') : []
  return CFG.modes.map((m) => ({ ...m, op: list.find((o) => new RegExp(m.match, 'i').test(o.trim())) ?? null }))
}

/** Which button a mode name belongs to ("Keep Warm (170°F)" → warm, "Broil LO" → broil) */
function modeOf(name: string): RangeModeId | null {
  const n = name.replace(/\s*\(.*\)\s*$/, '').trim()
  if (/broil/i.test(n)) return 'broil'
  return (CFG.modes.find((m) => new RegExp(m.match, 'i').test(n))?.id as RangeModeId | undefined) ?? null
}

// ── Times Panel keeps: when the oven / cooktop turned on, and what was on when it went quiet ──
let ovenSince: number | null = null
let cooktopSince: number | null = null
let lastSeen: { at: number; oven: boolean; cooktop: boolean } | null = null
let lostSince: number | null = null

function lostState(): RangeState['lost'] {
  if (!lastSeen || (!lastSeen.oven && !lastSeen.cooktop)) return null
  const now = Date.now()
  if (lostSince === null) lostSince = now
  // A chip must never stay on forever when the stove is actually off (Connor, Dec 4)
  const oven = lastSeen.oven && now - lastSeen.at < CFG.lostOvenHours * 3_600_000
  const cooktop = lastSeen.cooktop && now - lastSeen.at < CFG.lostCooktopHours * 3_600_000
  if (!oven && !cooktop) return null
  return { since: new Date(lastSeen.at).toISOString(), oven, cooktop }
}

/** Home Assistant isn't connected: only the "last seen on" chip, if something was on */
export function rangeWhileDisconnected(): RangeState | null {
  const lost = lostState()
  if (!lost) return null
  return {
    name: CFG.name, room: CFG.room, available: false,
    oven: { on: false, preheating: false, label: 'Off', mode: null, setTemp: null, temp: null, since: null, cookTimer: null, kitchenTimer: null, remoteEnabled: false, minTemp: 170, maxTemp: 550, modes: CFG.modes.map((m) => ({ id: m.id as RangeModeId, label: m.label, available: false, fixed: m.fixed })) },
    light: null, cooktop: null, lost,
  }
}

export function rangeState(): RangeState | null {
  const ids = findRange()
  if (!ids) return null
  const oven = get(ids.oven)!
  const cur = get(ids.currentState)
  const cookMode = get(ids.cookMode)
  const cooktopS = get(ids.cooktop)
  const now = Date.now()

  // Reachable: the oven's own state (and Current State, if there is one) aren't unavailable
  const available = !BAD.has(oven.state) && !(cur && BAD.has(cur.state))
  const ovenState = cur?.state ?? oven.state
  const ovenOn = available && !/^off$/i.test(ovenState.trim())
  const cooktopKnown = !!cooktopS && !BAD.has(cooktopS.state)
  const cooktopOn = cooktopKnown && cooktopS!.state === 'on'

  if (available) {
    lastSeen = { at: now, oven: ovenOn, cooktop: cooktopKnown ? cooktopOn : (lastSeen?.cooktop ?? false) }
    lostSince = null
  }
  const lost = available ? null : lostState()

  // On-times. A first sighting uses Home Assistant's last change (good unless HA restarted mid-cook)
  if (ovenOn) { if (ovenSince === null) ovenSince = Date.parse(oven.last_changed) || now } else if (available) ovenSince = null
  if (cooktopOn) { if (cooktopSince === null) cooktopSince = Date.parse(cooktopS!.last_changed) || now } else if (cooktopKnown) cooktopSince = null

  const modes = modeList(oven)
  const modeName = (cookMode && !BAD.has(cookMode.state) && !/^off$/i.test(cookMode.state) ? cookMode.state : null)
    ?? (ovenOn ? (/^off$/i.test(oven.state) ? ovenState : oven.state) : 'Off')
  const mode = ovenOn ? modeOf(modeName) ?? modeOf(oven.state) : null
  const fixed = mode === 'warm' || mode === 'broil'
  const preheating = ovenOn && /preheat/i.test(ovenState)
  const label = !ovenOn ? 'Off' : mode ? CFG.modes.find((m) => m.id === mode)!.label : modeName.replace(/\s*\(.*\)\s*$/, '').trim()

  const target = num(oven.attributes.temperature)
  const fromCookMode = num(/\((\d+)\s*°?F?\)/i.exec(cookMode?.state ?? '')?.[1])
  const setTemp = ovenOn && !fixed ? (target && target > 0 ? target : fromCookMode) : null
  const display = num(get(ids.displayTemp)?.state)
  const real = num(oven.attributes.current_temperature) ?? num(get(ids.rawTemp)?.state)
  const temp = ovenOn && display !== null && display > 0 ? display : real

  const lightS = get(ids.light)
  const light = lightS && !BAD.has(lightS.state) ? { on: !/^off$/i.test(lightS.state) } : null

  return {
    name: CFG.name,
    room: CFG.room,
    available,
    oven: {
      on: ovenOn,
      preheating,
      label,
      mode,
      setTemp: setTemp !== null ? Math.round(setTemp) : null,
      temp: temp !== null ? Math.round(temp) : null,
      since: ovenOn && ovenSince ? new Date(ovenSince).toISOString() : null,
      cookTimer: seconds(get(ids.cookTimer)),
      kitchenTimer: seconds(get(ids.kitchenTimer)),
      remoteEnabled: get(ids.remote)?.state === 'on',
      minTemp: num(oven.attributes.min_temp) ?? 170,
      maxTemp: num(oven.attributes.max_temp) ?? 550,
      modes: modes.map((m) => ({ id: m.id as RangeModeId, label: m.label, available: !!m.op, fixed: m.fixed })),
    },
    light,
    cooktop: cooktopS ? { on: cooktopOn, since: cooktopOn && cooktopSince ? new Date(cooktopSince).toISOString() : null } : null,
    lost,
  }
}

/** Wait (up to `ms`) until Home Assistant shows the oven in `op` */
async function waitForMode(id: string, op: string, ms = 10_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (ha.states.get(id)?.state === op) return true
    await new Promise((r) => setTimeout(r, 300))
  }
  return false
}

/**
 * The Range window's oven controls. Only ever touches the range's oven control and its light.
 *   start {mode, temp}  · mode {mode} (while on) · temp {temp} (while on) · off · light {on}
 */
export async function rangeCommand(b: { action?: unknown; mode?: unknown; temp?: unknown; on?: unknown }) {
  const ids = findRange()
  if (!ids) throw new Error('The range isn’t in Home Assistant')
  const st = rangeState()
  if (!st || !st.available) throw new Error('The range isn’t reachable right now')
  const oven = ha.states.get(ids.oven)!
  const modes = modeList(oven)
  const pick = (m: unknown) => {
    const found = modes.find((x) => x.id === m)
    if (!found) throw new Error('Unknown mode')
    if (!found.op) throw new Error(`${found.label} isn’t offered by this oven`)
    return found
  }
  const clampTemp = (t: unknown) => {
    const n = Math.round(Number(t) / 5) * 5
    if (!Number.isFinite(n)) throw new Error('Bad temperature')
    return Math.max(st.oven.minTemp, Math.min(st.oven.maxTemp, n))
  }
  switch (b.action) {
    case 'off': {
      const off = (Array.isArray(oven.attributes.operation_list) ? (oven.attributes.operation_list as string[]) : []).find((o) => /^off$/i.test(o)) ?? 'Off'
      await ha.callService('water_heater', 'set_operation_mode', { operation_mode: off }, [ids.oven])
      return
    }
    case 'start': {
      if (st.oven.on) throw new Error('The oven is already on')
      if (!st.oven.remoteEnabled) throw new Error('Press Remote Enable on the range first')
      const m = pick(b.mode)
      await ha.callService('water_heater', 'set_operation_mode', { operation_mode: m.op }, [ids.oven])
      if (m.fixed) return
      const t = clampTemp(b.temp)
      // The mode goes in with 350 (or the last target); change it once Home Assistant shows the mode
      if (!(await waitForMode(ids.oven, m.op!))) throw new Error(`${m.label} started, but ${t}° wasn’t set: try +/− again`)
      if (num(ha.states.get(ids.oven)?.attributes.temperature) !== t) await ha.callService('water_heater', 'set_temperature', { temperature: t }, [ids.oven])
      return
    }
    case 'mode': {
      if (!st.oven.on) throw new Error('The oven is off')
      const m = pick(b.mode)
      await ha.callService('water_heater', 'set_operation_mode', { operation_mode: m.op }, [ids.oven])
      return
    }
    case 'temp': {
      if (!st.oven.on) throw new Error('The oven is off')
      if (st.oven.mode === 'warm' || st.oven.mode === 'broil') throw new Error(`${st.oven.label} has no temperature to set`)
      await ha.callService('water_heater', 'set_temperature', { temperature: clampTemp(b.temp) }, [ids.oven])
      return
    }
    case 'light': {
      if (!ids.light) throw new Error('This oven has no light control')
      const s = ha.states.get(ids.light)
      const options = Array.isArray(s?.attributes.options) ? (s!.attributes.options as unknown[]).filter((x): x is string => typeof x === 'string') : []
      const off = options.find((o) => /^off$/i.test(o)) ?? 'Off'
      const lit = options.filter((o) => !/^off$/i.test(o))
      const on = lit.find((o) => /^on$/i.test(o)) ?? lit.find((o) => /high|bright|full/i.test(o)) ?? lit[lit.length - 1]
      if (b.on === true && !on) throw new Error('The oven light has no On setting')
      await ha.callService('select', 'select_option', { option: b.on === true ? on : off }, [ids.light])
      return
    }
    default:
      throw new Error('Unknown action')
  }
}
