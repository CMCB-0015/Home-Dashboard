import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import type React from 'react'
import { Activity, AudioLines, Car, ChevronDown, ChevronUp, LoaderCircle, Package, Pause, PawPrint, Play, RotateCcw, Square, User, Video, Volume2, VolumeX, X } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { clockTime } from '../../lib/format'
import { IDLE_EVENT } from '../IdleOverlay'
import { MOTION_NOW_MS } from './cameraState'
import { useLiveStream, type LivePhase } from './useLiveStream'
import type { Camera, CameraEvent, CameraEvents } from '../../types'

// The camera window (2.2.0, option A of the "Panel camera events" board). Tapping a camera on the
// Home page opens its newest motion: the picture big, what it was and when, and the HomeBase's clip
// of it. On the right, every event of the last 14 days by day; All or People. Live wakes the camera,
// so it only starts when Live is tapped, and it stops when the window closes, the screen sleeps or
// the screensaver comes on. Nothing is written on the pictures.

type Clip = {
  id: string | null
  phase: 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'
  /** 'h264': ask Panel for its converted copy (this screen can't play H.265) */
  want: 'any' | 'h264'
  src: string | null
  t: number; dur: number
  error: string | null
  /** Still loading after 8 s (the HomeBase is slow, or Panel is converting) */
  slow: boolean
}
const IDLE_CLIP: Clip = { id: null, phase: 'idle', want: 'any', src: null, t: 0, dur: 0, error: null, slow: false }

/** Whether this screen plays the S3 Pro's H.265 clips (as the bridge tags them, hev1) */
const playsHevc = (() => {
  try { return document.createElement('video').canPlayType('video/mp4; codecs="hev1.1.6.L153.90"') !== '' } catch { return false }
})()
/** Once a clip needed Panel's H.264 copy on this screen, the next ones ask for it straight away */
let needsH264 = !playsHevc
const SOUND_KEY = 'panel-clip-sound'

