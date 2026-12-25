import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
import { Link } from 'react-router-dom'
import { useHome } from '../lib/useHome'
import { categories } from '../lib/categories'
import { statusItems, type StatusItem } from '../lib/statusItems'
import { useMore } from '../lib/useMore'
import { HOME } from '../config/home'
import { AppSheet } from './AppSheet'
import { RangePopup } from './connections/RangePopup'
import { CalendarClock, Car, Droplets, Lightbulb, Music, PawPrint, Rocket, ShoppingCart, Thermometer, TriangleAlert, Trophy, UserRound, Video, type LucideIcon } from 'lucide-react'
import { VacIcon } from './home/icons'
import type { Category } from '../types'

/** Twilight's own night-sky navy, behind the app while it loads */
const NAVY = '#070a1c'

/** Range chip (1.36.0): solid red the whole time the oven or cooktop is on */
export const RANGE_RED = '#e5484d'

export function Flame({ size = 15, color = '#ffffff' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden className="shrink-0">
      <path d="M12 2.5c.6 3-1.8 4.6-3.3 6.6C7.3 11 6.5 12.8 6.5 15a5.5 5.5 0 0 0 11 0c0-2.4-1.2-4.2-2.4-5.6-.3 1.4-1 2.4-2 2.9.4-3.4-.4-6.9-1.1-9.8z" />
    </svg>
  )
}

/** Which app a chip opens in the pop-up */
type Open = { url: string; app: 'twilight' | 'brief'; subtitle: string }

// Device pages that exist; other alert categories open the full alert list
const PAGES = new Set(['climate', 'lights', 'cameras', 'vacuum', 'irrigation', 'vehicles', 'sonos'])

/** Re-check the time every minute, so finished events drop off on their own */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

/**
 * The status chips in the header: device alerts, calendar items, games from The
 * Brief and launches from Twilight. They slide sideways when there are more than
 * fit, and a chip swiped up goes away.
 */
export function StatusBar({ onOpenPlanner }: { onOpenPlanner: () => void }) {
  const { data, send } = useHome()
  const now = useNow()
  // Chips swiped away on this screen, hidden right away (the server's list catches up a moment later)
  const [mine, setMine] = useState<ReadonlySet<string>>(() => new Set())
  const all = useMemo(() => (data ? statusItems(data, now, mine) : []), [data, now, mine])
  // "Hidden · Undo" for about 4 s after a swipe (Undo only; no list of hidden chips)
  const [undo, setUndo] = useState<{ key: string; text: string } | null>(null)
  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 4000)
    return () => clearTimeout(t)
  }, [undo])
  const dismiss = useCallback((it: StatusItem) => {
    if (!it.key) return
    const key = it.key
    setMine((m) => new Set(m).add(key))
    setUndo({ key, text: [it.label, it.text].filter(Boolean).join(' ') })
    void send('status/dismiss', { key }, { quiet: true }).then((ok) => {
      if (!ok) setMine((m) => { const n = new Set(m); n.delete(key); return n })
    })
  }, [send])
  const undoDismiss = useCallback(() => {
    if (!undo) return
    const key = undo.key
    setUndo(null)
    setMine((m) => { const n = new Set(m); n.delete(key); return n })
    void send('status/dismiss', { key, undo: true })
  }, [undo, send])
  useEffect(() => {
    const server = new Set(data?.dismissedChips ?? [])
    if ([...mine].some((k) => server.has(k))) setMine((m) => new Set([...m].filter((k) => !server.has(k))))
  }, [data?.dismissedChips, mine])
  // The range chip is pinned in front of the sideways-scrolling chips: always visible
  const range = all.find((i) => i.kind === 'range') ?? null
  const items = all.filter((i) => i.kind !== 'range')
  const [open, setOpen] = useState<Open | null>(null)
  const row = useRef<HTMLDivElement>(null)
  const more = useMore(row, items.length)
  const [rangeOpen, setRangeOpen] = useState(false)
  if (!data) return null

  return (
    <>
      <div className="chipbar">
        {range && <RangeChip item={range} onOpen={() => setRangeOpen(true)} />}
        {/* "Hidden · Undo": pinned beside the scrolling chips so it shows wherever the swiped chip was */}
        {undo && (
          <button type="button" role="status" className="chip undo" onClick={undoDismiss} aria-label={`Undo hiding ${undo.text}`}>
            <span className="dim">Hidden</span><b>Undo</b>
          </button>
        )}
        <div ref={row} className={`chips status-bar${more}`} role="list" aria-label="Today and upcoming">
          {items.map((it) => (
            <SwipeUp key={it.id} onDismiss={it.key ? () => dismiss(it) : undefined}>
              <Chip item={it} onOpenPlanner={onOpenPlanner} onOpenApp={setOpen} />
            </SwipeUp>
          ))}
        </div>
      </div>
      {rangeOpen && <RangePopup onClose={() => setRangeOpen(false)} />}
      {open && (
        <AppSheet url={open.url} title={open.app === 'twilight' ? 'Twilight' : 'The Brief'} subtitle={open.subtitle}
          icon={open.app === 'twilight' ? <Rocket size={26} strokeWidth={2.1} aria-hidden /> : <Trophy size={26} strokeWidth={2.1} aria-hidden />}
          background={open.app === 'twilight' ? NAVY : undefined}
          onClose={() => setOpen(null)} />
      )}
    </>
  )
}

