// Eufy cameras, through Home Assistant's eufy-sdk integration (+ the eufy-sdk bridge app).
//
// For each camera device the integration makes (all names come from the camera):
//   camera.<name>                 live video (Home Assistant's own WebRTC, see cameraLive.ts)
//   image.<name>_last_event       the latest motion picture
//   event.<name>_detection        what the AI saw last (person, pet, vehicle, motion…) and when
//   sensor.<name>_battery         battery %
//   sensor.<name>_solar_intensity how much sun the panel gets
//   switch.<name>_enabled         camera on/off (Stargazing turns Front Yard off)
//   button.<name>_refresh_last_event  asks the HomeBase for the newest recording (no camera wake)
//   binary_sensor.<name>_motion / _person  real-time, only when the HomeBase mode notifies (Away)
// and on the HomeBase:
//   alarm_control_panel.<name>    Security mode (Home / Away / …)
//
// NEVER write "Spotlight Enabled" (switch.<name>_spotlight_enabled): turning it off
// from Home Assistant broke the Front Yard light until it was reset (Nov 12, 2026).
// Panel doesn't look it up, and ha.callService refuses any spotlight entity.
//
// Entities are matched by pattern on the camera's own device, so renaming a
// camera in the Eufy app needs no change here. /api/setup-check → cameras
// shows what was found.

import type { AlertItem, Camera, GuardMode } from '../src/types.ts'
import { ha, type HAState } from './ha.ts'
import { cacheDelete, cacheGet, cacheSet } from './cache.ts'
import { env } from './env.ts'
import { stargazeLights, restoreStargazeLights, type StargazeLight } from './lights.ts'

const PLATFORM = 'eufy_sdk'
const TZ = env('TIMEZONE') ?? 'America/Los_Angeles'
/** Motion counts as "just now" for this long (status chip, card outline) */
const MOTION_NOW_MS = 3 * 60_000
/** Stargazing length; tapping again restarts it */
const STARGAZE_MS = 60 * 60_000
/** The camera Stargazing turns off; the others stay on (Connor, Nov 12: "only front yard, keep garage on") */
const STARGAZE_CAMERA = (env('STARGAZE_CAMERA') ?? 'Front Yard').toLowerCase()
/**
 * A camera only counts as offline after Home Assistant has called it unavailable this
 * long without a break. A HomeBase mode change can flag a camera "unavailable" for a
 * moment while it works fine (Nov 12, 2026). Change it in the app's Configuration tab
 * (camera_offline_minutes); 1 minute when not set.
 */
const OFFLINE_AFTER_MS = (() => {
  const m = Number(env('CAMERA_OFFLINE_MINUTES'))
  return (Number.isFinite(m) && m >= 0 ? m : 1) * 60_000
})()
/** How often Panel asks the HomeBase for each camera's newest recording */
const REFRESH_MS = 60_000

const FIND = {
  image: ['image', /_last_event$|last_event/],
  detection: ['event', /_detection$/],
  battery: ['sensor', /_battery$/],
  solar: ['sensor', /solar_intensity$|_solar$/],
  // The camera's own on/off: ends in "_enabled" but is never the spotlight one
  enabled: ['switch', /^switch\.(?!.*spotlight).*_enabled$/],
  refresh: ['button', /refresh_last_event$/],
  motion: ['binary_sensor', /_motion$/],
  person: ['binary_sensor', /_person$/],
} as const satisfies Record<string, readonly [string, RegExp]>
type Key = keyof typeof FIND

const usable = (s?: HAState) => !!s && s.state !== 'unavailable' && s.state !== 'unknown'
const num = (s?: HAState) => (usable(s) && Number.isFinite(Number(s!.state)) ? Number(s!.state) : null)

interface Found { camera: HAState; device: string | null; parts: Partial<Record<Key, HAState>> }

