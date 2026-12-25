import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Minus, Plus, Volume2 } from 'lucide-react'
import type { Speakers } from '../sonos/useSpeakers'

/**
 * A volume you can set to the exact number. Tap − or + for one step, hold them to keep
 * going, or slide on the bar: it starts from where the volume is, so it never jumps to the
 * finger, and shows the number big above it. For the group, every speaker moves by the
 * same whole number, so their balance stays.
 */
export function VolumeBar({ s, id, name, width, height, font, stepPx = 6, icon = false, onTap }: {
  s: Speakers
  id: string | 'group'
  name: string
  width?: number
  height: number
  font: number
  /** Finger travel for one step */
  stepPx?: number
  icon?: boolean
  onTap?: () => void
}) {
  const [sliding, setSliding] = useState(false)
  const g = useRef<{ x: number; base: Record<string, number>; d: number; moved: boolean } | null>(null)
  const held = useRef(false)
  const wait = useRef(0), repeat = useRef(0)
  const stop = () => { clearTimeout(wait.current); clearInterval(repeat.current) }
  useEffect(() => stop, [])
  const n = s.loud(id)
  const step = (d: number) => s.setFrom(s.base(id), d)

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    held.current = false
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left
    const side = x < r.height ? -1 : x > r.width - r.height ? 1 : 0
    g.current = { x: e.clientX, base: s.base(id), d: 0, moved: false }
    stop()
    if (side) wait.current = window.setTimeout(() => { held.current = true; repeat.current = window.setInterval(() => step(side), 90) }, 380)
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const t = g.current
    if (!t) return
    if (!t.moved) {
      if (Math.abs(e.clientX - t.x) < 7) return
      t.moved = true; t.x = e.clientX; t.base = s.base(id); held.current = true
      stop()
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* the finger is already gone */ }
      setSliding(true)
      return
    }
    const all = Object.values(t.base)
    if (!all.length) return
    const raw = Math.round((e.clientX - t.x) / stepPx), d = Math.max(-Math.max(...all), Math.min(100 - Math.min(...all), raw))
    if (d !== raw) t.x = e.clientX - d * stepPx // past the end: turning back works right away
    if (d !== t.d) { t.d = d; s.setFrom(t.base, d) }
  }
  const up = () => { stop(); g.current = null; setSliding(false) }
  const tap = (fn?: () => void) => () => { if (held.current) { held.current = false; return } fn?.() }
  const key = (e: KeyboardEvent) => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key]
    if (d) { e.preventDefault(); step(d) }
  }
  const big = height > 56
  return (
    <div className={sliding ? 'vs sliding' : 'vs'} style={{ width, height }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
      <span className="vt"><i style={{ width: `${n}%` }} /></span>
      <button type="button" className="vb" style={{ width: height }} aria-label={`${name} down one`} onClick={tap(() => step(-1))}><Minus size={big ? 28 : 22} strokeWidth={2.6} aria-hidden /></button>
      <button type="button" className="vn" role={onTap ? undefined : 'slider'} aria-label={onTap ? `${name} ${n}. Speakers and music` : name} aria-valuenow={onTap ? undefined : n} aria-valuemin={onTap ? undefined : 0} aria-valuemax={onTap ? undefined : 100}
        style={{ '--vf': `${font}px` }} onClick={tap(onTap)} onKeyDown={key}>{icon && <span className="vi"><Volume2 size={big ? 26 : 19} strokeWidth={2.3} aria-hidden /></span>}<span>{n}</span></button>
      <button type="button" className="vb" style={{ width: height }} aria-label={`${name} up one`} onClick={tap(() => step(1))}><Plus size={big ? 28 : 22} strokeWidth={2.6} aria-hidden /></button>
      {sliding && <div className="vbub">{n}</div>}
    </div>
  )
}
