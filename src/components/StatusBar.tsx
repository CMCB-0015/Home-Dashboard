import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
import { Link } from 'react-router-dom'
import { useHome } from '../lib/useHome'
import { categories } from '../lib/categories'
import { statusItems, type StatusItem } from '../lib/statusItems'
import { HOME } from '../config/home'
import { AppSheet } from './AppSheet'
import { RangePopup } from './connections/RangePopup'
import { Clock } from 'lucide-react'

const AMBER = 'var(--color-weather)'
const DOT: Record<StatusItem['kind'], string> = { range: '#ffffff', alert: AMBER, calendar: 'var(--color-calendar)', sports: 'var(--color-ink)', launch: '#cfdaff', motion: 'var(--color-cameras)', quickrun: 'var(--color-irrigation)', vacrun: 'var(--color-vacuum)' }

/** Launch chips (Option A, Nov 3, 2026): filled with Twilight's night-sky navy, pale star */
const NAVY = '#070a1c'
const NAVY_EDGE = '#2a3a68'
const STAR = '#cfdaff'

/** Range chip (1.36.0): solid red the whole time the oven or cooktop is on */
export const RANGE_RED = '#e5484d'

export function Flame({ size = 15, color = '#ffffff' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden className="shrink-0">
      <path d="M12 2.5c.6 3-1.8 4.6-3.3 6.6C7.3 11 6.5 12.8 6.5 15a5.5 5.5 0 0 0 11 0c0-2.4-1.2-4.2-2.4-5.6-.3 1.4-1 2.4-2 2.9.4-3.4-.4-6.9-1.1-9.8z" />
    </svg>
  )
}