/** Every eufy-sdk camera with its entities, in a steady order (by name) */
function resolve(): Found[] {
  const all = ha.entitiesOf(PLATFORM)
  return all
    .filter((s) => s.entity_id.startsWith('camera.') && !/_view_\d+$/.test(s.entity_id))
    .map((camera) => {
      const device = ha.deviceOf(camera.entity_id)
      const mine = device ? ha.entitiesOf(PLATFORM, device) : []
      const parts: Partial<Record<Key, HAState>> = {}
      for (const [key, [domain, re]] of Object.entries(FIND) as [Key, readonly [string, RegExp]][]) {
        const hits = mine.filter((s) => s.entity_id.startsWith(domain + '.') && re.test(s.entity_id))
          .sort((a, b) => a.entity_id.length - b.entity_id.length)
        // The battery sensor can also be found by its device class
        const hit = hits[0] ?? (key === 'battery' ? mine.find((s) => s.entity_id.startsWith('sensor.') && s.attributes.device_class === 'battery') : undefined)
        if (hit) parts[key] = hit
      }
      return { camera, device, parts }
    })
    .sort((a, b) => ha.name(a.camera).localeCompare(ha.name(b.camera)))
}

function homeBase(): HAState | null {
  return ha.entitiesOf(PLATFORM).find((s) => s.entity_id.startsWith('alarm_control_panel.')) ?? null
}

// ── What the AI saw ───────────────────────────────────────────────────────
const EVENT_LABEL: Record<string, Camera['lastEvent']> = {
  person: 'Person', stranger: 'Person', pet: 'Pet', dog: 'Pet', vehicle: 'Vehicle', motion: 'Motion',
  package_delivered: 'Package', package_taken: 'Package', package_stranded: 'Package', sound: 'Sound', crying: 'Sound',
}

/**
 * Motion = a new "Last event" picture (the picture only changes when the camera
 * recorded something), or a Detection event when the camera sends those (they add
 * the type: Person, Pet…). Your cameras don't send Detection events to Home Assistant
 * (Nov 9, 2026), so the picture is what counts.
 *
 * Not motion: the picture's access token being renewed (changes last_updated only;
 * the bug in 1.15.0), and the picture being re-stamped when Home Assistant or the
 * integration restarts (it was unavailable/unknown in between, or Panel only just
 * connected). Then the new picture becomes the baseline without a motion time.
 */
interface PicSeen { pic: string; at: string | null }
const PIC_KEY = 'camera-picture-motion'
let pics: Record<string, PicSeen> = {}
const picGap = new Set<string>()   // pictures (image entities) that went unavailable since last seen
// Watch every change: an integration reload makes the picture unavailable for well under a second
ha.onStateChange((id, st) => { if (id.startsWith('image.') && (!st || !usable(st) || Number.isNaN(Date.parse(st.state)))) picGap.add(id) })
/**
 * A Home/Away switch makes the bridge swap which copy of the latest picture it serves
 * (the small thumbnail from an Away alert vs the HomeBase's full cover of the same
 * event). Home Assistant stamps that as a new picture, but it isn't motion
 * (Nov 13, 2026: "motion just now" on the hour-old picture). Picture changes this soon
 * after a mode change are taken as the new baseline, without a motion time.
 */
const MODE_SWITCH_GRACE_MS = 3 * 60_000
/** A pushed alert (Away mode) this long before a new picture is the same motion: its time and label win */
const PUSH_EXPLAINS_PICTURE_MS = 10 * 60_000
let modeChangedAt = 0
const lastMode = new Map<string, string>()
ha.onStateChange((id, st) => {
  if (!id.startsWith('alarm_control_panel.') || !st || !usable(st)) return
  // Only a real mode change (not an attribute update)
  if (lastMode.has(id) && lastMode.get(id) !== st.state) modeChangedAt = Date.now()
  lastMode.set(id, st.state)
})
let picsLoaded = false
void cacheGet<Record<string, PicSeen>>(PIC_KEY).then((v) => { if (v) pics = { ...v, ...pics }; picsLoaded = true })

function pictureMotion(f: Found): string | null {
  const cam = f.camera.entity_id
  const img = f.parts.image
  if (!img || !usable(img) || Number.isNaN(Date.parse(img.state))) { if (img) picGap.add(img.entity_id); return pics[cam]?.at ?? null }
  if (!picsLoaded) return pics[cam]?.at ?? null
  const prev = pics[cam]
  if (!prev || prev.pic !== img.state) {
    const restart = !prev || picGap.has(img.entity_id) || Date.now() - ha.connectedAt < 120_000
      || Date.now() - modeChangedAt < MODE_SWITCH_GRACE_MS
    pics[cam] = { pic: img.state, at: restart ? prev?.at ?? null : new Date(img.state).toISOString() }
    picGap.delete(img.entity_id)
    void cacheSet(PIC_KEY, pics)
  }
  return pics[cam].at
}

