// Builds everything the dashboard shows (one HomeState), from Home Assistant,
// Rachio and the weather — and keeps the weather and calendar fresh.
//
// Where each section comes from (shown on the cards):
//   live — real data
//   demo — sample data, only when Home Assistant isn't configured (testing in the Codespace)
//   off  — not connected yet: the card keeps its place but shows as a placeholder

import type { AlertItem, Category, HomeState, Tides, Weather } from '../src/types.ts'
import { buildMockState } from '../src/data/mockData.ts'
import { ha } from './ha.ts'
import { getWeather, weatherStatus } from './weather.ts'
import { getTides } from './tides.ts'
import { connectionsState } from './connections.ts'
import { dismissedChips } from './dismiss.ts'
import { bedroomFanState, tvsState } from './tvs.ts'
import { rangeState, rangeWhileDisconnected } from './range.ts'
import { latestRachio, rachioConfigured, rachioError, rachioNotice } from './rachio.ts'
import { scheduledQuickRuns } from './rachioScheduled.ts'
import { lightingState } from './lights.ts'
import { thermostats } from './climate.ts'
import { refreshFavorites, sonosState } from './sonos.ts'
import { calendarEvents, calendarError, calendarList, calendarRange, refreshCalendar } from './calendar.ts'
import { refreshSports, sportsEvents } from './sports.ts'
import { launchEvents, startLaunches } from './launches.ts'
import { teslaState } from './tesla.ts'
import { onTeslaMapChange } from './teslaMap.ts'
import { gcalStatus } from './gcal.ts'
import { env } from './env.ts'
import { chipCalendars, holidayState, screensaverState } from './settings.ts'
import { HOME } from '../src/config/home.ts'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * Which build of the screens this server serves (a hash of dist/index.html, which
 * names every script file). Open screens compare it and reload themselves after an
 * update, so a tablet never keeps showing the old screens on new data.
 */
const BUILD = (() => {
  try { return createHash('sha1').update(readFileSync(join(resolve(env('PANEL_DIST') ?? 'dist'), 'index.html'))).digest('hex').slice(0, 12) }
  catch { return 'dev' }
})()
import { vacuumState, vacuumAlerts } from './vacuum.ts'
import { scheduledCleans } from './vacuumScheduled.ts'
import { shoppingState, startShopping } from './shopping.ts'
import { camerasState, cameraAlerts, guardMode, stargazingUntil, startCameras, eufyBridgeUrl } from './cameras.ts'
import { cameraEventsVersion } from './cameraEvents.ts'

let weather: Weather | null = null
let tides: Tides | null = null

export function startBackgroundRefresh(changed: () => void) {
  onTeslaMapChange(changed)
  startShopping(changed)
  startCameras()
  // Motion chips come and go with time (3 minutes, 9 AM), not only when Home Assistant changes
  setInterval(changed, 30_000)
  const loadWeather = async () => {
    // getWeather logs each source's error. If both fail, keep the last forecast for up to 3 hours
    try { weather = await getWeather(); changed() } catch {
      if (weather && Date.now() - Date.parse(weather.updatedAt) > 3 * 3_600_000) weather = null
      changed()
    }
  }
  void loadWeather()
  setInterval(loadWeather, 10 * 60_000)
  // Tide predictions barely change: fetched every 6 hours (checked every 15 minutes in case NOAA was down)
  const loadTides = async () => {
    try { const t = await getTides(); if (t !== tides) { tides = t; changed() } } catch (e) { console.warn('[tides]', e instanceof Error ? e.message : e) }
  }
  void loadTides()
  setInterval(loadTides, 15 * 60_000)

  const loadSports = async () => { if (await refreshSports()) changed() }
  void loadSports()
  setInterval(loadSports, 15 * 60_000)

  startLaunches(changed)

  const loadCalendar = async () => { if (await refreshCalendar()) changed() }
  setInterval(loadCalendar, 5 * 60_000)
  // Sonos Favorites rarely change; read them on connect and every 10 minutes
  const loadFavorites = async () => { await refreshFavorites(); changed() }
  setInterval(loadFavorites, 10 * 60_000)
  // Load the calendar as soon as Home Assistant connects
  let wasConnected = false
  ha.onChange(() => {
    const now = ha.status === 'connected'
    if (now && !wasConnected) { void loadCalendar(); void loadFavorites() }
    wasConnected = now
  })
}