/** The range chip: solid red, flame, can't be dismissed. Lost contact: red dashed outline. Tap = Range window */
function RangeChip({ item, onOpen }: { item: StatusItem; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={`${item.text}. Open the range`} className={item.lost ? 'chip lost' : 'chip hot range-chip'}>
      <span className="chip-i"><Flame size={20} color="currentColor" /></span>
      <span className="chip-t">{item.text}</span>
    </button>
  )
}

/** One picture per kind of chip; alerts use their device's */
const ALERT_ICON: Partial<Record<Category, LucideIcon>> = {
  climate: Thermometer, lights: Lightbulb, cameras: Video, irrigation: Droplets, vehicles: Car, sonos: Music, calendar: CalendarClock, list: ShoppingCart,
}
function ChipIcon({ item }: { item: StatusItem }) {
  const p = { size: 20, strokeWidth: 2.1, 'aria-hidden': true } as const
  switch (item.kind) {
    case 'calendar': return <CalendarClock {...p} style={{ color: 'var(--cal)' }} />
    case 'sports': return <Trophy {...p} style={{ color: 'var(--dim)' }} />
    case 'launch': return <Rocket {...p} style={{ color: 'var(--launch)' }} />
    case 'quickrun': return <Droplets {...p} style={{ color: 'var(--irr)' }} />
    case 'vacrun': return <VacIcon size={20} strokeWidth={2.1} />
    case 'motion': {
      const I = /person|face/i.test(item.text) ? UserRound : /car|vehicle/i.test(item.text) ? Car : /pet|dog|cat/i.test(item.text) ? PawPrint : Video
      return <I {...p} style={{ color: 'var(--cam)' }} />
    }
  }
  if (item.category === 'vacuum') return /water|mop/i.test(item.text) ? <Droplets {...p} /> : <VacIcon size={20} strokeWidth={2.1} />
  const I = (item.category && ALERT_ICON[item.category]) ?? TriangleAlert
  return <I {...p} />
}

function Chip({ item, onOpenPlanner, onOpenApp }: { item: StatusItem; onOpenPlanner: () => void; onOpenApp: (o: Open) => void }) {
  const launch = item.kind === 'launch'
  // Amber: device alerts, a waiting quick run, and someone in front of a camera right now
  const cls = `chip${item.kind === 'alert' || item.warn || (item.kind === 'motion' && !item.label) ? ' warn' : ''}`
  const body = (
    <>
      <span className="chip-i"><ChipIcon item={item} /></span>
      <span className="chip-t">{item.label && <b>{item.label} </b>}{item.text}</span>
      {item.detail && <span className="dim">{item.detail}</span>}
    </>
  )

  if (item.kind === 'calendar') {
    return <button type="button" role="listitem" onClick={onOpenPlanner} className={cls}>{body}</button>
  }
  if (item.kind === 'sports' || launch) {
    const href = item.href ?? (launch ? HOME.statusBar.twilightUrl : HOME.statusBar.briefUrl)
    const subtitle = [item.label, item.text].filter(Boolean).join(', ')
    return href
      ? <button type="button" role="listitem" onClick={() => onOpenApp({ url: href, app: launch ? 'twilight' : 'brief', subtitle })} className={cls}>{body}</button>
      : <span role="listitem" className={cls}>{body}</span>
  }
  if (item.external) {
    // Opens in a new tab (Home Assistant's own page, e.g. to restart the eufy bridge)
    return <a role="listitem" href={item.external} target="_blank" rel="noopener noreferrer" className={cls}>{body}</a>
  }
  const to = (item.kind === 'motion' || item.kind === 'quickrun' || item.kind === 'vacrun') && item.href ? item.href : item.category && PAGES.has(item.category) ? categories[item.category].path : '/alerts'
  return <Link role="listitem" to={to} className={cls}>{body}</Link>
}