/**
 * Real-time signals (Away mode; the HomeBase sends nothing in Home mode): the
 * Motion / Person sensors turning on. Remembered here because they turn off again
 * after a few seconds.
 */
type Det = { at: string; label: NonNullable<Camera['lastEvent']> }
const sensorHits = new Map<string, Det>()
ha.onStateChange((id, st) => {
  if (!st || st.state !== 'on' || !id.startsWith('binary_sensor.')) return
  if (/_person$/.test(id)) sensorHits.set(id, { at: new Date().toISOString(), label: 'Person' })
  else if (/_motion$/.test(id)) sensorHits.set(id, { at: new Date().toISOString(), label: 'Motion' })
})

/** The newest typed signal (Detection event or Away push); at the same moment a Person beats plain Motion */
function typedDetection(f: Found): Det | null {
  const typed: Det[] = []
  const ev = f.parts.detection
  if (ev && usable(ev) && !Number.isNaN(Date.parse(ev.state))) typed.push({ at: new Date(ev.state).toISOString(), label: EVENT_LABEL[String(ev.attributes.event_type)] ?? 'Motion' })
  for (const s of [f.parts.person, f.parts.motion]) {
    const hit = s && sensorHits.get(s.entity_id)
    if (hit) typed.push(hit)
  }
  const rank = (d: Det) => Date.parse(d.at) + (d.label === 'Motion' ? 0 : 5_000)
  return typed.sort((a, b) => rank(b) - rank(a))[0] ?? null
}

function lastDetection(f: Found): Det | null {
  const det = typedDetection(f)
  const pic = pictureMotion(f)
  // The picture lands after the push, sometimes twice (the alert's thumbnail, then the
  // HomeBase's full cover a few minutes later): a push shortly before it is the same
  // motion, with its exact time and type
  if (det && (!pic || Date.parse(det.at) >= Date.parse(pic) - PUSH_EXPLAINS_PICTURE_MS)) return det
  return pic ? { at: pic, label: 'Motion' } : null
}

/** When the picture itself last changed (the image entity's state), not when its token was renewed */
function pictureVersion(img: HAState): string {
  return !Number.isNaN(Date.parse(img.state)) ? img.state : img.last_changed
}

// ── For the event history (cameraEvents.ts) ───────────────────────────────
/** Each camera with what the history needs: its picture entity and its device's serials */
export function cameraList(): { id: string; name: string; image: string | null; serials: string[] }[] {
  return resolve().map((f) => ({ id: f.camera.entity_id, name: ha.name(f.camera), image: f.parts.image?.entity_id ?? null, serials: ha.deviceIds(f.device) }))
}

/** What an Away push said about motion around this time (Pet, Vehicle, Person…), if one did */
export function pushLabelNear(cameraId: string, atMs: number): string | null {
  const f = resolve().find((x) => x.camera.entity_id === cameraId)
  const det = f ? typedDetection(f) : null
  return det && det.label !== 'Motion' && Math.abs(Date.parse(det.at) - atMs) <= PUSH_EXPLAINS_PICTURE_MS ? det.label : null
}

/**
 * A new "Last event" picture that is real motion, as it arrives (screens open or not). Not motion,
 * as for the dashboard (pictureMotion above): the first picture Panel sees, a picture that comes back
 * after being unavailable (a reload re-stamps it), the minutes after Home Assistant reconnects, and the
 * copy swap a Home/Away change causes.
 */
