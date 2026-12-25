import { useEffect, useRef, useState } from 'react'
import { loadMaps, mapLook, mapsAuthFailed } from '../../lib/googleMaps'
import { PICS } from '../../lib/pics'
import { useDark } from '../../lib/theme'
import type { Tesla } from '../../types'

// A live Google map of the Tesla: the car itself (seen from above, turned the way it's
// heading), home, the trail of this drive (dotted) and, while navigating home, Google's
// route with a light running homeward. On the Home page's Tesla tile it takes no touches
// and keeps everything in view; on the Tesla page it's the full map (drag, zoom, and a
// Follow button that keeps the car in view).

/* eslint-disable @typescript-eslint/no-explicit-any */
type LL = { lat: number; lon: number }
const ll = (p: LL) => ({ lat: p.lat, lng: p.lon })
const LINE = { dark: { route: '#5aa8ff', casing: '#10202b', glow: 0.24 }, light: { route: '#1f6bd0', casing: '#ffffff', glow: 0 } }

export interface MapPad { top: number; right: number; bottom: number; left: number }
export interface LiveCarMapHandle { zoom: (by: number) => void }

/** An HTML pin on the map: it can hold the car's picture, a halo and headlights, which a plain marker can't */
function pinMaker(gm: any) {
  return class Pin extends gm.OverlayView {
    el: HTMLElement
    at: LL | null = null
    glide = 0
    constructor(el: HTMLElement) { super(); this.el = el; el.style.position = 'absolute'; el.style.display = 'none' }
    onAdd() { (this as any).getPanes().overlayMouseTarget.appendChild(this.el) }
    onRemove() { this.el.remove() }
    draw() {
      const p = this.at && (this as any).getProjection()?.fromLatLngToDivPixel(new gm.LatLng(this.at.lat, this.at.lon))
      this.el.style.display = p ? '' : 'none'
      if (p) { this.el.style.left = `${p.x}px`; this.el.style.top = `${p.y}px` }
    }
    /** The pin slides to a new place (but not while the map itself is moved or zoomed) */
    move(at: LL | null) {
      const had = this.at
      this.at = at
      if (had && at && (had.lat !== at.lat || had.lon !== at.lon)) {
        this.el.classList.add('glide')
        clearTimeout(this.glide)
        this.glide = window.setTimeout(() => this.el.classList.remove('glide'), 1100)
      }
      if ((this as any).getProjection?.()) this.draw()
    }
  }
}

const HOUSE = '<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'

