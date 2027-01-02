// Panel's server. Runs on the Lenovo as a Home Assistant app.
//
// - Serves the dashboard pages (the built React app in dist/)
// - Answers the dashboard's /api/... requests
// - Streams live updates to every open screen (/api/stream)
//
// Endpoints (all need the passcode cookie except login and health):
//   GET  /api/health                  is the server up?
//   POST /api/login, /api/logout      passcode
//   GET  /api/home-state              everything the dashboard shows
//   GET  /api/stream                  the same, pushed again whenever anything changes
//   GET  /api/setup-check             names the dashboard found in Home Assistant, for fixing src/config/home.ts
//   GET  /api/ha-image?p=…            album art from Home Assistant
//   POST /api/lights/set | off | scene | bedtime
//   POST /api/climate/set
//   POST /api/sonos/command | preset | play | queue-jump · GET /api/sonos/queue
//        command: play, pause, next, previous, shuffle, volumes (exact, per speaker), group (who plays together)
//   POST /api/tesla/command                       Tesla tile and panels (Teslemetry)
//   GET  /api/calendar/range?start=&end=          Calendar events for another month
//   POST /api/calendar/create | update | delete   add, change or delete an event (Panel's Google link)
//   POST /api/gcal/link-start | link-finish | unlink   link Panel to Google Calendar (one time)
//   POST /api/vacuum/command                      Vacuum tile and Vacuum page (Roborock)
//   POST /api/shopping/command                    Shopping lists (Bring!, through Home Assistant)
//   POST /api/sonos/preset-save | preset-rename | preset-delete   quick-play buttons saved from the music window
//   POST /api/cameras/command                     Cameras: Home / Away, Stargazing (Eufy, through Home Assistant)
//   POST /api/cameras/live/start | candidate | stop · GET /api/cameras/live/poll   live view (WebRTC set-up)
//   GET  /api/camera-events?camera= · /pic?id= · /clip?id=&want=h264   the camera window's motion history (cameraEvents.ts)
//   POST /api/rachio/command          GET /api/rachio/debug
//   POST /api/rachio/scheduled        (quick runs set to start later)
//   POST /api/vacuum/scheduled        (vacuum cleans set to start later)
//   POST /api/settings                Settings menu (screensaver, holiday themes), saved on the Lenovo
//   GET  /api/system                  live values for the System info window
//   GET/POST /api/vacuum/timing       learned run / room times: list, remove one, put it back

import { connectionsCommand } from './connections.ts'
import { dismissChip } from './dismiss.ts'
import { fanCommand, tvCommand } from './tvs.ts'
import { rangeCommand } from './range.ts'
import http from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'
import { ok, fail, readJson } from './http.ts'
import { isAuthed, locked, checkPasscode, sessionCookie, clearCookie, passcodeConfigured } from './auth.ts'
import { ha } from './ha.ts'
import { buildState, startBackgroundRefresh } from './state.ts'
import { setLights, allOff, activateScene, bedtimeCommand, lightNames, lightingState, type LightChange } from './lights.ts'
import { setClimate, thermostats } from './climate.ts'
import { sportsNotes, sportsEvents } from './sports.ts'
import { launchNotes, launchEvents } from './launches.ts'
import { teslaCommand, teslaNotes } from './tesla.ts'
import { vacuumCommand, vacuumNotes } from './vacuum.ts'
import { shoppingCommand, shoppingNotes } from './shopping.ts'
import { camerasCommand, cameraNotes } from './cameras.ts'
import { liveStart, liveCandidate, livePoll, liveStop, iceServers } from './cameraLive.ts'
import { cameraEvents, cameraEventsNotes, pictureResponse, serveClip, startCameraEvents } from './cameraEvents.ts'
import { calendarRangeEvents, createEvent, updateEvent, removeEvent, onCalendarChange } from './calendar.ts'
import { linkStart, linkFinish, unlink, gcalStatus, listCalendars, gcalLinked } from './gcal.ts'
import { sonosCommand, playPreset, playOn, getQueue, jumpToQueue, refreshFavorites, sonosNotes, savePreset, renamePreset, deletePreset } from './sonos.ts'
import { volumeChanges } from './sonosVolume.ts'
import { rachioCommand, rachioConfigured, rachioDebug, startRachioWatcher, pokeRachio, latestRachio, rachioError } from './rachio.ts'
import { scheduledCommand, startQuickRunScheduler } from './rachioScheduled.ts'
import { startVacuumScheduler, vacuumScheduledCommand } from './vacuumScheduled.ts'
import { calendarError } from './calendar.ts'
import { env } from './env.ts'
import { tideNotes } from './tides.ts'
import { weatherStatus } from './weather.ts'
import { loadSettings, saveSettings, systemInfo } from './settings.ts'
import { removeTiming, restoreTiming, timingList, type CleanMode, type Sample } from './vacuumTiming.ts'

