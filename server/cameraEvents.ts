// The camera window's event history (2.2.0): each motion's picture, time and label, and the
// HomeBase's recording of it when there is one.
//
//   GET /api/camera-events?camera=camera.front_yard   that camera's events, newest first (CameraEvents)
//   GET /api/camera-events/pic?id=…&s=f|t             a saved picture (f = 960 px, t = 320 px thumbnail)
//   GET /api/camera-events/clip?id=…[&want=h264]      a recording as an mp4, with byte ranges (index.ts)
//
// What Panel keeps, in /data/camera-events, for 14 days:
//   pics/<camera>/<time>.jpg, -t.jpg   each new "Last event" picture as it arrives (960 px and 320 px)
//   clips/<id>.mp4                      recordings someone played, as the HomeBase sent them, plus an
//                                       <id>.h264.mp4 copy for screens that can't play H.265 (400 MB at most)
//   index.json                          the recordings seen in the HomeBase's lists, and the pictures saved
//
// The recordings come from the eufy-sdk integration (0.9.0 and newer), which lists each HomeBase 3
// camera's recordings in Home Assistant's media browser (media-source://eufy_sdk). The HomeBase lists
// only its current day, so Panel reads each camera's list every 4 minutes (sooner after new motion,
// and every minute just before midnight) and remembers what it saw. A remembered recording stays
// playable for about two weeks, until the HomeBase's storage rolls over. Playing one has Home Assistant
// fetch it from the HomeBase over its local link, without waking the camera: a few seconds.
//
// The S3 Pro records H.265, which some screens can't play. The screen says so (want=h264), and only
// then Panel converts that clip to H.264 with ffmpeg (in the app since 2.2.0) and keeps the copy.
//
// Pictures and recordings are matched by time. Home Assistant stamps a picture when it fetches it,
// shortly after its recording starts, so a picture goes with the latest recording that started up to
// 6 minutes before it (or up to 45 s after). A picture with no recording is shown on its own, as
// "picture only"; a recording with no picture gets one from its clip the first time it's played.

import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, stat, unlink, utimes, writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { dirname, join } from 'node:path'
import { pipeline } from 'node:stream'
import type http from 'node:http'
import type { CameraEvent, CameraEvents } from '../src/types.ts'
import { ha, type BrowseItem, type HAState } from './ha.ts'
import { DATA_DIR, env } from './env.ts'
import { cameraList, localParts, onCameraPicture, pushLabelNear, zoned } from './cameras.ts'
import { fail } from './http.ts'

const DIR = join(DATA_DIR, 'camera-events')
const PICS = join(DIR, 'pics')
const CLIPS = join(DIR, 'clips')
const INDEX = join(DIR, 'index.json')
/** Pictures and recordings are kept this long (the HomeBase keeps its recordings about as long) */
const KEEP_MS = 14 * 86_400_000
const CLIP_CACHE_BYTES = 400 * 1024 * 1024
const LIST_EVERY_MS = 4 * 60_000
const MATCH_BEFORE_MS = 6 * 60_000
const MATCH_AFTER_MS = 45_000
const ROOT = 'media-source://eufy_sdk'

interface Rec {
  id: string; cam: string; src: string
  /** The HomeBase's own name for it: its local start, yyyyMMddHHmmss */
  name: string; at: number
  label: 'Person' | 'Motion' | null
  /** Learned once the clip has been fetched */
  dur?: number; codec?: string
  /** The HomeBase no longer has it */
  gone?: boolean
}
interface Pic {
  id: string; cam: string; at: number
  /** From an Away push near the picture (Pet, Vehicle, Person…) */
  label: string | null
  full: string; thumb: string
  /** A frame from this recording's clip (the recording had no picture of its own) */
  rec?: string
}
interface Index { v: 1; recs: Rec[]; pics: Pic[] }

let idx: Index = { v: 1, recs: [], pics: [] }
try {
  const j = JSON.parse(readFileSync(INDEX, 'utf8'))
  if (j?.v === 1) idx = { v: 1, recs: Array.isArray(j.recs) ? j.recs : [], pics: Array.isArray(j.pics) ? j.pics : [] }
} catch { /* first start */ }

let saveTimer: NodeJS.Timeout | null = null
function save() {
  if (saveTimer) return
  saveTimer = setTimeout(async () => {
    saveTimer = null
    try {
      await mkdir(DIR, { recursive: true })
      await writeFile(INDEX + '.tmp', JSON.stringify(idx))
      await rename(INDEX + '.tmp', INDEX)
    } catch (e) { console.warn('[camera events] could not save the list:', msg(e)) }
  }, 1000)
}