function Star({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden className="shrink-0">
      <path d="M5 0 L6.1 3.9 L10 5 L6.1 6.1 L5 10 L3.9 6.1 L0 5 L3.9 3.9 Z" fill={STAR} />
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
 * The status bar (Option B, swipeable chips) under the header on the Home
 * page: device alerts, Family calendar items and games from The Brief. Slides
 * sideways when there are more chips than fit. Replaces the old activity strip.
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
    setUndo({ key, text: it.text })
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
  const [rangeOpen, setRangeOpen] = useState(false)
  if (!data) return null

  return (
    <>
    <div className="-mx-5 flex items-start gap-2 px-5 md:-mx-8 md:px-8">
    {range && <RangeChip item={range} onOpen={() => setRangeOpen(true)} />}
    {/* "Hidden · Undo": pinned beside the scrolling chips so it shows wherever the swiped chip was */}
    {undo && (
      <span role="status" className="flex h-10 shrink-0 items-center gap-1 rounded-full border border-dashed border-edge pl-4 pr-1 text-xs text-ink-dim">
        Hidden
        <button onClick={undoDismiss} aria-label={`Undo hiding ${undo.text}`} className="flex h-10 items-center rounded-full px-3 font-semibold text-ink hover:text-[var(--color-calendar)]">Undo</button>
      </span>
    )}
    <div className="status-bar flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1" role="list" aria-label="Today and upcoming">
      {items.map((it) => (
        <SwipeUp key={it.id} onDismiss={it.key ? () => dismiss(it) : undefined}>
          <Chip item={it} onOpenPlanner={onOpenPlanner} onOpenApp={setOpen} />
        </SwipeUp>
      ))}
      {!items.length && !range && !undo && (
        <span role="listitem" className="flex h-10 shrink-0 items-center gap-2 rounded-full border border-edge bg-surface px-4 text-xs text-ink-faint">
          Nothing else on today
        </span>
      )}
    </div>
    </div>
    {rangeOpen && <RangePopup onClose={() => setRangeOpen(false)} />}
    {open && (
      <AppSheet url={open.url} title={open.app === 'twilight' ? 'Twilight' : 'The Brief'} subtitle={open.subtitle}
        icon={open.app === 'twilight' ? <Star size={12} /> : undefined}
        background={open.app === 'twilight' ? NAVY : undefined}
        onClose={() => setOpen(null)} />
    )}
    </>
  )
}

/** The range chip: solid red, flame, can't be dismissed. Lost contact: red dashed outline. Tap = Range window */
function RangeChip({ item, onOpen }: { item: StatusItem; onOpen: () => void }) {
  return (
    <button onClick={onOpen} aria-label={`${item.text}. Open the range`}
      className={`flex h-10 max-w-[60vw] shrink-0 items-center gap-2 rounded-full border px-4 text-xs font-semibold ${item.lost ? '' : 'range-chip'}`}
      style={item.lost
        ? { borderColor: RANGE_RED, borderStyle: 'dashed', borderWidth: 1.5, background: 'rgba(229,72,77,0.12)', color: '#ff9a9a' }
        : { borderColor: RANGE_RED, background: RANGE_RED, color: '#ffffff' }}>
      <Flame color={item.lost ? '#ff9a9a' : '#ffffff'} />
      <span className="truncate">{item.text}</span>
    </button>
  )
}

function Chip({ item, onOpenPlanner, onOpenApp }: { item: StatusItem; onOpenPlanner: () => void; onOpenApp: (o: Open) => void }) {
  const alert = item.kind === 'alert'
  const launch = item.kind === 'launch'
  const cls = `flex h-10 max-w-[80vw] shrink-0 snap-start items-center gap-2 rounded-full border px-4 text-xs transition-colors ${launch ? 'hover:brightness-125' : 'bg-surface hover:bg-surface-raised'}`
  const style: React.CSSProperties = launch
    ? { background: NAVY, borderColor: NAVY_EDGE, boxShadow: '0 0 14px -4px rgba(120,150,230,0.35)' }
    : item.kind === 'motion'
      ? { borderColor: 'var(--color-cameras)', background: 'color-mix(in srgb, var(--color-cameras) 14%, var(--color-surface))' }
      : item.kind === 'quickrun' || item.kind === 'vacrun'
        ? { borderColor: item.warn ? AMBER : `color-mix(in srgb, var(--color-${item.kind === 'vacrun' ? 'vacuum' : 'irrigation'}) 60%, transparent)` }
        : { borderColor: alert ? AMBER : 'var(--color-edge)' }
  const body = (
    <>
      {launch
        ? <Star />
        : item.kind === 'quickrun' || item.kind === 'vacrun'
          ? (item.warn
            ? <span style={{ background: AMBER, boxShadow: `0 0 6px ${AMBER}` }} className="h-2 w-2 shrink-0 rounded-full" />
            : <Clock size={14} strokeWidth={2.2} aria-hidden className="shrink-0" style={{ color: item.kind === 'vacrun' ? '#c9d2db' : 'var(--color-irrigation)' }} />)
        : <span style={{ background: DOT[item.kind], boxShadow: alert ? `0 0 6px ${AMBER}` : item.kind === 'motion' ? '0 0 6px var(--color-cameras)' : undefined }} className={`h-2 w-2 shrink-0 rounded-full ${item.kind === 'motion' && !item.label ? 'animate-pulse' : ''}`} />}
      {item.label && <span className="shrink-0 font-semibold text-ink">{item.label}</span>}
      <span className="truncate font-medium text-ink">{item.text}</span>
      {item.detail && <span className="shrink-0 text-ink-faint">{item.detail}</span>}
    </>
  )

  if (item.kind === 'calendar') {
    return <button role="listitem" onClick={onOpenPlanner} className={cls} style={style}>{body}</button>
  }
  if (item.kind === 'sports' || launch) {
    const href = item.href ?? (launch ? HOME.statusBar.twilightUrl : HOME.statusBar.briefUrl)
    const subtitle = [item.label, item.text].filter(Boolean).join(' · ')
    return href
      ? <button role="listitem" onClick={() => onOpenApp({ url: href, app: launch ? 'twilight' : 'brief', subtitle })} className={cls} style={style}>{body}</button>
      : <span role="listitem" className={cls} style={style}>{body}</span>
  }
  if (item.external) {
    // Opens in a new tab (Home Assistant's own page, e.g. to restart the eufy bridge)
    return <a role="listitem" href={item.external} target="_blank" rel="noopener noreferrer" className={cls} style={style}>{body}</a>
  }
  const to = (item.kind === 'motion' || item.kind === 'quickrun' || item.kind === 'vacrun') && item.href ? item.href : item.category && PAGES.has(item.category) ? categories[item.category].path : '/alerts'
  return <Link role="listitem" to={to} className={cls} style={style}>{body}</Link>
}

/**
 * Swipe a chip up to dismiss it (1.37.0). Mostly-sideways drags stay the bar's normal
 * scroll (touch-action pan-x); mostly-upward drags lift the chip, which follows the
 * finger and fades. Past 40 px, or a quick upward flick, it goes; otherwise it springs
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
    if (onDismiss && (dist > 40 || (dist > 12 && speed > 0.5))) {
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
    marginRight: leaving && width === 0 ? -8 : undefined, // closes the bar's gap too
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
