import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { LoaderCircle, Minus, Pause, Play, Plus, X } from 'lucide-react'
import { loadMaps, mapLook, mapsAuthFailed } from '../../lib/googleMaps'
import { useDark } from '../../lib/theme'

// Rain radar: the last hour from the National Weather Service, in 5-minute
// frames, looping over a Google map centered on the house. Small and hands-off in the
// weather window; tapping it opens it over the whole screen with a timeline and zoom.
//
// Radar pictures: Iowa State University's free tile service (Iowa Environmental
// Mesonet), NEXRAD base reflectivity: "nexrad-n0q-900913" is the latest scan,
// "-m05m" … "-m55m" the ones 5 to 55 minutes older. Fetched only while this is open.
// Map: the Google Maps JavaScript API, with the key from Panel's Configuration tab.

const IEM = 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0'
const FRAMES = 12
const layerName = (i: number) => (i === FRAMES - 1 ? 'nexrad-n0q-900913' : `nexrad-n0q-900913-m${String((FRAMES - 1 - i) * 5).padStart(2, '0')}m`)
/** Each frame shows this long while playing (crossfade included) */
const STEP_MS = 420
/** Blend from one frame into the next */
const FADE_MS = 360
/** Extra steps to rest on the latest frame before looping (about 1.7 s) */
const HOLD_LAST = 4
/** Radar opacity over the map */
const OP = 0.75
/** Start playing anyway if some frames are slow to load */
const LOAD_TIMEOUT_MS = 10_000
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (t: number) => t * t * (3 - 2 * t)

const frameTime = (i: number, base: number) =>
  i === FRAMES - 1 ? 'Now' : new Date(base - (FRAMES - 1 - i) * 5 * 60_000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Where { lat: number; lon: number; mapsKey: string | null }

function useRadar({ lat, lon, mapsKey }: Where, touch: boolean, paused: boolean) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<any>(null)
  const layers = useRef<any[]>([])
  const dark = useDark()
  const [frame, setFrame] = useState(FRAMES - 1)
  const [playing, setPlaying] = useState(() => !reduceMotion())
  const [error, setError] = useState<string | null>(null)
  const [base] = useState(() => Math.floor(Date.now() / 300_000) * 300_000)
  const hold = useRef(0)
  // Which frames have all their tiles for what's on screen; the loop waits for all 12
  const [loaded, setLoaded] = useState<Set<number>>(() => new Set())
  const [timedOut, setTimedOut] = useState(false)
  const [view, setView] = useState(0)
  const ready = loaded.size >= FRAMES || timedOut
  const shown = useRef(FRAMES - 1)

  // The map and the 12 radar frames (all loaded up front, shown one at a time)
  useEffect(() => {
    if (!mapsKey) return
    let gone = false
    const onAuth = () => setError('Google didn’t accept the Maps key. Check google_maps_key, and that the Maps JavaScript API is on for it')
    window.addEventListener('panel-maps-auth', onAuth)
    if (mapsAuthFailed()) onAuth()
    loadMaps(mapsKey).then((gm) => {
      if (gone || !box.current) return
      const m = new gm.Map(box.current, {
        center: { lat, lng: lon }, zoom: 8, minZoom: 4, maxZoom: 12, ...mapLook(document.documentElement.classList.contains('dark')),
        disableDefaultUI: true, gestureHandling: touch ? 'greedy' : 'none', clickableIcons: false, keyboardShortcuts: false,
      })
      map.current = m
      const bust = String(base)
      layers.current = Array.from({ length: FRAMES }, (_, i) => {
        const t = new gm.ImageMapType({
          name: layerName(i), tileSize: new gm.Size(256, 256), opacity: i === FRAMES - 1 ? OP : 0,
          getTileUrl: (c: { x: number; y: number }, z: number) => {
            const n = 1 << z
            if (c.y < 0 || c.y >= n) return null
            return `${IEM}/${layerName(i)}/${z}/${((c.x % n) + n) % n}/${c.y}.png?t=${bust}`
          },
        })
        t.addListener?.('tilesloaded', () => { if (!gone) setLoaded((prev) => (prev.has(i) ? prev : new Set(prev).add(i))) })
        m.overlayMapTypes.push(t)
        return t
      })
      // Zooming or moving needs new tiles: wait for them again before playing on
      const moved = () => { setLoaded(new Set()); setView((v) => v + 1) }
      m.addListener?.('zoom_changed', moved)
      m.addListener?.('dragend', moved)
      // The house
      const dot = (o: object) => new gm.Marker({ position: { lat, lng: lon }, map: m, clickable: false, icon: { path: gm.SymbolPath.CIRCLE, ...o } })
      dot({ scale: 11, strokeColor: '#f7bd45', strokeWeight: 2.5, fillOpacity: 0 })
      dot({ scale: 5, fillColor: '#ffffff', fillOpacity: 1, strokeColor: '#15212b', strokeWeight: 2 })
    }).catch((e) => { if (!gone) setError(e instanceof Error ? e.message : 'Couldn’t load Google Maps') })
    return () => { gone = true; window.removeEventListener('panel-maps-auth', onAuth); layers.current = []; map.current = null }
  }, [mapsKey, lat, lon, base, touch])

  useEffect(() => { map.current?.setOptions(mapLook(dark)) }, [dark])

  // Never wait forever: if some frames are slow, play what's there after 10 s
  useEffect(() => {
    if (!mapsKey) return
    setTimedOut(false)
    const t = setTimeout(() => setTimedOut(true), LOAD_TIMEOUT_MS)
    return () => clearTimeout(t)
  }, [mapsKey, view])

  // Crossfade from the frame on screen into the new one: the new frame fades in
  // first and the old one fades out a little behind it, so the rain never dims mid-blend
  useEffect(() => {
    const ls = layers.current
    const from = shown.current, to = frame
    shown.current = to
    if (!ls.length) return
    const snap = () => ls.forEach((t, i) => t.setOpacity(i === to ? OP : 0))
    if (from === to || reduceMotion()) { snap(); return }
    ls.forEach((t, i) => { if (i !== from && i !== to) t.setOpacity(0) })
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / FADE_MS)
      ls[to].setOpacity(OP * ease(Math.min(1, p * 1.6)))
      ls[from].setOpacity(OP * (1 - ease(Math.max(0, (p - 0.35) / 0.65))))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); snap() }
  }, [frame])

  // Play once every frame has loaded: step through the hour, rest on the latest frame, loop
  useEffect(() => {
    if (!playing || !ready || paused) return
    const t = setInterval(() => {
      if (document.hidden) return
      setFrame((f) => {
        if (f === FRAMES - 1 && hold.current < HOLD_LAST) { hold.current++; return f }
        hold.current = 0
        return (f + 1) % FRAMES
      })
    }, STEP_MS)
    return () => clearInterval(t)
  }, [playing, ready, paused])

  const zoom = useCallback((d: number) => { const m = map.current; if (m) m.setZoom(m.getZoom() + d) }, [])
  return { box, frame, setFrame, playing, setPlaying, error, base, ready, loaded: loaded.size, zoom }
}