/** Screens refetch the open camera's events when this changes (HomeState.cameraEventsVersion) */
let version = 0
let notify: () => void = () => {}
function bump() { version++; notify() }
export const cameraEventsVersion = () => version

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 16)
const slug = (camId: string) => camId.replace(/^camera\./, '').replace(/[^a-z0-9_-]/gi, '_')
const rel = (abs: string) => abs.slice(DIR.length + 1)
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

// ── ffmpeg (pictures resized, H.265 → H.264 for screens that need it, a frame from a clip) ──
let ffmpegFound: Promise<boolean> | null = null
function hasFfmpeg(): Promise<boolean> {
  return (ffmpegFound ??= new Promise((r) => execFile('ffmpeg', ['-hide_banner', '-version'], { timeout: 10_000 }, (e) => r(!e))))
}
function ffmpeg(args: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { timeout: timeoutMs, maxBuffer: 1 << 20 }, (e, _out, err) => {
      if (!e) return resolve()
      const last = String(err || '').trim().split('\n').pop()
      reject(new Error(e.killed ? 'took too long' : last || e.message))
    })
  })
}
/** Conversions run one at a time (each uses the whole processor for a few seconds) */
let convertChain: Promise<unknown> = Promise.resolve()
function queued<T>(fn: () => Promise<T>): Promise<T> {
  const run = convertChain.then(fn, fn)
  convertChain = run.catch(() => {})
  return run
}
// Scale down only ("min"), keeping the shape; -2 keeps the height even
const fitWidth = (w: number) => `scale='min(${w},iw)':-2`

