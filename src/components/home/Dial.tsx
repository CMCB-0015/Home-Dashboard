import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { DIAL_MAX, DIAL_MIN, MIN_GAP } from '../../lib/climate'

/**
 * The climate dial. Turn its rim like a knob to change the target: clockwise is
 * warmer, about STEP_DEG of turn per degree, relative to where it already is, so
 * touching it never jumps the target. The value only goes out when the finger lifts
 * (onCommit); while turning, the dial shows the new value itself. Its center is a
 * button (the mode menu), kept apart from the turning zone.
 */

/** Degrees of turn per 1°F */
export const STEP_DEG = 8

const C = 88, R = 71, R_DOT = 82, FROM = 135, SWEEP = 270 // on a 176 × 176 drawing

export type Setpoint = 'target' | 'low' | 'high'
export interface Draft { which: Setpoint; value: number }

const clampT = (t: number) => Math.max(DIAL_MIN, Math.min(DIAL_MAX, Math.round(t)))
const angleOf = (t: number) => FROM + (SWEEP * (clampT(t) - DIAL_MIN)) / (DIAL_MAX - DIAL_MIN)
const point = (deg: number, r: number) => { const a = (deg * Math.PI) / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)] as const }
function arc(from: number, to: number, r: number) {
  if (to - from < 0.8) to = from + 0.8
  const [x1, y1] = point(from, r), [x2, y2] = point(to, r)
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}
/** Temperature under a screen angle on the sweep (used only to pick the nearer end of a range) */
function tempAt(deg: number) {
  let a = (deg + 360) % 360
  if (a < 90) a += 360
  return DIAL_MIN + (Math.max(0, Math.min(SWEEP, a - FROM)) / SWEEP) * (DIAL_MAX - DIAL_MIN)
}

export function Dial({ cur, target, range, color, locked, off, lowColor, highColor, center, centerLabel, onCenter, onCommit, onTurning }: {
  cur: number
  /** The one target (Heat or Cool) */
  target: number
  /** Heat · Cool and Eco have two ends instead */
  range: { low: number; high: number } | null
  color: string
  /** Eco and Off: no turning */
  locked: boolean
  /** Off: the dial is a thermometer, one soft arc up to the inside temperature */
  off: boolean
  lowColor: string
  highColor: string
  center: ReactNode
  centerLabel: string
  onCenter: () => void
  onCommit: (which: Setpoint, value: number) => void
  onTurning: (d: Draft | null) => void
}) {
  const [spin, setSpin] = useState(20) // the sheen on the rim follows the finger and stays where it was left
  const [draft, setDraft] = useState<Draft | null>(null)
  const turn = useRef<{ which: Setpoint; value: number; last: number; acc: number; moved: boolean } | null>(null)

  const show = (d: Draft | null) => { setDraft(d); onTurning(d) }
  const valueOf = (w: Setpoint) => (w === 'target' ? target : w === 'low' ? range!.low : range!.high)
  /** Keeps Heat · Cool's ends apart */
  const fix = (w: Setpoint, v: number) => {
    v = clampT(v)
    if (w === 'low' && range) v = Math.min(v, range.high - MIN_GAP)
    if (w === 'high' && range) v = Math.max(v, range.low + MIN_GAP)
    return v
  }
  const angleAt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI
  }
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (locked || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const deg = angleAt(e), at = tempAt(deg)
    const which: Setpoint = range ? (Math.abs(at - range.low) <= Math.abs(at - range.high) ? 'low' : 'high') : 'target'
    turn.current = { which, value: valueOf(which), last: deg, acc: 0, moved: false }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const t = turn.current
    if (!t) return
    const deg = angleAt(e), d = ((deg - t.last + 540) % 360) - 180
    t.last = deg
    t.acc += d
    if (!t.moved) { if (Math.abs(t.acc) < 3) return; t.moved = true; show({ which: t.which, value: t.value }) }
    const steps = Math.trunc(t.acc / STEP_DEG)
    if (steps) {
      t.acc -= steps * STEP_DEG
      const next = fix(t.which, t.value + steps)
      if (next !== t.value) { t.value = next; show({ which: t.which, value: next }) }
    }
    setSpin((s) => s + d)
  }
  const up = () => {
    const t = turn.current
    turn.current = null
    if (!t?.moved) return
    show(null)
    if (t.value !== valueOf(t.which)) onCommit(t.which, t.value)
  }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]
    if (!n || locked) return
    e.preventDefault()
    const which: Setpoint = range ? (n > 0 ? 'high' : 'low') : 'target', v = fix(which, valueOf(which) + n)
    if (v !== valueOf(which)) { setSpin((s) => s + n * STEP_DEG); onCommit(which, v) }
  }

  // What's drawn: the value being turned replaces its own end
  const shown = (w: Setpoint) => (draft?.which === w ? draft.value : valueOf(w))
  const tg = range ? 0 : shown('target'), lo = range ? shown('low') : 0, hi = range ? shown('high') : 0
  const [a, b] = off ? [DIAL_MIN, cur] : range ? [lo, hi] : [Math.min(cur, tg), Math.max(cur, tg)]
  const dots = off ? [] : range ? [{ t: lo, c: lowColor }, { t: hi, c: highColor }] : [{ t: tg, c: color }]
  const nowMark = point(angleOf(cur), R - 9)

  return (
    <div className={`dial${locked ? ' locked' : draft ? ' turning' : ''}`} role="slider" tabIndex={locked ? -1 : 0}
      aria-label="Temperature. Turn the dial, or use the arrow keys" aria-valuemin={DIAL_MIN} aria-valuemax={DIAL_MAX}
      aria-valuenow={off ? cur : range ? lo : tg} aria-readonly={locked || undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
      <div className="bezel" style={{ '--spin': `${spin.toFixed(1)}deg` }} />
      <div className="face" />
      <svg viewBox="0 0 176 176" aria-hidden="true">
        <path d={arc(FROM, FROM + SWEEP, R)} fill="none" stroke="var(--faint)" strokeOpacity=".38" strokeWidth="2.4" strokeLinecap="round" />
        <path d={arc(angleOf(a), angleOf(b), R)} fill="none" style={{ stroke: color, filter: `drop-shadow(0 0 5px ${color})` }} strokeWidth="5" strokeLinecap="round" opacity={off ? 0.65 : 1} />
        {!off && range && <circle cx={nowMark[0]} cy={nowMark[1]} r="2.6" fill="var(--dim)" />}
        {dots.map((d, i) => { const [x, y] = point(angleOf(d.t), R_DOT); return <circle key={i} cx={x} cy={y} r="4" style={{ fill: d.c, filter: `drop-shadow(0 0 4px ${d.c})` }} /> })}
      </svg>
      <button type="button" className="mid" aria-label={centerLabel} onClick={onCenter} onPointerDown={(e) => e.stopPropagation()}>{center}</button>
    </div>
  )
}