export function LiveCarMap({ t, mapsKey, mode, follow = true, pad, onUserMove, onError, handle, className = '' }: {
  t: Tesla
  mapsKey: string
  /** card: no touch, fits the car + home + route; page: full map */
  mode: 'card' | 'page'
  /** Keep the car (and the way home) in view as it moves */
  follow?: boolean
  /** Room to leave at the edges for what's drawn over the map */
  pad: MapPad
  /** The map was dragged (the page turns Follow off) */
  onUserMove?: () => void
  /** Google refused the key or didn't load: show something else */
  onError?: (why: string) => void
  handle?: (h: LiveCarMapHandle | null) => void
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const parts = useRef<any>({})
  const lastFit = useRef<{ at: LL; route: number } | null>(null)
  const dark = useDark()
  const [ready, setReady] = useState(false)
  const [size, setSize] = useState(0)
  // Re-frame when the map changes size (rotation, page layout settling)
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let last = ''
    const ro = new ResizeObserver(() => {
      const now = `${el.clientWidth}x${el.clientHeight}`
      if (now !== last) { last = now; lastFit.current = null; setSize((n) => n + 1) }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const cb = useRef({ onUserMove, onError })
  cb.current = { onUserMove, onError }

  // Make the map once
  useEffect(() => {
    let gone = false
    const onAuth = () => cb.current.onError?.('Google didn’t accept the Maps key')
    window.addEventListener('panel-maps-auth', onAuth)
    if (mapsAuthFailed()) onAuth()
    loadMaps(mapsKey).then((gm) => {
      if (gone || !box.current) return
      const start = t.location ?? t.home ?? { lat: 33.427, lon: -117.612 }
      const map = new gm.Map(box.current, {
        center: ll(start), zoom: 14, ...mapLook(dark),
        disableDefaultUI: true, clickableIcons: false, keyboardShortcuts: false,
        gestureHandling: mode === 'card' ? 'none' : 'greedy',
      })
      const line = (o: any) => new gm.Polyline({ map, clickable: false, ...o })
      const Pin = pinMaker(gm)
      const carEl = document.createElement('div')
      carEl.className = 'mapcar'
      carEl.innerHTML = `<div class="halo"></div><div class="turn"><div class="beam"></div><img src="${PICS.carMark}" alt=""></div>`
      const homeEl = document.createElement('div')
      homeEl.className = 'maphome'
      homeEl.innerHTML = HOUSE
      const home = new Pin(homeEl), car = new Pin(carEl)
      ;(home as any).setMap(map); (car as any).setMap(map)
      parts.current = {
        gm, map, home, car, carEl, turn: carEl.querySelector('.turn'), degrees: 0,
        trail: line({ strokeOpacity: 0, zIndex: 1 }),
        glow: line({ strokeWeight: 18, zIndex: 2 }),
        casing: line({ strokeWeight: 12, zIndex: 3 }),
        route: line({ strokeOpacity: 1, strokeWeight: 6.5, zIndex: 4 }),
      }
      if (mode === 'page') map.addListener('dragstart', () => cb.current.onUserMove?.())
      handle?.({ zoom: (by) => map.setZoom((map.getZoom() ?? 14) + by) })
      setReady(true)
    }).catch((e) => cb.current.onError?.(e instanceof Error ? e.message : 'Couldn’t load Google Maps'))
    return () => { gone = true; window.removeEventListener('panel-maps-auth', onAuth); handle?.(null); parts.current = {}; setReady(false) }
  }, [mapsKey, mode]) // eslint-disable-line react-hooks/exhaustive-deps

  // Colors for light and dark
  useEffect(() => {
    const p = parts.current
    if (!ready || !p.map) return
    const c = dark ? LINE.dark : LINE.light
    p.map.setOptions(mapLook(dark))
    p.route.setOptions({ strokeColor: c.route })
    p.casing.setOptions({ strokeColor: c.casing, strokeOpacity: dark ? 0.8 : 0.95 })
    p.glow.setOptions({ strokeColor: c.route, strokeOpacity: c.glow })
    p.trail.setOptions({ icons: [{ icon: { path: p.gm.SymbolPath.CIRCLE, scale: 2, fillColor: c.route, fillOpacity: 0.75, strokeOpacity: 0 }, offset: '0', repeat: '9px' }] })
  }, [ready, dark])

  // The light that runs along the route, from the car to home
  const hasRoute = !!t.routeAhead?.length
  useEffect(() => {
    const p = parts.current
    if (!ready || !hasRoute || !p.route || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const light = { path: 'M 0,-9 0,9', strokeColor: '#ffffff', strokeOpacity: 0.9, strokeWeight: 3.6, scale: 1 }
    const t0 = Date.now()
    const timer = setInterval(() => {
      if (document.hidden) return
      p.route.set('icons', [{ icon: light, offset: `${(((Date.now() - t0) % 2800) / 28).toFixed(1)}%` }])
    }, 90)
    return () => { clearInterval(timer); p.route.set('icons', []) }
  }, [ready, hasRoute])

  // Keep the drawing up to date
  const loc = t.location
  useEffect(() => {
    const p = parts.current
    if (!ready || !p.map) return
    const { gm, map } = p
    const route = t.routeAhead ?? null
    const trail = t.trail ?? null
    const path = route ? route.map(ll) : []
    p.route.setPath(path); p.casing.setPath(path); p.glow.setPath(path)
    p.trail.setPath(trail ? trail.map(ll) : [])
    // At home the car's own picture is enough; the house would sit right on top of it
    p.home.move(loc && t.home && !t.driving && dist(loc, t.home) < 80 ? null : t.home ?? null)
    p.car.move(loc ?? null)
    p.carEl.classList.toggle('parked', !t.driving)
    if (p.turn) {
      const h = t.heading ?? null
      // The short way around, so 350° to 10° turns 20°, not 340°
      if (h !== null) p.degrees += ((h - p.degrees) % 360 + 540) % 360 - 180
      p.turn.style.transform = `rotate(${p.degrees}deg)`
    }
    if (!follow || !loc) { lastFit.current = null; return }

    // Navigating home: keep the car, home and the route in view. Otherwise follow the car.
    const showHome = !!t.enRouteHome && !!t.home
    if (showHome) {
      const moved = !lastFit.current || dist(lastFit.current.at, loc) > 150 || lastFit.current.route !== (route?.length ?? 0)
      if (!moved) return
      const b = new gm.LatLngBounds()
      b.extend(ll(loc)); b.extend(ll(t.home!))
      for (const pt of route ?? []) b.extend(ll(pt))
      map.fitBounds(b, pad)
      lastFit.current = { at: loc, route: route?.length ?? 0 }
    } else {
      lastFit.current = null
      map.panTo(ll(loc))
      if (mode === 'card' && (map.getZoom() ?? 0) < 13) map.setZoom(14)
    }
  }, [ready, loc?.lat, loc?.lon, t.driving, t.heading, t.routeAhead, t.trail, t.home, t.enRouteHome, follow, mode, size]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className={className} aria-hidden={mode === 'card' || undefined} />
}

function dist(a: LL, b: LL) {
  const rad = Math.PI / 180, R = 6371000
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
