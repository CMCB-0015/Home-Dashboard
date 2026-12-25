import { useEffect, useState, type ReactNode } from 'react'
import { Fan, Minus, Plus, Power } from 'lucide-react'
import { Sheet } from '../Sheet'
import { BLUE, RED, tint, useDebounced, type TeslaAct } from './useTesla'
import type { Tesla } from '../../types'

const svg = (children: ReactNode, size = 28) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
)
const ICONS = {
  frontDef: svg(<><path d="M3 8c5-4 13-4 18 0l-2.5 9h-13z" /><path d="M9 11c.8.8.8 1.7 0 2.5" /><path d="M12 10.5c.8.8.8 1.7 0 2.5" /><path d="M15 11c.8.8.8 1.7 0 2.5" /></>),
  rearDef: svg(<><rect x="3" y="6" width="18" height="11" rx="2.5" /><path d="M9 9c.8.8.8 1.7 0 2.5" /><path d="M12 9c.8.8.8 1.7 0 2.5" /><path d="M15 9c.8.8.8 1.7 0 2.5" /></>),
  wheel: svg(<><circle cx="12" cy="14" r="7.5" /><circle cx="12" cy="14" r="2" /><path d="M4.8 12.5H10" /><path d="M14 12.5h5.2" /><path d="M12 16v5" /><path d="M9.5 2.5c.6.6.6 1.4 0 2" /><path d="M12 2.5c.6.6.6 1.4 0 2" /><path d="M14.5 2.5c.6.6.6 1.4 0 2" /></>),
  seat: svg(<><path d="M6 5v9a2 2 0 0 0 2 2h8l1 4" /><path d="M8 16l-1 4" /><path d="M6 11h7" /><path d="M14 3c.6.6.6 1.4 0 2" /><path d="M16.5 3c.6.6.6 1.4 0 2" /><path d="M19 3c.6.6.6 1.4 0 2" /></>),
  rear: svg(<><path d="M18 9v6a2 2 0 0 1-2 2H8l-1 4" /><path d="M16 17l1 4" /><path d="M18 13h-7" /><path d="M6 4c.6.6.6 1.4 0 2" /><path d="M8.5 4c.6.6.6 1.4 0 2" /><path d="M11 4c.6.6.6 1.4 0 2" /></>),
}
const levelName = (v: number) => (v === 0 ? 'off' : `${['low', 'medium', 'high'][Math.abs(v) - 1]} ${v > 0 ? 'heat' : 'cooling'}`)

/** How far the cabin must be from the set point before it alone decides heat or cool (°F) */
const CABIN_BAND = 3
/** Close to the set point, outside at or above this means cool (°F) */
const OUTSIDE_COOL_AT = 75

/**
 * Which way a front seat's first tap goes: cool when the cabin is warmer than
 * the climate set point, heat when it's cooler. Within a few degrees of the set
 * point the outside temperature decides. Never uses Tesla's Auto seat climate.
 */
export function seatStartMode(t: Tesla, target: number): 'heat' | 'cool' {
  if (!t.coolingSeats) return 'heat'
  if (t.insideF !== null) {
    const diff = t.insideF - target
    if (diff >= CABIN_BAND) return 'cool'
    if (diff <= -CABIN_BAND) return 'heat'
  }
  if (t.outsideF !== null) return t.outsideF >= OUTSIDE_COOL_AT ? 'cool' : 'heat'
  return t.insideF !== null && t.insideF > target ? 'cool' : 'heat'
}

/**
 * Front seats, always at full: off → full in the starting mode → full in the
 * other mode → off (heat only if the car has no seat cooling).
 */
export function nextFront(v: number, start: 'heat' | 'cool', cool: boolean): number {
  const first = start === 'cool' ? -3 : 3
  if (v === 0) return first
  const inFirst = Math.sign(v) === Math.sign(first)
  if (!inFirst) return 0
  if (!cool) return 0
  return -first
}

/**
 * Climate panel (opens from the fan on the Tesla card while climate is on):
 * target temperature, power, defrost, seat heat/cooling, steering wheel.
 */