/**
 * Swipe a chip up to dismiss it (1.37.0). Mostly-sideways drags stay the bar's normal
 * scroll (touch-action pan-x); mostly-upward drags lift the chip, which follows the
 * finger and fades. Past 28 px (there isn't much room above it), or a quick upward flick, it goes; otherwise it springs
 * back. A tap still opens the chip. No onDismiss (shouldn't happen) = a small bounce.
 */
function SwipeUp({ children, onDismiss }: { children: React.ReactNode; onDismiss?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const g = useRef<{ id: number; x: number; y: number; t: number; lifting: boolean; moved: boolean } | null>(null)
  const [dy, setDy] = useState(0)
  const [phase, setPhase] = useState<'idle' | 'drag' | 'back' | 'leave'>('idle')
  const [width, setWidth] = useState<number | null>(null)
  const blockClick = useRef(false)

  const down = (e: React.PointerEvent) => {
    if (phase === 'leave' || (e.pointerType === 'mouse' && e.button !== 0)) return
    g.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), lifting: false, moved: false }
  }
  const move = (e: React.PointerEvent) => {
    const s = g.current
    if (!s || s.id !== e.pointerId) return
    const up = s.y - e.clientY, side = Math.abs(e.clientX - s.x)
    if (!s.lifting) {
      if (side > 8 && side > up) { g.current = null; return } // sideways: the bar scrolls
      if (up > 6 && up > side) {
        s.lifting = true
        try { ref.current?.setPointerCapture(e.pointerId) } catch { /* ignore */ }
        setPhase('drag')
      } else return
    }
    s.moved = true
    setDy(Math.max(0, onDismiss ? up : Math.min(up, 10)))
  }
  const up = (e: React.PointerEvent) => {
    const s = g.current
    g.current = null
    if (!s || s.id !== e.pointerId || !s.lifting) return
    blockClick.current = s.moved
    const dist = s.y - e.clientY
    const speed = dist / Math.max(1, performance.now() - s.t)
    if (onDismiss && (dist > 28 || (dist > 12 && speed > 0.5))) {
      setWidth(ref.current?.offsetWidth ?? null)
      setPhase('leave')
      requestAnimationFrame(() => requestAnimationFrame(() => setWidth(0)))
      setTimeout(onDismiss, 220)
    } else {
      setPhase('back'); setDy(0)
    }
  }
  const cancel = () => { if (g.current?.lifting) { setPhase('back'); setDy(0) } g.current = null }

  const leaving = phase === 'leave'
  const style: React.CSSProperties = {
    touchAction: 'pan-x',
    transform: leaving ? 'translateY(-48px)' : dy ? `translateY(${-dy}px)` : undefined,
    opacity: leaving ? 0 : dy ? Math.max(0.25, 1 - dy / 90) : undefined,
    transition: phase === 'drag' ? 'none' : 'transform 200ms ease-out, opacity 200ms ease-out, max-width 220ms ease-out, margin 220ms ease-out',
    maxWidth: width !== null ? width : undefined,
    overflow: leaving ? 'hidden' : undefined,
    marginRight: leaving && width === 0 ? -9 : undefined, // closes the bar's gap too
  }
  return (
    <div ref={ref} className="shrink-0 select-none" style={style}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
      onTransitionEnd={() => { if (phase === 'back') setPhase('idle') }}
      onClickCapture={(e) => { if (blockClick.current) { blockClick.current = false; e.preventDefault(); e.stopPropagation() } }}
      onDragStart={(e) => e.preventDefault()}>
      {children}
    </div>
  )
}