// ── Pictures ─────────────────────────────────────────────────────────────
async function savePicture(camId: string, img: HAState) {
  const url = img.attributes.entity_picture
  if (typeof url !== 'string' || !url.startsWith('/api/')) return
  const at = Date.parse(img.state) || Date.now()
  if (idx.pics.some((p) => p.cam === camId && p.at === at)) return
  const res = await ha.rest(url, undefined, 20_000)
  if (!res.ok) throw new Error(`Home Assistant answered ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length < 1000) throw new Error('the picture was empty')
  const base = join(PICS, slug(camId), String(at))
  await mkdir(dirname(base), { recursive: true })
  let full = base + '.jpg', thumb = base + '-t.jpg'
  if (await hasFfmpeg()) {
    const src = base + '.src'
    await writeFile(src, bytes)
    try {
      await ffmpeg(['-i', src, '-frames:v', '1', '-update', '1', '-vf', fitWidth(960), '-q:v', '4', full], 30_000)
      await ffmpeg(['-i', src, '-frames:v', '1', '-update', '1', '-vf', 'scale=320:-2', '-q:v', '5', thumb], 30_000)
    } catch (e) {
      console.warn('[camera events] picture kept as it came (could not resize):', msg(e))
      await writeFile(full, bytes); thumb = full
    } finally { await unlink(src).catch(() => {}) }
  } else {
    await writeFile(full, bytes); thumb = full
  }
  idx.pics.push({ id: hash(`${camId}:${at}`), cam: camId, at, label: pushLabelNear(camId, at), full: rel(full), thumb: rel(thumb) })
  save(); bump()
  soonList()
}

// ── The HomeBase's recordings ────────────────────────────────────────────
let clipsState: CameraEvents['clips'] = 'starting'
let clipsNote: string | null = null
/** A camera whose own list failed, and why */
const camNote = new Map<string, string>()
let lastList = 0
let listing = false

/** A recording's name (the HomeBase's local yyyyMMddHHmmss) → epoch ms */
function stampMs(name: string): number {
  const n = (a: number, b: number) => Number(name.slice(a, b))
  return zoned(n(0, 4), n(4, 6), n(6, 8), n(8, 10), n(10, 12)) + n(12, 14) * 1000
}

function addRec(cam: string, item: BrowseItem): boolean {
  const src = String(item.media_content_id ?? '')
  const m = /\/(\d+)\/(\d{14})$/.exec(src)
  if (!m || item.can_play === false) return false
  const title = String(item.title ?? '')
  const label = /person/i.test(title) ? 'Person' : /motion/i.test(title) ? 'Motion' : null
  const have = idx.recs.find((r) => r.src === src)
  if (have) {
    if (label && have.label !== label) { have.label = label; return true }
    return false
  }
  const at = stampMs(m[2])
  if (!Number.isFinite(at) || Date.now() - at > KEEP_MS) return false
  idx.recs.push({ id: hash(src), cam, src, name: m[2], at, label })
  return true
}

async function readLists() {
  if (listing || ha.status !== 'connected') return
  listing = true
  lastList = Date.now()
  try {
    let root: BrowseItem
    try { root = await ha.browseSource(ROOT) } catch (e) {
      const m = msg(e)
      // No eufy media source at all: the integration is older than 0.9.0
      if (/not found|unknown|not loaded|invalid/i.test(m)) {
        clipsState = 'update'
        clipsNote = 'Clips show here once the eufy integration is 0.9.0 or newer (with the eufy-sdk bridge app 0.10.0).'
      } else {
        clipsState = 'error'
        clipsNote = `The HomeBase's recordings didn't load (${m}).`
      }
      return
    }
    const cams = cameraList()
    let read = 0, added = false
    for (const dir of root?.children ?? []) {
      const id = String(dir.media_content_id ?? '')
      const sn = id.slice(ROOT.length + 1).split('/')[1] ?? ''
      const cam = cams.find((c) => sn && c.serials.includes(sn)) ?? cams.find((c) => norm(c.name) === norm(String(dir.title ?? '')))
      if (!cam) continue
      try {
        const list = await ha.browseSource(id)
        read++
        camNote.delete(cam.id)
        for (const item of list.children ?? []) if (addRec(cam.id, item)) added = true
      } catch (e) {
        camNote.set(cam.id, msg(e))
      }
    }
    clipsState = read ? 'ok' : root?.children?.length ? 'error' : 'none'
    clipsNote = read ? null : root?.children?.length ? 'The HomeBase didn’t send its recordings list.' : 'No camera is listed with recordings (they need a HomeBase 3).'
    if (added) { save(); bump() }
  } catch (e) {
    // Anything unexpected in the answer is logged, never allowed to stop Panel (2.3.0)
    clipsState = 'error'
    clipsNote = `The HomeBase's recordings didn't load (${msg(e)}).`
    console.warn('[camera events] reading the recordings failed:', msg(e))
  } finally { listing = false }
}

/** After new motion: the HomeBase lists the recording once it's finished */
let soonTimer: NodeJS.Timeout | null = null
function soonList() {
  if (soonTimer) return
  soonTimer = setTimeout(() => {
    soonTimer = null
    void readLists()
    setTimeout(() => { void readLists() }, 150_000)
  }, 40_000)
}

// ── Keeping 14 days ──────────────────────────────────────────────────────
async function prune() {
  const cut = Date.now() - KEEP_MS
  const old = idx.pics.filter((p) => p.at < cut)
  const recsBefore = idx.recs.length
  idx.pics = idx.pics.filter((p) => p.at >= cut)
  idx.recs = idx.recs.filter((r) => r.at >= cut)
  for (const p of old) for (const f of new Set([p.full, p.thumb])) await unlink(join(DIR, f)).catch(() => {})
  if (old.length || idx.recs.length !== recsBefore) save()
  await trimClips()
}

/** Clips of recordings no longer listed go; then the least recently played, past 400 MB */
async function trimClips() {
  let names: string[]
  try { names = await readdir(CLIPS) } catch { return }
  const ids = new Set(idx.recs.map((r) => r.id))
  const files: { f: string; size: number; used: number }[] = []
  for (const n of names) {
    const f = join(CLIPS, n)
    const id = n.split('.')[0]
    if (n.includes('.tmp')) {
      // A download or conversion left behind by a restart
      const s = await stat(f).catch(() => null)
      if (s && Date.now() - s.mtimeMs > 3_600_000) await unlink(f).catch(() => {})
      continue
    }
    if (!ids.has(id)) { await unlink(f).catch(() => {}); continue }
    const s = await stat(f).catch(() => null)
    if (s) files.push({ f, size: s.size, used: s.mtimeMs })
  }
  let total = files.reduce((a, b) => a + b.size, 0)
  for (const x of files.sort((a, b) => a.used - b.used)) {
    if (total <= CLIP_CACHE_BYTES) break
    await unlink(x.f).catch(() => {})
    total -= x.size
  }
}

// ── The list for the window ──────────────────────────────────────────────
const iso = (ms: number) => new Date(ms).toISOString()
const picUrl = (p: Pic | undefined, size: 'f' | 't') => (p ? `/api/camera-events/pic?id=${p.id}&s=${size}` : null)

/** Which picture goes with which recording, for one camera */
function matched(camId: string) {
  const recs = idx.recs.filter((r) => r.cam === camId && !r.gone).sort((a, b) => a.at - b.at)
  const pics = idx.pics.filter((p) => p.cam === camId).sort((a, b) => a.at - b.at)
  const pictureOf = new Map<string, Pic>(), frameOf = new Map<string, Pic>()
  const loose: Pic[] = []
  for (const p of pics) {
    if (p.rec) { frameOf.set(p.rec, p); continue }
    // The latest recording that started before the picture came (later pictures of it replace earlier ones)
    let best: Rec | null = null
    for (const r of recs) {
      if (r.at > p.at + MATCH_AFTER_MS) break
      if (r.at >= p.at - MATCH_BEFORE_MS) best = r
    }
    if (best) pictureOf.set(best.id, p)
    else loose.push(p)
  }
  return { recs, pictureOf, frameOf, loose }
}

export function cameraEvents(camId: string): CameraEvents {
  if (!ha.configured()) return demoEvents(camId)
  const { recs, pictureOf, frameOf, loose } = matched(camId)
  const events: CameraEvent[] = [
    ...recs.map((r) => {
      const own = pictureOf.get(r.id)
      const p = own ?? frameOf.get(r.id)
      // An Away push names more than the HomeBase does (Pet, Vehicle); the HomeBase's Person stands
      const push = own?.label
      const label = push && push !== 'Motion' && r.label !== 'Person' ? push : r.label ?? push ?? 'Motion'
      return { id: r.id, at: iso(r.at), label, clip: true, dur: r.dur ? Math.max(1, Math.round(r.dur)) : null, pic: picUrl(p, 'f'), thumb: picUrl(p, 't') }
    }),
    ...loose.map((p) => ({ id: p.id, at: iso(p.at), label: p.label ?? 'Motion', clip: false, dur: null, pic: picUrl(p, 'f'), thumb: picUrl(p, 't') })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  const note = camNote.get(camId)
  return { camera: camId, events, clips: note ? 'error' : clipsState, note: note ?? clipsNote, version }
}

export async function pictureResponse(req: Request): Promise<Response> {
  const u = new URL(req.url)
  const id = u.searchParams.get('id') ?? ''
  const p = idx.pics.find((x) => x.id === id)
  if (!p) return fail('Not found', 404)
  const file = join(DIR, u.searchParams.get('s') === 't' ? p.thumb : p.full)
  if (!file.startsWith(DIR + '/')) return fail('Not found', 404)
  try {
    const b = await readFile(file)
    return new Response(new Uint8Array(b), { headers: { 'Content-Type': b[0] === 0x89 ? 'image/png' : 'image/jpeg', 'Cache-Control': 'private, max-age=604800, immutable' } })
  } catch { return fail('Not found', 404) }
}

// ── Clips ────────────────────────────────────────────────────────────────
class ClipError extends Error {
  constructor(message: string, public status = 502) { super(message) }
}

/** Length and video format of an mp4 (its moov box), without ffmpeg */
export function probeMp4(buf: Buffer): { dur: number | null; codec: string | null } {
  const box = (from: number, to: number, type: string): [number, number] | null => {
    let p = from
    while (p + 8 <= to) {
      let size = buf.readUInt32BE(p), head = 8
      const t = buf.toString('latin1', p + 4, p + 8)
      if (size === 1 && p + 16 <= to) { size = Number(buf.readBigUInt64BE(p + 8)); head = 16 } else if (size === 0) size = to - p
      if (size < head) return null
      if (t === type) return [p + head, Math.min(p + size, to)]
      p += size
    }
    return null
  }
  const moov = box(0, buf.length, 'moov')
  if (!moov) return { dur: null, codec: null }
  let dur: number | null = null
  const mvhd = box(moov[0], moov[1], 'mvhd')
  if (mvhd) {
    const v1 = buf[mvhd[0]] === 1
    const scale = buf.readUInt32BE(mvhd[0] + (v1 ? 20 : 12))
    const d = v1 ? Number(buf.readBigUInt64BE(mvhd[0] + 24)) : buf.readUInt32BE(mvhd[0] + 16)
    if (scale > 0 && d > 0) dur = d / scale
  }
  const s = buf.toString('latin1', moov[0], moov[1])
  return { dur, codec: /hev1|hvc1/.test(s) ? 'hevc' : /avc1|avc3/.test(s) ? 'h264' : null }
}

const downloads = new Map<string, Promise<string>>()
function original(rec: Rec): Promise<string> {
  const file = join(CLIPS, `${rec.id}.mp4`)
  if (existsSync(file)) return Promise.resolve(file)
  let p = downloads.get(rec.id)
  if (!p) {
    p = download(rec, file).finally(() => downloads.delete(rec.id))
    downloads.set(rec.id, p)
  }
  return p
}

async function download(rec: Rec, file: string): Promise<string> {
  if (ha.status !== 'connected') throw new ClipError('Panel can’t reach Home Assistant right now', 503)
  let url: string
  try { url = (await ha.resolveSource(rec.src)).url } catch (e) {
    throw new ClipError(`Home Assistant couldn’t find this clip (${msg(e)})`, 502)
  }
  let res: Response
  try { res = await ha.rest(url, undefined, 110_000) } catch (e) {
    throw new ClipError(/abort|timeout/i.test(msg(e)) ? 'The HomeBase took too long to send the clip. Try again.' : `The clip didn’t come (${msg(e)})`, 504)
  }
  if (res.status === 404) {
    rec.gone = true; save(); bump()
    throw new ClipError('This clip is no longer on the HomeBase', 404)
  }
  if (!res.ok) throw new ClipError(`The HomeBase didn’t send the clip (Home Assistant answered ${res.status}). Try again in a moment.`, 502)
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length < 1000) throw new ClipError('The HomeBase sent an empty clip. Try again in a moment.', 502)
  await mkdir(CLIPS, { recursive: true })
  await writeFile(file + '.tmp', buf)
  await rename(file + '.tmp', file)
  const info = probeMp4(buf)
  if (info.dur) rec.dur = info.dur
  if (info.codec) rec.codec = info.codec
  save(); bump()
  void frameFor(rec, file)
  void trimClips()
  return file
}

const converting = new Map<string, Promise<void>>()
function converted(rec: Rec, orig: string, out: string): Promise<void> {
  let p = converting.get(rec.id)
  if (!p) {
    p = queued(async () => {
      if (existsSync(out)) return
      const tmp = out.replace(/\.mp4$/, '.tmp.mp4')
      const t0 = Date.now()
      await ffmpeg(['-i', orig, '-map', '0:v:0', '-map', '0:a:0?', '-vf', fitWidth(1280), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24',
        '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', tmp], 240_000)
      await rename(tmp, out)
      console.log(`[camera events] converted a ${Math.round(rec.dur ?? 0)} s clip to H.264 in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
    }).finally(() => converting.delete(rec.id))
    converting.set(rec.id, p)
  }
  return p.catch((e) => { throw new ClipError(`Panel couldn’t convert the clip for this screen (${msg(e)})`, 500) })
}