const PORT = Number(env('PANEL_PORT') ?? 8099)
const DIST = resolve(env('PANEL_DIST') ?? 'dist')

// ── Live updates ─────────────────────────────────────────────────────────
const streams = new Set<http.ServerResponse>()
let pushTimer: NodeJS.Timeout | null = null

/** Something changed: send fresh data to every open screen (at most a few times a second). */
function changed() {
  if (pushTimer || !streams.size) return
  pushTimer = setTimeout(() => {
    pushTimer = null
    const payload = `data: ${JSON.stringify(buildState())}\n\n`
    for (const res of streams) res.write(payload)
  }, 250)
}
setInterval(() => { for (const res of streams) res.write(': keep-alive\n\n') }, 25_000)

// ── Routes ───────────────────────────────────────────────────────────────
type Handler = (req: Request) => Promise<Response>

/** Run a command; reply ok, or with the reason it didn't work. */
const act = (fn: (body: any) => Promise<unknown>): Handler => async (req) => {
  if (req.method !== 'POST') return fail('POST only', 405)
  try {
    await fn(await readJson(req))
    return ok({ ok: true })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'That didn’t work'
    console.warn(`[${new URL(req.url).pathname}]`, message)
    return fail(message, 502)
  }
}

// Settings → Roborock → Run times: remove a learned time, or put it back (Undo)
const timingEdit = act(async (b: { action?: string; kind?: 'runs' | 'rooms'; cleanMode?: CleanMode; key?: string; index?: number; sampleAt?: string | null; sample?: Sample }) => {
  if (b.kind !== 'runs' && b.kind !== 'rooms') throw new Error('Runs or rooms?')
  if (!b.cleanMode || !['vacmop', 'vac', 'mop'].includes(b.cleanMode) || !b.key || !Number.isInteger(b.index)) throw new Error('Which run?')
  if (b.action === 'remove') removeTiming(b.kind, b.cleanMode, b.key, b.index!, b.sampleAt)
  else if (b.action === 'restore') restoreTiming(b.kind, b.cleanMode, b.key, b.index!, b.sample!)
  else throw new Error('Unknown action')
  changed()
})