type PictureListener = (cameraId: string, image: HAState) => void
const pictureListeners = new Set<PictureListener>()
export function onCameraPicture(fn: PictureListener) { pictureListeners.add(fn) }
const imageSeen = new Map<string, { pic: string; gap: boolean }>()
ha.onStateChange((id, st) => {
  if (!id.startsWith('image.') || ha.platform(id) !== PLATFORM) return
  const seen = imageSeen.get(id)
  if (!st || !usable(st) || Number.isNaN(Date.parse(st.state))) { if (seen) seen.gap = true; return }
  if (seen && seen.pic === st.state) return
  const motion = !!seen && !seen.gap && Date.now() - ha.connectedAt >= 120_000 && Date.now() - modeChangedAt >= MODE_SWITCH_GRACE_MS
  imageSeen.set(id, { pic: st.state, gap: false })
  if (!motion) return
  const cam = resolve().find((f) => f.parts.image?.entity_id === id)
  if (cam) for (const fn of pictureListeners) { try { fn(cam.camera.entity_id, st) } catch (e) { console.warn('[cameras] picture listener failed:', e) } }
})
// Pictures already there when Panel connects are the baseline (once per connection)
let baselineAt = 0
ha.onChange(() => {
  if (ha.status !== 'connected' || baselineAt === ha.connectedAt) return
  baselineAt = ha.connectedAt
  for (const s of ha.entitiesOf(PLATFORM)) {
    if (s.entity_id.startsWith('image.') && !imageSeen.has(s.entity_id) && usable(s) && !Number.isNaN(Date.parse(s.state))) imageSeen.set(s.entity_id, { pic: s.state, gap: false })
  }
})

// ── Local time (overnight motion) ─────────────────────────────────────────
export function localParts(ms: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), mi: Number(p.minute) }
}
/** A local wall-clock time in TZ → epoch ms */
export function zoned(y: number, m: number, d: number, h: number, mi: number): number {
  const guess = Date.UTC(y, m - 1, d, h, mi)
  const p = localParts(guess)
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi)
  return guess - (asUtc - guess)
}
const clock = (ms: number) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(ms))

/** Overnight = 10 PM–6 AM. Returns when its chip goes away (9 AM that morning), or null if not overnight. */
function overnightUntil(atMs: number): number | null {
  const p = localParts(atMs)
  if (p.h >= 6 && p.h < 22) return null
  // After 10 PM → 9 AM the next day; after midnight → 9 AM the same day
  const day = p.h >= 22 ? new Date(Date.UTC(p.y, p.m - 1, p.d + 1)) : new Date(Date.UTC(p.y, p.m - 1, p.d))
  return zoned(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), 9, 0)
}

/** "Pet detected at 2:43 AM", plus " last night" once it's morning (6–9 AM) */
export function nightText(n: { at: string; label: string }, now = Date.now()): string {
  const h = localParts(now).h
  return `${n.label} detected at ${clock(Date.parse(n.at))}${h >= 6 && h < 22 ? ' last night' : ''}`
}
export { overnightUntil }

/** Latest overnight event per camera, kept until 9 AM even if newer daytime motion replaces it in Home Assistant */
type Night = { at: string; label: string; until: number }
let night: Record<string, Night> = {}
let nightLoaded = false
// 'camera-night-v2': the 1.15.0 list held fake events (see lastDetection), so it's dropped
const NIGHT_KEY = 'camera-night-v2'
void cacheDelete('camera-night')
void cacheGet<Record<string, Night>>(NIGHT_KEY).then((v) => { if (v) night = { ...v, ...night }; nightLoaded = true })

function rememberNight(name: string, d: { at: string; label: string }) {
  const at = Date.parse(d.at)
  const until = overnightUntil(at)
  if (!until || Date.now() >= until) return
  const prev = night[name]
  if (prev && Date.parse(prev.at) >= at) return
  night[name] = { at: d.at, label: d.label, until }
  if (nightLoaded) void cacheSet(NIGHT_KEY, night)
}

// ── Offline only when it lasts ────────────────────────────────────────────
/** When each camera became unavailable (cleared when it's back) */
const unavailableSince = new Map<string, number>()
ha.onStateChange((id, st) => {
  if (!id.startsWith('camera.')) return
  if (!st || st.state === 'unavailable') { if (!unavailableSince.has(id)) unavailableSince.set(id, Date.now()) }
  else unavailableSince.delete(id)
})
function isOffline(cam: HAState): boolean {
  if (cam.state !== 'unavailable') { unavailableSince.delete(cam.entity_id); return false }
  // Unavailable when Panel started: count from Home Assistant's own change time
  if (!unavailableSince.has(cam.entity_id)) unavailableSince.set(cam.entity_id, Date.parse(cam.last_changed) || Date.now())
  return Date.now() - unavailableSince.get(cam.entity_id)! >= OFFLINE_AFTER_MS
}
/** The last good picture per camera, kept while the camera is briefly unavailable */
const lastPicture = new Map<string, string>()