/** A recording with no picture of its own gets one from its clip */
async function frameFor(rec: Rec, file: string) {
  if (idx.pics.some((p) => p.rec === rec.id) || matched(rec.cam).pictureOf.has(rec.id) || !(await hasFfmpeg())) return
  const base = join(PICS, slug(rec.cam), `${rec.at}-clip`)
  try {
    await mkdir(dirname(base), { recursive: true })
    await ffmpeg(['-ss', '0.5', '-i', file, '-frames:v', '1', '-update', '1', '-vf', fitWidth(960), '-q:v', '4', base + '.jpg'], 60_000)
    await ffmpeg(['-i', base + '.jpg', '-frames:v', '1', '-update', '1', '-vf', 'scale=320:-2', '-q:v', '5', base + '-t.jpg'], 30_000)
    idx.pics.push({ id: hash(`${rec.id}:frame`), cam: rec.cam, at: rec.at, label: null, full: rel(base + '.jpg'), thumb: rel(base + '-t.jpg'), rec: rec.id })
    save(); bump()
  } catch (e) { console.warn('[camera events] no picture from the clip:', msg(e)) }
}

async function clipFile(id: string, h264: boolean): Promise<string> {
  if (!ha.configured()) return demoClip()
  const rec = idx.recs.find((r) => r.id === id)
  if (!rec) throw new ClipError('That clip isn’t in the list anymore', 404)
  if (rec.gone) throw new ClipError('This clip is no longer on the HomeBase', 404)
  const orig = await original(rec)
  let file = orig
  if (h264 && rec.codec !== 'h264') {
    if (!(await hasFfmpeg())) throw new ClipError('This screen can’t play these clips (H.265), and Panel has no video converter', 501)
    file = join(CLIPS, `${rec.id}.h264.mp4`)
    if (!existsSync(file)) await converted(rec, orig, file)
  }
  // Last used (for trimming the clip folder)
  const now = new Date()
  await utimes(file, now, now).catch(() => {})
  return file
}