export function buildState(): HomeState {
  const demo = buildMockState()
  const sources: NonNullable<HomeState['sources']> = {}
  const haConfigured = ha.configured()
  const haUp = ha.status === 'connected'
  const alerts: AlertItem[] = []
  const alert = (category: Category, severity: AlertItem['severity'], deviceName: string, message: string, timestamp = new Date().toISOString()) =>
    alerts.push({ id: `${category}-${deviceName}-${message}`, category, severity, deviceName, message, timestamp })

  // A Home Assistant section: live when connected and found, demo when Home
  // Assistant isn't configured at all, otherwise a placeholder.
  function fromHa<T>(cat: Category, live: () => T | null, fallback: T): T {
    if (!haConfigured) { sources[cat] = 'demo'; return fallback }
    const value = haUp ? live() : null
    sources[cat] = value === null ? 'off' : 'live'
    return value ?? fallback
  }

  const lightsLive = fromHa('lights', () => {
    const l = lightingState()
    return l.lights.length ? l : null
  }, { lights: demo.lights, lighting: demo.lighting! })
  // Keep the setup notes even when no lights matched
  const lighting = sources.lights === 'live' ? lightsLive.lighting : haUp ? lightingState().lighting : demo.lighting

  const climate = fromHa('climate', () => { const t = thermostats(); return t.length ? t : null }, demo.thermostats)
  for (const t of sources.climate === 'live' ? climate : []) {
    if (ha.states.get(t.id)?.state === 'unavailable') alert('climate', 'warning', t.name, 'Thermostat is offline')
  }
  const sonos = fromHa('sonos', sonosState, demo.sonos)
  const calendar = fromHa('calendar', calendarEvents, demo.calendar)
  if (haUp && calendarError()) alert('calendar', 'warning', 'Calendar', calendarError()!)

  // Rachio runs on its own, outside Home Assistant
  let irrigationZones = demo.irrigationZones
  let irrigation = demo.irrigation
  const r = latestRachio()
  if (rachioConfigured() && r) {
    sources.irrigation = 'live'
    irrigationZones = r.zones
    irrigation = { ...r.summary, scheduled: scheduledQuickRuns(new Map(r.zones.map((z) => [z.id, z.name.trim()]))) }
    if (r.summary.lastSkipped) alert('irrigation', 'info', r.summary.lastSkipped.name, "Scheduled run didn't start (skipped)", r.summary.lastSkipped.at)
    if (r.zones.some((z) => z.rainDelay)) alert('irrigation', 'info', 'Rachio', 'Rain delay is on')
  } else {
    sources.irrigation = rachioConfigured() ? 'off' : 'demo'
  }
  if (rachioError()) alert('irrigation', 'warning', 'Rachio', rachioError()!)
  if (rachioNotice()) alert('irrigation', 'warning', 'Rachio', rachioNotice()!)

  sources.weather = weather ? 'live' : haConfigured ? 'off' : 'demo'

  const tesla = fromHa('vehicles', teslaState, demo.tesla ?? null)

  const vacuumRaw = fromHa('vacuum', vacuumState, demo.vacuum ?? null)
  const vacuum = vacuumRaw && sources.vacuum === 'live' ? { ...vacuumRaw, scheduled: scheduledCleans() } : vacuumRaw
  if (sources.vacuum === 'live' && vacuum) for (const a of vacuumAlerts(vacuum)) alert('vacuum', a.severity, vacuum.name, a.message)

  // The card itself says when Bring! isn't responding; not worth a status-bar chip
  const shopping = fromHa('list', shoppingState, demo.shopping ?? null)

  const cameras = fromHa('cameras', camerasState, demo.cameras)
  if (sources.cameras === 'live') alerts.push(...cameraAlerts(cameras))

  if (haConfigured && !haUp) alert('climate', 'critical', 'Home Assistant', 'Not answering, reconnecting')

  return {
    ...demo,
    thermostats: climate,
    lights: lightsLive.lights,
    lighting,
    sonos,
    tesla,
    vacuum,
    shopping,
    connections: haConfigured ? connectionsState() : demo.connections,
    dismissedChips: dismissedChips(),
    // Calendars whose events become chips (Settings → Calendar); null = calendars not live, use the default
    chipCalendars: sources.calendar === 'live' ? chipCalendars(calendarList(), HOME.statusBar.calendars) : null,
    tvs: haConfigured ? (haUp ? tvsState() : []) : demo.tvs,
    bedroomFan: haConfigured ? (haUp ? bedroomFanState() : null) : demo.bedroomFan,
    // Home Assistant down while the range was on: the chip keeps saying "last seen on"
    range: haConfigured ? (haUp ? rangeState() : rangeWhileDisconnected()) : demo.range,
    cameras,
    guardMode: sources.cameras === 'live' ? guardMode() : demo.guardMode,
    stargazingUntil: sources.cameras === 'live' ? stargazingUntil() : demo.stargazingUntil,
    eufyBridgeUrl: eufyBridgeUrl(),
    cameraEventsVersion: cameraEventsVersion(),
    calendar,
    calendars: sources.calendar === 'live' ? calendarList() : demo.calendars,
    calendarRange: sources.calendar === 'live' ? calendarRange() ?? undefined : demo.calendarRange,
    calendarWrite: gcalStatus(),
    mapsKey: env('GOOGLE_MAPS_KEY') ?? null,
    idle: screensaverState(),
    holidays: holidayState(),
    sports: haConfigured ? sportsEvents() : demo.sports,
    launches: haConfigured ? launchEvents() : demo.launches,
    irrigationZones,
    irrigation,
    // Sample weather only when testing without Home Assistant; a real setup says it's unavailable
    weather: weather ?? (haConfigured ? null : demo.weather),
    weatherStatus: weatherStatus(),
    tides,
    alerts: haConfigured ? alerts : demo.alerts,
    sources,
    homeAssistant: haConfigured ? (haUp ? 'connected' : 'connecting') : 'not-configured',
    build: BUILD,
  }
}