// ── State for the dashboard ───────────────────────────────────────────────
export function camerasState(): Camera[] | null {
  const found = resolve()
  if (!found.length) return null
  return found.map((f) => {
    const name = ha.name(f.camera)
    const det = lastDetection(f)
    if (det) rememberNight(name, det)
    const img = f.parts.image
    const pic = img && usable(img) && typeof img.attributes.entity_picture === 'string' ? img.attributes.entity_picture as string : null
    // Through Panel's /api/ha-image (Home Assistant needs a login); ?v= changes with each new picture
    if (pic) lastPicture.set(f.camera.entity_id, `/api/ha-image?p=${encodeURIComponent(pic)}&v=${encodeURIComponent(pictureVersion(img!))}`)
    return {
      id: f.camera.entity_id,
      name,
      status: isOffline(f.camera) ? 'offline' : 'online',
      lastMotionAt: det?.at ?? null,
      lastEvent: det?.label ?? null,
      snapshotUrl: lastPicture.get(f.camera.entity_id) ?? null,
      liveUrl: null,
      battery: num(f.parts.battery),
      solar: num(f.parts.solar),
      off: f.parts.enabled?.state === 'off',
    } satisfies Camera
  })
}

export function guardMode(): GuardMode {
  const s = homeBase()?.state
  return s === 'armed_home' ? 'home' : s === 'armed_away' ? 'away' : 'other'
}

/** Status-bar chips: motion in the last 3 minutes, and overnight motion until 9 AM */
export function cameraAlerts(cams: Camera[]): AlertItem[] {
  const out: AlertItem[] = []
  const now = Date.now()
  for (const c of cams) {
    const at = c.lastMotionAt ? Date.parse(c.lastMotionAt) : NaN
    if (now - at < MOTION_NOW_MS) {
      out.push({ id: `cam-now-${c.id}`, category: 'cameras', severity: 'info', message: c.lastEvent ?? 'Motion', deviceName: c.name, timestamp: c.lastMotionAt! })
      continue
    }
    const n = night[c.name]
    if (n && now < n.until) out.push({ id: `cam-night-${c.id}`, category: 'cameras', severity: 'info', message: nightText(n, now), deviceName: c.name, timestamp: n.at })
    // A camera switched off (Stargazing, or in the Eufy app) isn't a problem to flag
    if (c.off) continue
    if (c.status === 'offline') out.push({ id: `cam-off-${c.id}`, category: 'cameras', severity: 'warning', message: 'Camera is offline', deviceName: c.name, timestamp: new Date().toISOString() })
    else if (c.battery !== null && c.battery <= 20) out.push({ id: `cam-batt-${c.id}`, category: 'cameras', severity: 'warning', message: `Battery ${c.battery}%`, deviceName: c.name, timestamp: new Date().toISOString() })
  }
  if (bridgeStuck()) {
    out.push({ id: 'cam-bridge-stuck', category: 'cameras', severity: 'warning', deviceName: 'Cameras', message: 'Eufy bridge not answering, tap to restart it', timestamp: new Date(bridgeStuckSince!).toISOString(), link: eufyBridgeUrl() })
  }
  if (cameraRestore.length && !stargaze) {
    out.push({ id: 'cam-stargaze-restore', category: 'cameras', severity: 'warning', deviceName: 'Stargazing over', message: `${cameraRestore.map((id) => ha.name(ha.states.get(id) ?? { entity_id: id, state: '', attributes: {} } as HAState).replace(/ Enabled$/, '')).join(' and ')} camera not back on yet (Eufy bridge not answering), retrying`, timestamp: new Date().toISOString(), link: bridgeStuck() ? eufyBridgeUrl() : undefined })
  }
  if (stargaze?.cameraPending && stargaze.until > now) {
    out.push({ id: 'cam-stargaze-camera', category: 'cameras', severity: 'warning', deviceName: 'Stargazing on', message: `${stargaze.cameraName ?? 'Front Yard'} camera didn't turn off yet (Eufy bridge not answering), retrying`, timestamp: new Date().toISOString(), link: bridgeStuck() ? eufyBridgeUrl() : undefined })
  }
  // Clean up expired overnight events
  let dropped = false
  for (const [k, v] of Object.entries(night)) if (now >= v.until) { delete night[k]; dropped = true }
  if (dropped) void cacheSet(NIGHT_KEY, night)
  return out
}