/** The clip, or the byte range the player asks for (Safari plays nothing without ranges) */
export async function serveClip(req: http.IncomingMessage, res: http.ServerResponse) {
  const u = new URL(req.url ?? '/', 'http://x')
  let file: string
  try {
    file = await clipFile(u.searchParams.get('id') ?? '', u.searchParams.get('want') === 'h264')
  } catch (e) {
    const status = e instanceof ClipError ? e.status : 500
    if (!(e instanceof ClipError)) console.warn('[camera events] clip failed:', msg(e))
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ error: msg(e) }))
    return
  }
  const size = statSync(file).size
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? '').trim())
  let start = 0, end = size - 1, status = 200
  if (range && (range[1] || range[2])) {
    if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(Number(range[2]), size - 1) }
    else start = Math.max(0, size - Number(range[2]))
    if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return }
    status = 206
  }
  res.writeHead(status, {
    'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1), 'Cache-Control': 'private, max-age=3600',
    ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
  })
  if (req.method === 'HEAD') { res.end(); return }
  pipeline(createReadStream(file, { start, end }), res, () => { /* the player let go (seeking, closing) */ })
}

// ── Start ────────────────────────────────────────────────────────────────
export function startCameraEvents(onChange: () => void) {
  notify = onChange
  onCameraPicture((cam, img) => { savePicture(cam, img).catch((e) => console.warn('[camera events] picture not saved:', msg(e))) })
  setInterval(() => {
    if (ha.status !== 'connected') return
    const t = localParts(Date.now())
    // The HomeBase lists only its current day: read every minute in the last minutes before midnight
    const lateNight = t.h === 23 && t.mi >= 56
    if (Date.now() - lastList >= LIST_EVERY_MS || (lateNight && Date.now() - lastList >= 60_000)) void readLists()
  }, 30_000)
  let was = false
  ha.onChange(() => {
    const now = ha.status === 'connected'
    if (now && !was) setTimeout(() => { void readLists() }, 15_000)
    was = now
  })
  void prune()
  setInterval(() => { void prune() }, 3_600_000)
}

