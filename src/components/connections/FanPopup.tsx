import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useHome } from '../../lib/useHome'
import type { BedroomFan, HomeState } from '../../types'
import { Popup } from './Popup'

// The bedroom fan pop-up (1.35.0, "Dec 4 · Bedroom fan pop-up (HubSpace)" on the
// "Panel Connections Drawer" canvas): laid out like the HubSpace app in Panel's colors.
// MASTER BEDROOM rule; fan icon (spins with the fan, glows in the light's color) +
// "Ceiling Fan" + a whole-device switch; Brightness + light switch; white-temp dots (not
// a slider), from the light's real range; speed buttons + fan switch; Comfort Breeze,
// only while the fan runs. Amber for the light, teal for the fan.

const AMBER = '#f2b84b'
const TEAL = '#35c2d6'
const OFF = '#3a4550'

/** Rough color of a white tone, for the dots and the fan's glow */
const TONES: [number, string][] = [[2200, '#ec7a2c'], [2700, '#ef8a3c'], [3000, '#f6cf55'], [3500, '#fbf5e3'], [4000, '#cfeaff'], [5000, '#7fc8ef'], [6500, '#6ab4ea']]
const toneColor = (k: number) => TONES.reduce((a, b) => (Math.abs(b[0] - k) < Math.abs(a[0] - k) ? b : a))[1]

/** Up to five preset dots inside the light's range (mockup: 2700 / 3000 / 3500 / 4000 / 5000 K) */
function presetKelvins(min: number | null, max: number | null): number[] {
  if (min === null || max === null) return []
  const list = [2200, 2700, 3000, 3500, 4000, 5000, 6500].filter((k) => k >= min && k <= max)
  if (list.length <= 5) return list
  return [0, 1, 2, 3, 4].map((i) => list[Math.round((i * (list.length - 1)) / 4)])
}