// ── Once a minute: ask the HomeBase for each camera's newest recording ───
// Pressing "Refresh last event" makes the bridge query the HomeBase's recording list
// (local, no camera wake, no battery). Only a camera that recorded something new
// gets a new picture, and that new picture is the motion (pictureMotion above).
//
// Stuck-bridge check (1.33.0). 1.32.0 timed the refresh above, but on Connor's HomeBase a
// healthy lookup of both cameras often runs past the bridge's 10 s answer limit, so slow
// answers meant nothing (false "Pictures stuck" chip, Dec 1). The bridge reports nothing
// about its HomeBase link either. The one clear sign: a camera command (Stargazing's
// camera off/on, Home/Away) that gets no answer at all. A healthy bridge answers those in
// 2–3 s; Home Assistant gives up at 15 s. Then Panel shows a chip linking to the bridge's
// page in Home Assistant (Restart). The Cameras page always has that link too.
/** The chip clears by itself after this long without another unanswered command */
const STUCK_CHIP_MS = 30 * 60_000
let bridgeStuckSince: number | null = null
let bridgeStuckLast = 0
function noteBridgeAnswer(ok: boolean) {
  const was = !!bridgeStuckSince
  if (ok) {
    if (was) console.log('[cameras] eufy bridge answering again')
    bridgeStuckSince = null
  } else {
    bridgeStuckLast = Date.now()
    if (!was) {
      bridgeStuckSince = bridgeStuckLast
      console.warn('[cameras] eufy bridge gave no answer to a camera command — restart the eufy-sdk bridge app')
    }
  }
  if (was !== !!bridgeStuckSince) ha.notify()
}
function bridgeStuck(): boolean {
  if (bridgeStuckSince && Date.now() - bridgeStuckLast > STUCK_CHIP_MS) bridgeStuckSince = null
  return !!bridgeStuckSince
}
const timedOut = (e: unknown) => e instanceof Error && /took too long/i.test(e.message)
/** A camera/HomeBase command through Home Assistant; no answer = the bridge is stuck */
async function eufyCommand(domain: string, service: string, ids: string[]) {
  try {
    await ha.callService(domain, service, {}, ids)
    noteBridgeAnswer(true)
  } catch (e) {
    if (timedOut(e)) noteBridgeAnswer(false)
    throw e
  }
}

let refreshing = false
async function refreshPictures() {
  if (refreshing || ha.status !== 'connected') return
  const buttons = resolve().filter((f) => !(f.parts.enabled?.state === 'off')).map((f) => f.parts.refresh).filter((b): b is HAState => !!b && b.state !== 'unavailable').map((b) => b.entity_id)
  if (!buttons.length) return
  refreshing = true
  try { await ha.callService('button', 'press', {}, buttons) }
  catch (e) { console.warn('[cameras] refresh last event failed:', e instanceof Error ? e.message : e) }
  finally { refreshing = false }
}

/** The eufy-sdk bridge app's page in Home Assistant (Restart is there) */
export function eufyBridgeUrl(): string {
  // Connor's address (Dec 1): http://<Lenovo>/config/app/b0e7d1ed_eufy_sdk_bridge/info, no port.
  // A path is completed with the host Panel is opened from. Setting eufy_bridge_url overrides it.
  return env('EUFY_BRIDGE_URL')?.trim() || '/config/app/b0e7d1ed_eufy_sdk_bridge/info'
}