/** For /api/setup-check */
export async function cameraEventsNotes() {
  return {
    clips: clipsState, note: clipsNote, cameraNotes: Object.fromEntries(camNote),
    recordings: idx.recs.length, pictures: idx.pics.length,
    lastListRead: lastList ? iso(lastList) : null,
    videoConverter: await hasFfmpeg(),
  }
}

// ── Sample data (no Home Assistant) ──────────────────────────────────────
// Stand-in pictures in public/demo/events (drawn, not real cameras)
const DEMO: Record<string, [minutesAgo: number, label: string, seconds: number | null, picture: string | null][]> = {
  'eufy-1': [
    [2, 'Person', 21, 'fy-walk'], [33, 'Motion', 9, 'fy-yard'], [116, 'Person', 34, 'fy-parcel'], [202, 'Vehicle', 12, 'fy-car'],
    [288, 'Person', 19, 'fy-jog'], [751, 'Motion', null, 'fy-cat'], [1047, 'Person', 16, 'fy-night'], [1262, 'Person', 40, 'fy-dusk'],
    [1471, 'Motion', 10, null], [2744, 'Person', null, 'fy-dusk'],
  ],
  'eufy-2': [
    [16, 'Person', 28, 'ga-walk'], [364, 'Motion', 14, 'ga-empty'], [1174, 'Person', 22, 'ga-person'], [1569, 'Motion', 9, 'ga-night'],
  ],
}
function demoEvents(camId: string): CameraEvents {
  const now = Date.now()
  const events = (DEMO[camId] ?? []).map(([ago, label, dur, pic], i) => ({
    id: `${camId}-${i}`, at: iso(now - ago * 60_000), label, clip: dur !== null, dur,
    pic: pic ? `/demo/events/${pic}.webp` : null, thumb: pic ? `/demo/events/${pic}-t.webp` : null,
  }))
  return { camera: camId, events, clips: 'demo', note: null, version }
}
/** Testing without Home Assistant: PANEL_DEMO_CLIP names an mp4 that every sample clip plays */
async function demoClip(): Promise<string> {
  const f = env('PANEL_DEMO_CLIP')
  if (!f || !existsSync(f)) throw new ClipError('Sample data has no clips', 404)
  await new Promise((r) => setTimeout(r, 1200)) // like the HomeBase's few seconds
  return f
}