export function ClimateSheet({ t, act, onClose }: { t: Tesla; act: TeslaAct; onClose: () => void }) {
  const [target, setTarget] = useState(t.targetF ?? 70)
  // Follow the car when it reports a new target (and nobody is tapping)
  useEffect(() => { if (t.targetF !== null) setTarget(t.targetF) }, [t.targetF])
  const sendTarget = useDebounced((v: number) => void act('climate_target', { value: v }, { targetF: v }), 700)
  const nudge = (d: number) => {
    const v = Math.min(t.maxF, Math.max(t.minF, target + d))
    setTarget(v); sendTarget(v)
  }

  const on = t.climateOn
  const heating = t.insideF === null || target >= t.insideF
  const status = on ? `${heating ? 'Heating' : 'Cooling'} to ${target}°` : 'Climate off'

  type Control = { key: string; label: string; icon: ReactNode; active: boolean; color: string; bars: number | null; aria: string; available: boolean; tap: () => void; hint?: string }
  const toggle = (key: 'frontDefrost' | 'rearDefrost' | 'wheel', action: string, label: string, icon: ReactNode, color: string): Control => {
    const v = t[key]
    return {
      key, label, icon, active: !!v, color, bars: null, available: v !== null,
      aria: v === null ? `${label}: not in Home Assistant` : `${label}: ${v ? 'on' : 'off'}`,
      tap: () => void act(action, { value: !v }, { [key]: !v }),
    }
  }
  const start = seatStartMode(t, target)
  const seat = (key: 'driver' | 'passenger' | 'rear', label: string, icon: ReactNode): Control => {
    const v = t[key]
    const rear = key === 'rear'
    // Rear seats: off ↔ full heat. Front seats: see nextFront
    const next = rear ? (v === 0 ? 3 : 0) : nextFront(v, start, t.coolingSeats)
    // While off, a faint ring in the color the next tap will start with
    const hintColor = v === 0 ? (next < 0 ? BLUE : RED) : undefined
    const nextWord = next === 0 ? 'turns it off' : next < 0 ? 'cools' : 'heats'
    return {
      key, label, icon, active: v !== 0, color: v < 0 ? BLUE : RED, bars: v, available: true, hint: hintColor,
      aria: `${label}: ${levelName(v)}, next tap ${nextWord}`,
      tap: () => void act('seat', { seat: key, level: next }, { [key]: next }),
    }
  }
  const controls: Control[] = [
    toggle('frontDefrost', 'front_defrost', 'Front defrost', ICONS.frontDef, BLUE),
    toggle('rearDefrost', 'rear_defrost', 'Rear defrost', ICONS.rearDef, BLUE),
    seat('driver', 'Driver', ICONS.seat),
    seat('passenger', 'Passenger', ICONS.seat),
    toggle('wheel', 'wheel', 'Steering wheel', ICONS.wheel, RED),
    seat('rear', 'Rear seats', ICONS.rear),
  ]

  return (
    <Sheet title="Climate" onClose={onClose} icon={<Fan size={30} strokeWidth={2.1} aria-hidden className={on ? 'spinning' : ''} />} color={on ? (heating ? RED : BLUE) : undefined}
      subtitle={<>Inside <b className="font-semibold text-ink">{t.insideF ?? '–'}°</b>, outside <b className="font-semibold text-ink">{t.outsideF ?? '–'}°</b></>}>
      <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4 rounded-[28px] px-6 py-6"
        style={{ background: on ? `radial-gradient(90% 120% at 50% ${heating ? 110 : -10}%, ${tint(heating ? RED : BLUE, 0.3)}, transparent 75%), var(--color-lift)` : 'var(--color-lift)' }}>
        <div className="flex items-center gap-5">
          <button type="button" onClick={() => nudge(-1)} disabled={target <= t.minF} aria-label="Lower target temperature" className="flex h-16 w-16 items-center justify-center rounded-full bg-lift-strong active:opacity-80 disabled:opacity-30"><Minus size={28} strokeWidth={2.4} aria-hidden /></button>
          <span className="flex min-w-[170px] flex-col items-center">
            <span className={`font-display text-[76px] font-semibold leading-none tracking-tight ${on ? '' : 'text-ink-dim'}`}>{target}°</span>
            <span className="mt-1.5 text-[17px] font-semibold" style={{ color: on ? (heating ? RED : BLUE) : 'var(--color-ink-dim)' }}>{status}</span>
          </span>
          <button type="button" onClick={() => nudge(1)} disabled={target >= t.maxF} aria-label="Raise target temperature" className="flex h-16 w-16 items-center justify-center rounded-full bg-lift-strong active:opacity-80 disabled:opacity-30"><Plus size={28} strokeWidth={2.4} aria-hidden /></button>
        </div>
        <button type="button" onClick={() => void act(on ? 'climate_off' : 'climate_on', {}, { climateOn: !on })} aria-label={on ? 'Turn climate off' : 'Turn climate on'} aria-pressed={on}
          className={`flex h-16 items-center gap-3 rounded-full px-7 text-[17px] font-semibold ${on ? 'bg-ink text-on-ink' : 'bg-lift-strong active:opacity-80'}`}><Power size={24} strokeWidth={2.4} aria-hidden />{on ? 'Turn off' : 'Turn on'}</button>
      </div>

      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
        {controls.map((c) => (
          <button key={c.key} type="button" onClick={c.tap} disabled={!c.available} aria-label={c.aria} className="flex flex-col items-center gap-3 rounded-[24px] bg-lift px-1 pb-4 pt-4 active:bg-lift-strong disabled:opacity-35"
            style={{ background: c.active ? tint(c.color, 0.2) : undefined }}>
            {/* Off, but a faint ring shows which way the next tap goes */}
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-lift-strong"
              style={{ background: c.active ? c.color : undefined, color: c.active ? 'var(--color-on-ink)' : undefined, boxShadow: !c.active && c.hint ? `inset 0 0 0 2.5px ${tint(c.hint, 0.65)}` : undefined }}>
              {c.icon}
            </span>
            <span className="flex min-h-[42px] items-center text-center text-[17px] font-semibold leading-tight">{c.label}</span>
            <span className="flex h-1.5 gap-1.5">
              {c.bars !== null && [1, 2, 3].map((i) => <span key={i} className="h-1.5 w-5 rounded-full" style={{ background: Math.abs(c.bars!) >= i ? c.color : 'var(--color-lift-strong)' }} />)}
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}