// ── Stargazing: the Front Yard camera off for an hour ─────────────────────
// Off = no motion light at all (and no Front Yard recording; Connor is out there).
// The Garage stays on. Uses the camera's "Enabled" switch, never Spotlight Enabled.
// 1.29.0: also the front lights (Front Door off, Garage 60%, Front Yard Landscape off), put back at the end.
interface Stargaze {
  until: number; switches: string[]; lights?: StargazeLight[]
  /** 1.32.0: the camera's switch-off hasn't gone through yet (retried every 30 s during the hour) */
  cameraPending?: string | null
  cameraName?: string
}
let stargaze: Stargaze | null = null
let stargazeTimer: NodeJS.Timeout | null = null
/** Only camera on/off switches may be restored (a 1.18/1.19 Stargazing hour saved Spotlight switches) */
const safeSwitches = (list: string[]) => list.filter((id) => /^switch\..*_enabled$/.test(id) && !/spotlight/i.test(id))

export function stargazingUntil(): string | null {
  return stargaze && stargaze.until > Date.now() ? new Date(stargaze.until).toISOString() : null
}

function schedule() {
  if (stargazeTimer) clearTimeout(stargazeTimer)
  stargazeTimer = null
  if (!stargaze) return
  stargazeTimer = setTimeout(() => { void endStargazing() }, Math.max(1000, stargaze.until - Date.now()))
}

async function endStargazing(): Promise<void> {
  const s = stargaze
  if (!s) return
  if (ha.status !== 'connected') {
    // Try again in a minute; the lights and camera must come back
    stargazeTimer = setTimeout(() => { void endStargazing() }, 60_000)
    return
  }
  try {
    // Lights first: a stuck eufy bridge mustn't keep the front lights down
    // (only if nothing else changed them during the hour; safe to repeat on a retry)
    if (s.lights?.length) await restoreStargazeLights(s.lights)
  } catch (e) {
    console.warn('[stargazing] could not put the lights back, retrying in a minute:', e instanceof Error ? e.message : e)
    stargazeTimer = setTimeout(() => { void endStargazing() }, 60_000)
    return
  }
  // The hour is over on screen now; the camera comes back on in the background (1.32.0)
  cameraRestore = [...new Set([...cameraRestore, ...safeSwitches(s.switches)])]
  stargaze = null
  if (stargazeTimer) clearTimeout(stargazeTimer)
  stargazeTimer = null
  await cacheSet('camera-stargazing', null)
  await cacheSet(RESTORE_KEY, cameraRestore)
  ha.notify()
  void restoreCameras()
}

/** Camera switches Stargazing still has to turn back on (kept if the bridge is stuck at the end) */
const RESTORE_KEY = 'camera-stargazing-restore'
let cameraRestore: string[] = []
let restoring = false
async function restoreCameras() {
  if (!cameraRestore.length || restoring || ha.status !== 'connected') return
  restoring = true
  try {
    await eufyCommand('switch', 'turn_on', cameraRestore)
    cameraRestore = []
    await cacheSet(RESTORE_KEY, [])
    ha.notify()
  } catch (e) {
    console.warn('[stargazing] could not turn the camera back on, retrying in 30 s:', e instanceof Error ? e.message : e)
  } finally { restoring = false }
}

export function startCameras() {
  // Pick up a Stargazing hour that was running when the app restarted
  void cacheGet<Stargaze>('camera-stargazing').then((s) => {
    if (s && !stargaze) { stargaze = { ...s, switches: safeSwitches(s.switches ?? []), lights: s.lights ?? [] }; schedule() }
  })
  setInterval(() => { void refreshPictures() }, REFRESH_MS)
  void cacheGet<string[]>(RESTORE_KEY).then((l) => { if (l?.length) cameraRestore = [...new Set([...cameraRestore, ...safeSwitches(l)])] })
  setInterval(() => { void retryCameraOff(); void restoreCameras() }, 30_000)
}

/** Turn the Stargazing camera off; on failure the hour carries on and this runs again in 30 s */
let cameraTrying = false
async function retryCameraOff() {
  const s = stargaze
  if (!s?.cameraPending || cameraTrying || s.until <= Date.now() || ha.status !== 'connected') return
  const id = s.cameraPending
  if (ha.states.get(id)?.state === 'off') { s.cameraPending = null; await cacheSet('camera-stargazing', s); ha.notify(); return }
  cameraTrying = true
  try {
    await eufyCommand('switch', 'turn_off', [id])
    if (stargaze === s) { s.cameraPending = null; await cacheSet('camera-stargazing', s); ha.notify() }
  } catch (e) {
    console.warn('[stargazing] camera off failed, retrying in 30 s:', e instanceof Error ? e.message : e)
  } finally { cameraTrying = false }
}