const routes: Record<string, Handler> = {
  '/api/home-state': async () => ok(buildState()),

  '/api/lights/set': act((b: LightChange) => setLights(b)),
  '/api/lights/off': act((b: { scope?: string }) => allOff(b.scope === 'all' ? 'all' : 'indoor')),
  '/api/lights/scene': act((b: { id?: string }) => activateScene(String(b.id))),
  '/api/lights/bedtime': act((b) => bedtimeCommand(b)),
  '/api/climate/set': act((b) => setClimate(b)),
  '/api/sonos/command': act((b) => sonosCommand(b)),
  '/api/sonos/preset': act((b: { id?: string }) => playPreset(String(b.id))),
  '/api/sonos/play': act((b: { favoriteId?: string; speakerIds?: string[]; shuffle?: boolean }) =>
    playOn(String(b.favoriteId), Array.isArray(b.speakerIds) ? b.speakerIds : [], { shuffle: typeof b.shuffle === 'boolean' ? b.shuffle : undefined })),
  '/api/sonos/preset-save': act(async (b) => { await savePreset(b); changed() }),
  '/api/sonos/preset-rename': act(async (b) => { await renamePreset(b); changed() }),
  '/api/sonos/preset-delete': act(async (b) => { await deletePreset(b); changed() }),
  '/api/sonos/queue-jump': act((b: { position?: number }) => jumpToQueue(Number(b.position))),
  '/api/sonos/queue': async () => {
    try { return ok(await getQueue()) } catch (e) { return fail(e instanceof Error ? e.message : 'Couldn\u2019t read the queue', 502) }
  },
  '/api/sonos/refresh': act(async () => { await refreshFavorites(); changed() }),

  '/api/rachio/command': act(async (b: { action?: string; zoneId?: string; durationSeconds?: number; quickId?: string; minutes?: number; scheduleId?: string; date?: string; zones?: unknown }) => {
    if (!rachioConfigured()) throw new Error('Add your Rachio API key in the app settings')
    await rachioCommand(String(b.action), String(b.zoneId ?? ''), b.durationSeconds, b.quickId, { minutes: b.minutes, scheduleId: b.scheduleId, date: b.date, zones: b.zones })
    pokeRachio()
  }),
  '/api/calendar/range': async (req) => {
    const q = new URL(req.url).searchParams
    try { return ok(await calendarRangeEvents(q.get('start') ?? '', q.get('end') ?? '')) } catch (e) { return fail(e instanceof Error ? e.message : 'Couldn’t read the calendar', 400) }
  },
  '/api/calendar/create': async (req) => {
    try { const ev = await createEvent(await readJson(req)); changed(); return ok({ ok: true, event: ev }) } catch (e) { return fail(e instanceof Error ? e.message : 'Couldn’t add the event', 502) }
  },
  '/api/calendar/update': async (req) => {
    try { const ev = await updateEvent(await readJson(req)); changed(); return ok({ ok: true, event: ev }) } catch (e) { return fail(e instanceof Error ? e.message : 'Couldn’t change the event', 502) }
  },
  '/api/calendar/delete': act(async (b) => { await removeEvent(b); changed() }),
  '/api/gcal/link-start': async () => {
    try { return ok(linkStart()) } catch (e) { return fail(e instanceof Error ? e.message : 'Couldn’t start the Google sign-in', 409) }
  },
  '/api/gcal/link-finish': act(async (b: { pasted?: string }) => { await linkFinish(String(b.pasted ?? '')); changed() }),
  '/api/gcal/unlink': act(async () => { unlink(); changed() }),
  // Quick runs set to start later: { action: add | update | cancel | dismiss | run-now, id?, zones?, at? }
  '/api/rachio/scheduled': act(async (b: { action?: string; id?: string; zones?: unknown; quickId?: unknown; at?: unknown }) => {
    if (!rachioConfigured()) throw new Error('Add your Rachio API key in the app settings')
    await scheduledCommand(String(b.action), b)
  }),
  // Cleans set to start later: { action: add | update | cancel | dismiss | run-now, id?, cmd?, at? }
  '/api/vacuum/scheduled': act(async (b: { action?: string; id?: string; cmd?: unknown; at?: unknown }) => {
    await vacuumScheduledCommand(String(b.action), b)
  }),
  '/api/rachio/debug': async () => {
    if (!rachioConfigured()) return fail('No Rachio API key set', 409)
    try { return ok(await rachioDebug()) } catch (e) { return fail(e instanceof Error ? e.message : 'Rachio request failed', 502) }
  },

  '/api/setup-check': async () => ok({
    homeAssistant: ha.status,
    lights: lightNames(),
    lightsMatching: ha.status === 'connected' ? lightingState().lighting : null,
    thermostats: thermostats().map((t) => ({ id: t.id, name: t.name })),
    mediaPlayers: ha.all('media_player').map((p) => ({ id: p.entity_id, name: ha.name(p), platform: ha.platform(p.entity_id), state: p.state })),
    calendars: ha.all('calendar').map((c) => ({ id: c.entity_id, name: ha.name(c) })),
    calendarProblem: calendarError(),
    googleCalendarLink: { ...gcalStatus(), calendars: gcalLinked() ? await listCalendars(true).catch((e) => String(e instanceof Error ? e.message : e)) : null },
    sonos: { volumeChanges: volumeChanges(), notes: ha.status === 'connected' ? sonosNotes() : [], speakers: ha.all('media_player').filter((p) => ha.platform(p.entity_id) === 'sonos').map((p) => ({ id: p.entity_id, name: ha.name(p), state: p.state })) },
    tesla: ha.status === 'connected' ? teslaNotes() : null,
    vacuum: ha.status === 'connected' ? vacuumNotes() : null,
    shopping: ha.status === 'connected' ? shoppingNotes() : null,
    cameras: ha.status === 'connected' ? { ...cameraNotes(), events: await cameraEventsNotes() } : null,
    sports: { notes: sportsNotes(), games: sportsEvents().length },
    launches: { notes: launchNotes(), upcoming: launchEvents().length },
    rachio: { configured: rachioConfigured(), working: !!latestRachio(), problem: rachioError() },
    tides: tideNotes(),
    weather: weatherStatus(),
  }),

  '/api/ha-image': async (req) => {
    const p = new URL(req.url).searchParams.get('p') ?? ''
    if (!/^\/api\/(media_player_proxy|image_proxy|camera_proxy)\//.test(p)) return fail('Not allowed', 400)
    try {
      const res = await ha.rest(p)
      if (!res.ok) return fail('Image not available', 404)
      return new Response(res.body, { headers: { 'Content-Type': res.headers.get('content-type') ?? 'image/jpeg', 'Cache-Control': 'private, max-age=300' } })
    } catch { return fail('Image not available', 404) }
  },

  '/api/vacuum/command': act((b) => vacuumCommand(b)),
  // Settings → Roborock → Run times (1.28.0): list learned times; remove one / put it back
  '/api/vacuum/timing': async (req) => (req.method === 'GET' ? ok(timingList()) : timingEdit(req)),
  '/api/tesla/command': act((b) => teslaCommand(b)),
  '/api/cameras/command': act(async (b) => { await camerasCommand(b); changed() }),
  '/api/cameras/live/ice': async (req) => ok({ iceServers: await iceServers(new URL(req.url).searchParams.get('camera') ?? '') }),
  '/api/cameras/live/start': async (req) => {
    if (req.method !== 'POST') return fail('POST only', 405)
    try { return ok(await liveStart(await readJson(req))) } catch (e) { return fail(e instanceof Error ? e.message : 'Live view didn’t start', 502) }
  },
  '/api/cameras/live/candidate': act((b) => liveCandidate(b)),
  '/api/cameras/live/poll': async (req) => ok(await livePoll(new URL(req.url).searchParams.get('id') ?? '')),
  '/api/cameras/live/stop': act(async (b) => liveStop(b)),
  '/api/camera-events': async (req) => ok(cameraEvents(new URL(req.url).searchParams.get('camera') ?? '')),
  '/api/camera-events/pic': (req) => pictureResponse(req),
  '/api/connections/command': act((b) => connectionsCommand(b)),
  '/api/status/dismiss': act(async (b) => { await dismissChip(b); changed() }),
  '/api/tvs/command': act((b) => tvCommand(b)),
  '/api/fan/command': act((b) => fanCommand(b)),
  '/api/range/command': act((b) => rangeCommand(b)),
  '/api/shopping/command': act(async (b) => { await shoppingCommand(b) }),
  '/api/settings': act(async (b) => { await saveSettings(b); changed() }),
  '/api/system': async () => ok(await systemInfo()),
}

async function login(req: Request): Promise<Response> {
  if (req.method !== 'POST') return fail('POST only', 405)
  const json = (body: unknown, status: number, cookie?: string) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...(cookie ? { 'Set-Cookie': cookie } : {}) } })
  if (new URL(req.url).pathname === '/api/logout') return json({ ok: true }, 200, clearCookie(req))
  if (!passcodeConfigured()) return json({ error: 'setup' }, 401)
  const { passcode } = await readJson<{ passcode?: string }>(req)
  if (typeof passcode === 'string' && checkPasscode(passcode.trim())) return json({ ok: true }, 200, sessionCookie(req))
  await new Promise((r) => setTimeout(r, 1500)) // slows down guessing
  return json({ error: 'wrong' }, 401)
}