const KIND: Record<string, typeof User> = { Person: User, Motion: Activity, Vehicle: Car, Pet: PawPrint, Package, Sound: AudioLines }
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
function dayOf(iso: string): { key: number; label: string; word: string } {
  const d = new Date(iso)
  const key = dayStart(d)
  const days = Math.round((dayStart(new Date()) - key) / 86_400_000)
  const long = d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
  if (days <= 0) return { key, label: 'Today', word: 'Today' }
  if (days === 1) return { key, label: 'Yesterday', word: 'Yesterday' }
  return { key, label: long, word: days < 7 ? d.toLocaleDateString('en-US', { weekday: 'long' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) }
}
/** "just now" (amber, motion right now) or "12 min ago"; nothing past an hour */
function recent(iso: string): { text: string; now: boolean } | null {
  const ago = Date.now() - Date.parse(iso)
  if (ago < MOTION_NOW_MS) return { text: 'just now', now: true }
  if (ago < 3_600_000) return { text: `${Math.round(ago / 60_000)} min ago`, now: false }
  return null
}
const lengthWord = (e: CameraEvent) => (e.dur ? `${e.dur} s clip` : e.clip ? 'clip' : 'picture')

function Battery({ cam }: { cam: Camera }) {
  if (cam.off) return <div className="cambat">Camera is off</div>
  if (cam.status === 'offline') return <div className="cambat">Offline</div>
  if (cam.battery === null) return null
  return (
    <div className="cambat">
      <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="1" y="1" width="21" height="12" rx="3" /><path d="M24.5 5v4" /><rect x="4" y="4" width={Math.max(1, Math.round(15 * cam.battery / 100))} height="6" rx="1" fill="currentColor" stroke="none" /></svg>
      Battery {cam.battery}%
    </div>
  )
}

/** Live video; mounted only while Live is on (mounting starts the stream, unmounting stops it) */
function LiveVideo({ camera, attempt, onPhase }: { camera: string; attempt: number; onPhase: (p: LivePhase, error: string | null) => void }) {
  const { videoRef, phase, error } = useLiveStream(camera, attempt)
  useEffect(() => { onPhase(phase, error) }, [phase, error, onPhase])
  return <video ref={videoRef} autoPlay muted playsInline className="vid" style={{ opacity: phase === 'live' ? 1 : 0 }} />
}

export function CameraWindow({ startId, onClose }: { startId: string; onClose: () => void }) {
  const { data } = useHome()
  const cams = data?.cameras ?? []
  const [camId, setCamId] = useState(startId)
  const cam = cams.find((c) => c.id === camId) ?? cams[0]
  const [list, setList] = useState<CameraEvents | null>(null)
  const [filter, setFilter] = useState<'all' | 'people'>('all')
  /** The event shown; null = the newest (follows new motion while nothing is picked) */
  const [sel, setSel] = useState<string | null>(null)
  const [live, setLive] = useState(false)
  const [liveTry, setLiveTry] = useState(0)
  const [livePhase, setLivePhase] = useState<{ phase: LivePhase; error: string | null }>({ phase: 'connecting', error: null })
  const liveRetried = useRef(false)
  const [liveSecs, setLiveSecs] = useState(0)
  const [clip, setClip] = useState<Clip>(IDLE_CLIP)
  const [sound, setSound] = useState(() => { try { return localStorage.getItem(SOUND_KEY) === '1' } catch { return false } })
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const loadAbort = useRef<AbortController | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const [, tick] = useState(0)

  // ── The camera's events: on open, when Panel saves something new, and every minute ──
  const version = data?.cameraEventsVersion ?? 0
  const motionAt = cam?.lastMotionAt ?? null
  useEffect(() => {
    if (!cam) return
    let gone = false
    const load = () => fetch(`/api/camera-events?camera=${encodeURIComponent(cam.id)}`)
      .then((r) => (r.ok ? r.json() : null)).then((j: CameraEvents | null) => { if (!gone && j?.events) setList(j) }).catch(() => {})
    void load()
    const t = setInterval(load, 60_000)
    return () => { gone = true; clearInterval(t) }
  }, [cam?.id, version, motionAt]) // eslint-disable-line react-hooks/exhaustive-deps
  // "just now" turns into "4 min ago", the day headings roll over
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t) }, [])

  // ── Battery: leaving the screen or the screensaver closes the window (and live view) ──
  useEffect(() => {
    const hide = () => { if (document.hidden) onClose() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener(IDLE_EVENT, onClose)
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener(IDLE_EVENT, onClose) }
  }, [onClose])

  const events = list && cam && list.camera === cam.id ? list.events : []
  const shown = filter === 'people' ? events.filter((e) => e.label === 'Person') : events
  const at = Math.max(0, shown.findIndex((e) => e.id === sel))
  const ev: CameraEvent | null = shown[at] ?? null

  const stopClip = useCallback(() => {
    loadAbort.current?.abort()
    loadAbort.current = null
    videoRef.current?.pause()
    setClip(IDLE_CLIP)
  }, [])
  const pick = (id: string | null) => { stopClip(); setLive(false); setSel(id) }
  const step = (d: number) => { const e = shown[at + d]; if (e) pick(e.id) }

  // ── A clip: Panel fetches it from the HomeBase first (and converts it if this screen needs that) ──
  const prepare = useCallback(async (id: string, want: 'any' | 'h264') => {
    loadAbort.current?.abort()
    const ac = new AbortController()
    loadAbort.current = ac
    const src = `/api/camera-events/clip?id=${encodeURIComponent(id)}${want === 'h264' ? '&want=h264' : ''}`
    setClip({ ...IDLE_CLIP, id, phase: 'loading', want })
    const slow = setTimeout(() => setClip((c) => (c.id === id && c.phase === 'loading' ? { ...c, slow: true } : c)), 8_000)
    try {
      const r = await fetch(src, { headers: { Range: 'bytes=0-1' }, signal: ac.signal })
      if (!r.ok) {
        const j = await r.json().catch(() => ({}))
        throw new Error(j.error ?? 'The clip didn’t load. Try again.')
      }
      await r.body?.cancel().catch(() => {})
      setClip((c) => (c.id === id ? { ...c, src } : c))
    } catch (e) {
      if (ac.signal.aborted) return
      setClip((c) => (c.id === id ? { ...c, phase: 'error', error: e instanceof TypeError ? 'Panel’s server isn’t reachable right now.' : e instanceof Error ? e.message : 'The clip didn’t load.' } : c))
    } finally { clearTimeout(slow) }
  }, [])
  const startClip = () => {
    if (!ev?.clip) return
    setSel(ev.id) // stays on this event even if new motion comes in
    void prepare(ev.id, needsH264 ? 'h264' : 'any')
  }
  /** This screen couldn't play the HomeBase's H.265: ask for Panel's H.264 copy instead */
  const fallBack = () => {
    if (!clip.id || clip.want === 'h264') {
      setClip((c) => ({ ...c, phase: 'error', error: 'This screen couldn’t play the clip.' }))
      return
    }
    needsH264 = true
    void prepare(clip.id, 'h264')
  }
  const playPause = () => {
    const v = videoRef.current
    if (clip.phase === 'idle' || clip.phase === 'error') return startClip()
    if (clip.phase === 'loading') return stopClip()
    if (!v) return
    if (clip.phase === 'ended') { v.currentTime = 0; void v.play().catch(() => {}); return }
    if (v.paused) void v.play().catch(() => {}); else v.pause()
  }
  useEffect(() => {
    // A clip started after the tap's moment may not be allowed sound (iPhone): play it muted then
    const v = videoRef.current
    if (!v || !clip.src) return
    v.muted = !sound
    void v.play().catch(() => { v.muted = true; setSound(false); void v.play().catch(() => {}) })
  }, [clip.src]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (videoRef.current) videoRef.current.muted = !sound; try { localStorage.setItem(SOUND_KEY, sound ? '1' : '0') } catch { /* private mode */ } }, [sound])
  const seek = (e: React.PointerEvent<HTMLDivElement>) => {
    const v = videoRef.current
    if (!v || !clip.dur) return
    const r = e.currentTarget.getBoundingClientRect()
    v.currentTime = Math.min(clip.dur - 0.05, Math.max(0, ((e.clientX - r.left) / r.width) * clip.dur))
    if (clip.phase === 'ended') void v.play().catch(() => {})
  }
  // Leaving an event (another one, Live, another camera) stops its clip
  useEffect(() => () => loadAbort.current?.abort(), [])

  // ── Live ──
  const onLivePhase = useCallback((phase: LivePhase, error: string | null) => setLivePhase({ phase, error }), [])
  useEffect(() => {
    // One quiet retry before showing an error (a waking camera sometimes misses the first try)
    if (live && livePhase.phase === 'error' && !liveRetried.current) { liveRetried.current = true; setLiveTry((n) => n + 1) }
  }, [live, livePhase.phase])
  useEffect(() => {
    setLiveSecs(0)
    if (!live || livePhase.phase !== 'live') return
    const t = setInterval(() => setLiveSecs((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [live, livePhase.phase, liveTry])
  const toggleLive = () => {
    stopClip()
    liveRetried.current = false
    setLivePhase({ phase: 'connecting', error: null })
    setLive((on) => !on)
  }
  const switchCam = (id: string) => {
    if (id === camId) return
    stopClip(); setLive(false); setSel(null); setList(null); setCamId(id)
  }

  // The picked row stays in sight
  useEffect(() => { listRef.current?.querySelector('.evrow.on')?.scrollIntoView({ block: 'nearest' }) }, [ev?.id, filter])

  if (!cam) return null
  const liveErr = live && ((livePhase.phase === 'error' && liveRetried.current) || livePhase.phase === 'ended')
  const waking = live && !liveErr && livePhase.phase !== 'live'
  const day = ev ? dayOf(ev.at) : null
  const rec = ev && !live ? recent(ev.at) : null
  const Icon = ev ? KIND[ev.label] ?? Activity : Video
  const fallbackPic = !ev && !live ? cam.snapshotUrl : null
  const clipNote = list?.clips === 'update' || list?.clips === 'error' || list?.clips === 'none' ? list.note : list?.clips === 'starting' ? 'Reading the HomeBase’s recordings…' : null

  let title: string, time: string, sub: string
  if (live) {
    title = 'Live'
    time = livePhase.phase === 'live' ? mmss(liveSecs) : ''
    sub = liveErr ? (livePhase.error ?? 'Live view ended to save the camera’s battery.') : waking ? 'Waking the camera…' : `${cam.name} · live from the camera`
  } else if (ev) {
    title = ev.label
    time = clockTime(ev.at)
    sub = clip.id === ev.id && clip.phase === 'loading'
      ? (clip.slow ? (clip.want === 'h264' ? 'Converting the clip for this screen…' : 'Still getting the clip from the HomeBase…') : 'Getting the clip from the HomeBase…')
      : clip.id === ev.id && clip.phase === 'error' ? clip.error ?? 'The clip didn’t load.'
      : `${cam.name} · ${day!.word} · ${ev.dur ? `${ev.dur} s clip` : ev.clip ? 'clip' : 'picture only'}`
  } else {
    title = cam.lastEvent ?? 'No motion yet'
    time = cam.lastMotionAt ? clockTime(cam.lastMotionAt) : ''
    sub = list ? `${cam.name} · the latest picture` : 'Loading the events…'
  }

  const mine = clip.id !== null && clip.id === ev?.id && !live
  const loading = mine && clip.phase === 'loading'
  const playing = mine && clip.phase === 'playing'
  const showVideo = mine && !!clip.src && clip.phase !== 'error'
  const btn = !mine || clip.phase === 'idle' ? { icon: Play, word: 'Play clip' }
    : loading ? { icon: Square, word: 'Cancel' }
    : playing ? { icon: Pause, word: 'Pause' }
    : clip.phase === 'ended' ? { icon: RotateCcw, word: 'Play again' }
    : clip.phase === 'error' ? { icon: RotateCcw, word: 'Try again' }
    : { icon: Play, word: 'Play' }
  const groups: { key: number; label: string; items: CameraEvent[] }[] = []
  for (const e of shown) {
    const d = dayOf(e.at)
    const g = groups[groups.length - 1]
    if (g?.key === d.key) g.items.push(e); else groups.push({ key: d.key, label: d.label, items: [e] })
  }

  return (
    <div className="scrim" onClick={onClose}>
      <div className="ww camw" role="dialog" aria-modal aria-label={`${cam.name} camera`} onClick={(e) => e.stopPropagation()}>
        <div className="camhead">
          <div className="segs" role="group" aria-label="Camera">
            {cams.map((c) => <button key={c.id} type="button" className={c.id === cam.id ? 'seg on' : 'seg'} aria-pressed={c.id === cam.id} onClick={() => switchCam(c.id)}>{c.name}</button>)}
          </div>
          <Battery cam={cam} />
          <span className="camsp" />
          <button type="button" className={live ? 'pill livep on' : 'pill livep'} aria-pressed={live} disabled={cam.off} onClick={toggleLive}
            aria-label={live ? 'Live view on. Tap to go back to the events' : `Live view: wakes the ${cam.name} camera`}><i aria-hidden />Live</button>
          <button type="button" className="ib" onClick={onClose} aria-label="Close"><X size={24} strokeWidth={2.4} aria-hidden /></button>
        </div>

        <div className="cambody">
          <div className="camleft">
            <div className="viewer">
              {live ? (
                <>
                  {ev?.pic && livePhase.phase !== 'live' && <img src={ev.pic} alt="" className="dimmed" />}
                  <LiveVideo camera={cam.id} attempt={liveTry} onPhase={onLivePhase} />
                </>
              ) : ev ? (
                <>
                  {ev.pic ? <img src={ev.pic} alt={`${ev.label} at ${clockTime(ev.at)}`} className={loading ? 'dimmed' : ''} style={{ opacity: showVideo && clip.phase !== 'loading' ? 0 : undefined }} />
                    : !showVideo && <div className="nopic"><Video size={44} aria-hidden />{ev.clip ? 'No picture saved. Play the clip to see it.' : 'No picture saved'}</div>}
                  {showVideo && (
                    <video key={clip.src!} ref={videoRef} src={clip.src!} playsInline preload="auto" className="vid"
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget
                        // Sound but no picture: the screen can't decode the video (H.265)
                        if (v.videoWidth === 0) return fallBack()
                        setClip((c) => ({ ...c, dur: v.duration || c.dur }))
                      }}
                      onPlaying={() => setClip((c) => ({ ...c, phase: 'playing' }))}
                      onPause={(e) => { const v = e.currentTarget; if (!v.ended) setClip((c) => (c.phase === 'playing' ? { ...c, phase: 'paused' } : c)) }}
                      onEnded={() => setClip((c) => ({ ...c, phase: 'ended', t: c.dur }))}
                      onTimeUpdate={(e) => { const v = e.currentTarget; setClip((c) => ({ ...c, t: v.currentTime, dur: v.duration || c.dur })) }}
                      onError={fallBack} />
                  )}
                  {ev.clip && <button type="button" className="tap" onClick={playPause} aria-label={playing ? 'Pause the clip' : 'Play the clip'} />}
                </>
              ) : fallbackPic ? <img src={fallbackPic} alt="The latest picture" /> : <div className="nopic"><Video size={44} aria-hidden />No pictures yet</div>}
              {(loading || waking) && <LoaderCircle className="wait spin" size={64} strokeWidth={2.2} aria-label={live ? 'Waking the camera' : 'Getting the clip'} />}
              {liveErr && <button type="button" className="pill again" onClick={() => { liveRetried.current = false; setLiveTry((n) => n + 1) }}><RotateCcw size={20} aria-hidden />{livePhase.phase === 'ended' ? 'Watch again' : 'Try again'}</button>}
            </div>

            <div className="capt">
              <div className="kind">{live ? <i aria-hidden /> : <Icon size={28} strokeWidth={2.2} aria-hidden />}</div>
              <div className="txt">
                <div className="l1"><span className="g lbl">{title}</span>{time && <span className="tm">{time}</span>}{rec && <span className={rec.now ? 'now' : 'dim'}>{rec.text}</span>}</div>
                <div className="l2" aria-live="polite">{sub}</div>
              </div>
              {!live && shown.length > 1 && (
                <div className="navb">
                  <button type="button" className="pill" disabled={at === 0} onClick={() => step(-1)} aria-label="Newer event"><ChevronUp size={20} strokeWidth={2.4} aria-hidden />Newer</button>
                  <button type="button" className="pill" disabled={at >= shown.length - 1} onClick={() => step(1)} aria-label="Older event"><ChevronDown size={20} strokeWidth={2.4} aria-hidden />Older</button>
                </div>
              )}
            </div>

            <div className="tport">
              {live ? (
                <>
                  <button type="button" className="pill go2" onClick={toggleLive}><Square size={18} fill="currentColor" aria-hidden />Back to events</button>
                  <span className="note">Live view keeps the camera awake, which uses its battery.</span>
                </>
              ) : ev?.clip ? (
                <>
                  <button type="button" className="pill go2" onClick={playPause}><btn.icon size={20} fill={btn.icon === Play || btn.icon === Square ? 'currentColor' : 'none'} strokeWidth={2.2} aria-hidden />{btn.word}</button>
                  <div className="bar" onPointerDown={seek} role="progressbar" aria-label="Clip position" aria-valuemin={0} aria-valuemax={Math.round(clip.dur || ev.dur || 0)} aria-valuenow={mine ? Math.round(clip.t) : 0}>
                    <i style={{ width: mine && clip.dur ? `${Math.min(100, (clip.t / clip.dur) * 100)}%` : 0 }} />
                  </div>
                  <span className="tt2">{mine && clip.dur && clip.phase !== 'loading' ? `${mmss(clip.t)} / ${mmss(clip.dur)}` : ev.dur ? mmss(ev.dur) : ''}</span>
                  <button type="button" className="ib snd" onClick={() => setSound((s) => !s)} aria-pressed={sound} aria-label={sound ? 'Sound on. Tap to mute clips' : 'Sound off. Tap to hear clips'}>{sound ? <Volume2 size={22} aria-hidden /> : <VolumeX size={22} aria-hidden />}</button>
                </>
              ) : (
                <span className="note">{ev ? clipNote ?? 'Picture only. No clip was saved for this event.' : clipNote ?? 'New motion shows up here as it happens.'}</span>
              )}
            </div>
          </div>

          <div className="camright">
            <div className="segs" role="group" aria-label="Show">
              <button type="button" className={filter === 'all' ? 'seg on' : 'seg'} aria-pressed={filter === 'all'} onClick={() => { setFilter('all'); pick(null) }}>All</button>
              <button type="button" className={filter === 'people' ? 'seg on' : 'seg'} aria-pressed={filter === 'people'} onClick={() => { setFilter('people'); pick(null) }}>People</button>
            </div>
            <div className="evlist" ref={listRef}>
              {groups.map((g) => (
                <Fragment key={g.key}>
                  <div className="evday">{g.label}</div>
                  {g.items.map((e) => (
                    <button key={e.id} type="button" className={!live && e.id === ev?.id ? 'evrow on' : 'evrow'} aria-current={!live && e.id === ev?.id} onClick={() => pick(e.id)}
                      aria-label={`${e.label}, ${dayOf(e.at).word} at ${clockTime(e.at)}, ${lengthWord(e)}`}>
                      {e.thumb ? <img src={e.thumb} alt="" loading="lazy" /> : <span className="nt"><Video size={24} aria-hidden /></span>}
                      <span className="t"><b>{e.label}</b><span className="m">{clockTime(e.at)} · {lengthWord(e)}</span></span>
                    </button>
                  ))}
                </Fragment>
              ))}
              {list && !shown.length && <div className="evnone">{filter === 'people' ? 'No people in the last 14 days.' : 'No motion saved yet. New motion shows up here as it happens.'}</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