function stargazeCamera(): Found | undefined {
  const all = resolve()
  return all.find((f) => ha.name(f.camera).toLowerCase() === STARGAZE_CAMERA)
    ?? all.find((f) => ha.name(f.camera).toLowerCase().includes(STARGAZE_CAMERA.split(' ')[0]))
}

export async function camerasCommand(b: { action?: string; mode?: string; minutes?: number }) {
  if (b.action === 'guard-mode') {
    const panel = homeBase()
    if (!panel) throw new Error('No HomeBase found in Home Assistant')
    const service = b.mode === 'away' ? 'alarm_arm_away' : b.mode === 'home' ? 'alarm_arm_home' : null
    if (!service) throw new Error('Unknown mode')
    await eufyCommand('alarm_control_panel', service, [panel.entity_id])
    return
  }
  if (b.action === 'stargazing') {
    const minutes = Number(b.minutes)
    if (!minutes) { await endStargazing(); return }
    // 1.32.0 order: start the hour and set the lights first, the camera last. A stuck eufy
    // bridge (Nov 29: launch night) used to fail the camera step and stop everything.
    const cam = stargazeCamera()
    const sw = cam?.parts.enabled && usable(cam.parts.enabled) ? cam.parts.enabled : null
    const camOn = sw?.state === 'on'
    // Front lights: a restart tap only sets lights not already handled this hour (keeps their saved "before")
    const before = stargaze?.lights ?? []
    const { changed, failed } = await stargazeLights(before.map((l) => l.id))
    // Only turn back on what Stargazing turned off; tapping again keeps the original list
    // A camera still waiting to come back on from the last hour is wanted off again
    const pendingBack = sw && cameraRestore.includes(sw.entity_id)
    if (pendingBack) { cameraRestore = cameraRestore.filter((id) => id !== sw!.entity_id); await cacheSet(RESTORE_KEY, cameraRestore) }
    const switches = safeSwitches([...new Set([...(stargaze?.switches ?? []), ...(camOn || pendingBack ? [sw!.entity_id] : [])])])
    stargaze = {
      until: Date.now() + Math.min(minutes * 60_000, STARGAZE_MS),
      switches, lights: [...before, ...changed],
      cameraPending: camOn ? sw!.entity_id : stargaze?.cameraPending ?? null,
      cameraName: cam ? ha.name(cam.camera) : undefined,
    }
    await cacheSet('camera-stargazing', stargaze)
    schedule()
    ha.notify()
    // Not awaited: a stuck bridge takes 15 s to fail, and the hour and lights are already set
    if (camOn) void retryCameraOff()
    const problems = [...failed, ...(sw ? [] : [`the ${STARGAZE_CAMERA} camera (not found)`])]
    if (problems.length) throw new Error(`Stargazing is on, but ${problems.join(' and ')} didn't change`)
    return
  }
  throw new Error('Unknown camera command')
}

/** For /api/setup-check */
export function cameraNotes() {
  const found = resolve()
  const notes: string[] = []
  if (!found.length) notes.push('No eufy-sdk cameras found. Check the eufy-sdk integration in Settings → Devices & services.')
  for (const f of found) {
    for (const key of Object.keys(FIND) as Key[]) if (!f.parts[key]) notes.push(`${ha.name(f.camera)}: no ${key} entity found (it may be disabled in Home Assistant)`)
  }
  if (!homeBase()) notes.push('No HomeBase Security mode found (Home / Away)')
  return {
    cameras: found.map((f) => ({
      camera: f.camera.entity_id, name: ha.name(f.camera), state: f.camera.state,
      ...Object.fromEntries((Object.keys(FIND) as Key[]).map((k) => [k, f.parts[k] ? `${f.parts[k]!.entity_id} = ${f.parts[k]!.state}` : null])),
    })),
    homeBase: homeBase() ? `${homeBase()!.entity_id} = ${homeBase()!.state}` : null,
    stargazingUntil: stargazingUntil(),
    stargazingCamera: stargazeCamera() ? ha.name(stargazeCamera()!.camera) : null,
    recentPushes: Object.fromEntries(sensorHits),
    overnight: night,
    notes,
  }
}