async function handleApi(req: Request): Promise<Response> {
  const path = new URL(req.url).pathname
  if (path === '/api/health') return ok({ ok: true, homeAssistant: ha.status, time: new Date().toISOString() })
  if (path === '/api/login' || path === '/api/logout') return login(req)
  if (!isAuthed(req)) return locked()
  const route = routes[path]
  return route ? route(req) : fail('Not found', 404)
}

// ── The dashboard pages ──────────────────────────────────────────────────
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2',
}

function serveFile(res: http.ServerResponse, pathname: string) {
  let file = normalize(join(DIST, decodeURIComponent(pathname)))
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html') // app pages
  if (!existsSync(file)) { res.writeHead(503, { 'Content-Type': 'text/plain' }).end('The dashboard has not been built yet (npm run build).'); return }
  const hashed = pathname.startsWith('/assets/')
  res.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  createReadStream(file).pipe(res)
}

// ── The server ───────────────────────────────────────────────────────────
function toRequest(req: http.IncomingMessage, body?: Buffer): Request {
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
  return new Request(`${proto}://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`, {
    method: req.method, headers, body: body && body.length ? new Uint8Array(body) : undefined,
  })
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x')
    if (!url.pathname.startsWith('/api/')) return serveFile(res, url.pathname)

    // Clips stream straight from the file, in the byte ranges the video player asks for
    if (url.pathname === '/api/camera-events/clip') {
      if (!isAuthed(toRequest(req))) { res.writeHead(401).end(); return }
      return await serveClip(req, res)
    }

    if (url.pathname === '/api/stream') {
      if (!isAuthed(toRequest(req))) { res.writeHead(401).end(); return }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
      res.write(`data: ${JSON.stringify(buildState())}\n\n`)
      streams.add(res)
      req.on('close', () => streams.delete(res))
      return
    }

    const chunks: Buffer[] = []
    let size = 0
    for await (const c of req) { size += c.length; if (size > 100_000) { res.writeHead(413).end(); return } chunks.push(c as Buffer) }
    const reply = await handleApi(toRequest(req, Buffer.concat(chunks)))
    const headers: Record<string, string | string[]> = {}
    reply.headers.forEach((v, k) => { headers[k] = v })
    const cookie = reply.headers.getSetCookie?.()
    if (cookie?.length) headers['set-cookie'] = cookie
    res.writeHead(reply.status, headers)
    if (reply.body) for await (const chunk of reply.body as any) res.write(chunk)
    res.end()
  } catch (e) {
    console.error('[server]', e)
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Something went wrong on the dashboard server' }))
  }
})

await loadSettings()
ha.onChange(changed)
onCalendarChange(changed)
ha.start()
startRachioWatcher(changed)
if (rachioConfigured()) void startQuickRunScheduler(changed)
void startVacuumScheduler(changed)
startBackgroundRefresh(changed)
startCameraEvents(changed)

server.listen(PORT, () => {
  console.log(`[panel] dashboard running on port ${PORT}`)
  if (!passcodeConfigured()) console.warn('[panel] no passcode set — set one in the app Configuration tab (or PANEL_PASSCODE in .env)')
})