export function FanPopup({ onClose }: { onClose: () => void }) {
  const { data, update, send } = useHome()
  const f = data?.bedroomFan ?? null
  const light = f?.light ?? null
  const fan = f?.fan ?? null

  // Brightness follows the finger; the light gets it a moment after the last move
  const [bri, setBri] = useState<number | null>(null)
  const timer = useRef<number | null>(null)
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current) }, [])

  const patch = (fn: (b: BedroomFan) => BedroomFan) =>
    update((s: HomeState) => (s.bedroomFan ? { ...s, bedroomFan: fn(s.bedroomFan) } : s))
  const cmd = (action: string, body: Record<string, unknown> = {}) => { void send('fan/command', { action, ...body }) }

  if (!f) {
    return (
      <Popup label="Bedroom fan" width={560} onClose={onClose} header={<Rule room="Master bedroom" />}>
        <p className="py-6 text-center text-sm text-ink-dim">The bedroom fan isn’t in Home Assistant right now.</p>
      </Popup>
    )
  }

  const lightOn = !!light?.on, fanOn = !!fan?.on
  const kelvin = light?.kelvin ?? null
  const glowColor = kelvin ? toneColor(kelvin) : AMBER
  const shownBri = bri ?? (lightOn ? light!.brightness : 0)
  const presets = presetKelvins(light?.minK ?? null, light?.maxK ?? null)
  const nearest = kelvin === null || !presets.length ? null : presets.reduce((a, b) => (Math.abs(b - kelvin) < Math.abs(a - kelvin) ? b : a))
  const speeds = fan?.speeds ?? 3
  const speed = fanOn && fan ? Math.max(1, Math.min(speeds, Math.round((fan.percentage * speeds) / 100))) : 0
  const breezeOn = fanOn && !!fan?.breeze && fan.preset === fan.breeze

  const setAll = (on: boolean) => {
    patch((b) => ({ ...b, light: b.light && { ...b.light, on: on && b.light.available, brightness: on ? b.light.brightness || 100 : 0 }, fan: b.fan && { ...b.fan, on: on && b.fan.available, preset: on ? b.fan.preset : null } }))
    cmd('all', { on })
  }
  const setLight = (on: boolean) => {
    patch((b) => ({ ...b, light: b.light && { ...b.light, on, brightness: on ? b.light.brightness || 100 : 0 } }))
    cmd('light', { on })
  }
  const moveBri = (v: number) => {
    setBri(v)
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      patch((b) => ({ ...b, light: b.light && { ...b.light, on: true, brightness: v } }))
      cmd('brightness', { value: v })
      setBri(null)
    }, 250)
  }
  const pickKelvin = (k: number) => {
    patch((b) => ({ ...b, light: b.light && { ...b.light, on: true, kelvin: k, brightness: b.light.brightness || 100 } }))
    cmd('kelvin', { value: k })
  }
  const setFan = (on: boolean) => {
    patch((b) => ({ ...b, fan: b.fan && { ...b.fan, on, preset: on ? b.fan.preset : null } }))
    cmd('fan', { on })
  }
  const pickSpeed = (n: number) => {
    patch((b) => ({ ...b, fan: b.fan && { ...b.fan, on: true, percentage: Math.round((n * 100) / b.fan.speeds), preset: null } }))
    cmd('speed', { value: n })
  }
  const setBreeze = (on: boolean) => {
    if (!fanOn || !fan?.breeze) return
    patch((b) => ({ ...b, fan: b.fan && { ...b.fan, preset: on ? b.fan.breeze : null } }))
    cmd('breeze', { on })
  }

  const spin = fanOn ? `fan-spin ${[1.6, 1.0, 0.6][Math.min(2, Math.floor(((speed - 1) * 3) / speeds))] ?? 1}s linear infinite` : 'none'

  return (
    <Popup label="Bedroom fan" width={560} onClose={onClose} header={<Rule room={f.room} />}>
      {/* Device row: icon + name + whole-fan switch */}
      <div className="flex items-center gap-4">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-edge bg-surface-raised"
          style={{ boxShadow: lightOn ? `0 0 28px ${glowColor}66` : 'none' }}>
          <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden style={{ animation: spin }}>
            <g fill={fanOn || lightOn ? '#d8c3a5' : '#56636f'}>
              <path d="M20 20 L17 3 Q20 1 23 3 Z" /><path d="M20 20 L36 14 Q38 17 36 21 Z" /><path d="M20 20 L29 35 Q26 38 22 36 Z" />
              <path d="M20 20 L8 34 Q5 32 5 28 Z" /><path d="M20 20 L3 15 Q3 11 6 10 Z" />
            </g>
            <circle cx="20" cy="20" r="6" fill={lightOn ? glowColor : '#8493a1'} />
          </svg>
        </span>
        <span className="flex-1 font-display text-2xl font-semibold">Ceiling Fan</span>
        <Toggle on={lightOn || fanOn} color={AMBER} label="Fan and light" onChange={setAll} disabled={!light?.available && !fan?.available} />
      </div>

      {/* Light */}
      {light && (
        <div className="flex flex-col gap-2.5" style={{ opacity: light.available ? 1 : 0.45 }}>
          <Label icon={<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>}
            text="Brightness" value={light.available ? (lightOn || bri !== null ? `${shownBri}%` : 'Off') : 'Offline'} />
          <div className="flex items-center gap-4">
            <div className="relative h-11 flex-1">
              <div className="absolute inset-x-0 top-[9px] h-[26px] overflow-hidden rounded-full border border-edge bg-surface-raised">
                <div className="h-full rounded-full" style={{ width: `${shownBri}%`, background: lightOn || bri !== null ? AMBER : OFF }} />
              </div>
              <span className="pointer-events-none absolute top-1.5 -ml-[26px] h-8 w-[52px] rounded-full bg-[#f4f6f8] shadow-[0_1px_4px_rgba(0,0,0,0.45)]"
                style={{ left: `calc(26px + (100% - 52px) * ${shownBri / 100})` }} />
              <input type="range" min={1} max={100} value={Math.max(1, shownBri)} aria-label="Brightness" disabled={!light.available}
                onChange={(e) => moveBri(Number(e.target.value))}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
            </div>
            <Toggle on={lightOn} color={AMBER} label="Light" onChange={setLight} disabled={!light.available} />
          </div>

          {presets.length > 0 && <>
            <div className="mt-1.5">
              <Label icon={<path d="M10 14.5V4a2 2 0 1 1 4 0v10.5a4 4 0 1 1-4 0z" />} text="White temp" value={nearest ? `${nearest}K` : '—'} />
            </div>
            <div className="flex justify-between px-1">
              {presets.map((k) => {
                const sel = k === nearest
                const c = toneColor(k)
                return (
                  <button key={k} onClick={() => pickKelvin(k)} aria-label={`${k} kelvin`} aria-pressed={sel} disabled={!light.available}
                    className="h-[60px] w-[60px] rounded-full p-0"
                    style={{ background: c, border: sel ? '3px solid #e8edf2' : '3px solid transparent', boxShadow: sel && lightOn ? `0 0 18px ${c}88` : 'none', opacity: lightOn ? 1 : 0.45 }} />
                )
              })}
            </div>
          </>}
        </div>
      )}

      {/* Fan */}
      {fan && (
        <div className="flex flex-col gap-2" style={{ opacity: fan.available ? 1 : 0.45 }}>
          <Label icon={<path d="M3 8h11a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h18" />}
            text="Fan speed" value={!fan.available ? 'Offline' : breezeOn ? 'Breeze' : fanOn ? String(speed) : 'Off'} />
          <div className="flex items-center gap-4">
            <div className="grid flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${speeds}, minmax(0, 1fr))` }}>
              {Array.from({ length: speeds }, (_, i) => i + 1).map((n) => {
                const sel = fanOn && !breezeOn && n === speed
                return (
                  <button key={n} onClick={() => pickSpeed(n)} aria-pressed={sel} disabled={!fan.available}
                    className="h-12 rounded-xl border text-[17px] font-semibold"
                    style={{ background: sel ? TEAL : '#1c242c', borderColor: sel ? TEAL : '#29333d', color: sel ? '#0e1318' : fanOn ? '#e8edf2' : '#8493a1' }}>
                    {n}
                  </button>
                )
              })}
            </div>
            <Toggle on={fanOn} color={TEAL} label="Fan" onChange={setFan} disabled={!fan.available} />
          </div>
        </div>
      )}

      {/* Comfort Breeze: only when the fan offers it, and only while it runs */}
      {fan?.breeze && (
        <div className="flex items-center justify-between" style={{ opacity: fanOn ? 1 : 0.4 }}>
          <span className="text-[17px] font-medium">Comfort Breeze</span>
          <Toggle on={breezeOn} color={TEAL} label="Comfort Breeze" onChange={setBreeze} disabled={!fanOn} />
        </div>
      )}
    </Popup>
  )
}