/** In the weather window: plays by itself, no touches (tapping it opens the full one) */
export function RadarMini(p: Where & { paused: boolean; onOpen: () => void }) {
  const r = useRadar(p, false, p.paused)
  if (!p.mapsKey || r.error) {
    return <button type="button" className="mapnote" onClick={p.onOpen}><b>{p.mapsKey ? 'The radar isn’t loading' : 'Radar needs a Google Maps key'}</b><span className="dim">{r.error ?? 'Tap for the steps'}</span></button>
  }
  return (
    <>
      <div ref={r.box} className="minimap" aria-hidden="true" />
      <span className="maptime">{r.ready ? frameTime(r.frame, r.base) : 'Loading…'}</span>
      <button type="button" className="wxall" aria-label="Open the full radar" onClick={p.onOpen} />
    </>
  )
}

const step = 'grid grid-cols-[32px_minmax(0,1fr)] gap-3', num = 'flex h-8 w-8 items-center justify-center rounded-full bg-weather-dim text-[17px] font-semibold text-weather'
function NoKey() {
  return (
    <div className="mx-auto flex h-full max-w-[720px] flex-col justify-center gap-4 overflow-y-auto p-6 text-[17px] leading-relaxed">
      <p className="font-display text-[24px] font-semibold">Radar needs a Google Maps key (one time, free for home use)</p>
      <div className={step}><span className={num}>1</span><span>Google Cloud Console → the <b>Home Assistant Dashboard</b> project → APIs &amp; Services → Library → turn on <b>Maps JavaScript API</b>. (Google asks for a billing account on the project; the free monthly allowance covers a home dashboard.)</span></div>
      <div className={step}><span className={num}>2</span><span>Credentials → Create credentials → <b>API key</b>. Restrict it to the Maps JavaScript API, and to the website {window.location.origin}/*.</span></div>
      <div className={step}><span className={num}>3</span><span>Home Assistant → Settings → Apps → Panel → Configuration: paste it into <b>google_maps_key</b>, Save, restart Panel.</span></div>
    </div>
  )
}

/** Over the whole screen: pinch or +/− to zoom, tap the timeline to stop on a frame */
export function RadarFull({ place, onClose, ...where }: Where & { place: string; onClose: () => void }) {
  const r = useRadar(where, true, false)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [onClose])
  const pick = (i: number) => { r.setPlaying(false); r.setFrame(i) }
  const glass = 'bg-surface/92 text-ink shadow-[0_8px_30px_rgba(0,0,0,.25)]'
  return createPortal(
    <div data-sheet role="dialog" aria-modal aria-label="Rain radar" className="sheet-backdrop fixed inset-0 z-50 bg-bg text-ink" onClick={(e) => e.stopPropagation()}>
      {where.mapsKey ? <div ref={r.box} className="absolute inset-0" /> : <NoKey />}
      <div className={`absolute left-5 top-5 flex h-14 items-center gap-3 rounded-full px-6 text-[20px] font-semibold ${glass}`}>Radar<span className="text-[17px] font-medium text-ink-dim">{place}, past hour</span></div>
      <button onClick={onClose} aria-label="Close radar" className={`absolute right-5 top-5 flex h-14 w-14 items-center justify-center rounded-full ${glass}`}><X size={26} strokeWidth={2.3} aria-hidden /></button>
      {where.mapsKey && !r.error && (
        <>
          <div className={`absolute right-5 top-24 flex flex-col overflow-hidden rounded-full ${glass}`}>
            <button onClick={() => r.zoom(1)} aria-label="Zoom in" className="flex h-14 w-14 items-center justify-center active:bg-lift"><Plus size={24} strokeWidth={2.3} aria-hidden /></button>
            <button onClick={() => r.zoom(-1)} aria-label="Zoom out" className="flex h-14 w-14 items-center justify-center active:bg-lift"><Minus size={24} strokeWidth={2.3} aria-hidden /></button>
          </div>
          {!r.ready && (
            <div role="status" className={`pointer-events-none absolute left-1/2 top-24 flex h-12 -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-full px-5 text-[17px] font-medium ${glass}`}>
              <LoaderCircle size={20} className="animate-spin text-weather" aria-hidden />Loading {r.loaded} of {FRAMES}
            </div>
          )}
          <div className={`absolute inset-x-5 bottom-6 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[30px] py-3.5 pl-3.5 pr-6 ${glass}`}>
            <button onClick={() => r.setPlaying((x) => !x)} aria-label={r.playing ? 'Pause' : 'Play'} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-ink text-on-ink">
              {r.playing ? <Pause size={24} fill="currentColor" aria-hidden /> : <Play size={24} fill="currentColor" className="ml-1" aria-hidden />}
            </button>
            <div className="relative h-14 min-w-[230px] flex-1 text-[17px]">
              <span className="absolute left-0 top-0 text-ink-dim" style={{ opacity: r.frame < 2 ? 0 : 1 }}>{frameTime(0, r.base)}</span>
              <span className="absolute top-0 -translate-x-1/2 whitespace-nowrap font-semibold tabular-nums" style={{ left: `${Math.min(95, Math.max(4, ((r.frame + 0.5) / FRAMES) * 100))}%` }}>{frameTime(r.frame, r.base)}</span>
              <span className="absolute right-0 top-0 text-ink-dim" style={{ opacity: r.frame > FRAMES - 3 ? 0 : 1 }}>Now</span>
              <div className="absolute inset-x-0 top-[22px] grid grid-cols-12 gap-1" role="group" aria-label="Radar time">
                {Array.from({ length: FRAMES }, (_, i) => (
                  <button key={i} onClick={() => pick(i)} aria-label={`Show ${frameTime(i, r.base)}`} aria-pressed={i === r.frame} className="flex h-[34px] items-center">
                    <span className="block h-2 w-full rounded-full" style={{ background: i < r.frame ? 'var(--color-weather)' : i === r.frame ? 'var(--color-ink)' : 'var(--color-lift-strong)' }} />
                  </button>
                ))}
              </div>
            </div>
            <span className="flex shrink-0 items-center gap-2.5 text-[17px] text-ink-dim">Light<span className="h-2 w-[130px] rounded-full" style={{ background: 'linear-gradient(90deg,#3fbf5a,#f2d14e,#f08a3c,#e8483f)' }} />Heavy</span>
          </div>
        </>
      )}
      {r.error && <div className="absolute inset-x-5 top-24 rounded-[22px] bg-amber-dim px-5 py-4 text-[17px]">{r.error}</div>}
    </div>,
    document.body,
  )
}