function Rule({ room }: { room: string }) {
  return (
    <div className="flex flex-1 items-center gap-3.5">
      <h2 className="whitespace-nowrap font-display text-[15px] font-semibold uppercase tracking-[3px]" style={{ color: AMBER }}>{room}</h2>
      <span className="h-px flex-1" style={{ background: 'rgba(242,184,75,0.45)' }} />
    </div>
  )
}

function Label({ icon, text, value }: { icon: ReactNode; text: string; value: string }) {
  return (
    <div className="flex items-center gap-2 text-[15px] text-[#c3ccd5]">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#c3ccd5" strokeWidth="1.8" strokeLinecap="round" aria-hidden>{icon}</svg>
      <span>{text}</span><span className="font-semibold text-ink">{value}</span>
    </div>
  )
}

/** The HubSpace-style switch (64 × 36) */
function Toggle({ on, color, label, onChange, disabled }: { on: boolean; color: string; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className="flex h-9 w-16 shrink-0 rounded-full p-[3px] transition-colors disabled:opacity-40"
      style={{ background: on ? color : OFF, justifyContent: on ? 'flex-end' : 'flex-start' }}>
      <span className="h-[30px] w-[30px] rounded-full bg-[#f4f6f8] shadow-[0_1px_3px_rgba(0,0,0,0.4)]" />
    </button>
  )
}
