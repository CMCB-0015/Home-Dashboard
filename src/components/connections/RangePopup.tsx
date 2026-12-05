import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useHome } from '../../lib/useHome'
import type { RangeModeId, RangeState } from '../../types'
import { Popup } from './Popup'
import { CooktopArt, OvenArt } from './rangeArt'

// The Range window (1.36.0, "Range window · B revised" on the "Panel Connections Drawer"
// canvas, Dec 4, 2026). Opens from the Range row in the Connections menu and from the red
// range chip. Left: the cooktop (on/off only; Connor: "all I care about is just if it's on at
// all or not") with how long it's been on. Right: the oven picture (red glow while it heats),
// the big temperature, Warm / Bake / Conv Bake / Air Fry / Broil, −5° / +5° / Light /
// Start-or-Turn off, and how long it's been on, plus the range's own cook / kitchen timer.
// While the oven is off, the mode and temperature buttons choose what Start does.

const RED = '#e5484d'
const AMBER = '#f2c14e'
const GREY = '#8493a1'

/** "0:42:10" */
function hms(sec: number) {
  const t = Math.max(0, Math.floor(sec))
  return `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

function useTick() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  return now
}

/** A timer the range reports (seconds left), counted down between updates */
function useCountdown(value: number | null, now: number) {
  const at = useRef<{ v: number | null; t: number }>({ v: null, t: 0 })
  if (at.current.v !== value) at.current = { v: value, t: Date.now() }
  return value === null ? null : Math.max(0, value - (now - at.current.t) / 1000)
}

export function RangePopup({ onClose }: { onClose: () => void }) {
  const { data } = useHome()
  const r = data?.range ?? null
  return (
    <Popup label="Range" width={1040} onClose={onClose}
      header={
        <div className="flex items-center gap-3">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#a7b4c2" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3.5" y="3" width="17" height="18" rx="2" /><path d="M3.5 8h17" /><rect x="7" y="11" width="10" height="7" rx="1" /></svg>
          <h2 className="font-display text-2xl font-semibold">Range</h2>
          <span className="text-sm text-ink-dim">GE Profile</span>
        </div>
      }>
      {!r ? (
        <p className="py-6 text-center text-sm text-ink-dim">The range isn’t in Home Assistant right now.</p>
      ) : (
        <RangeBody r={r} />
      )}
    </Popup>
  )
}

function RangeBody({ r }: { r: RangeState }) {
  const { send } = useHome()
  const now = useTick()
  const o = r.oven
  const live = r.available
  const top = !!r.cooktop?.on

  // While off, the buttons choose what Start does (Bake 350° to begin with)
  const firstMode = (o.modes.find((m) => m.id === 'bake' && m.available) ?? o.modes.find((m) => m.available))?.id ?? 'bake'
  const [plan, setPlan] = useState<{ mode: RangeModeId; temp: number }>({ mode: firstMode, temp: 350 })
  // While on, −/+ show the new temperature straight away and send it once taps stop
  const [pendingTemp, setPendingTemp] = useState<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  useEffect(() => { if (pendingTemp !== null && o.setTemp === pendingTemp) setPendingTemp(null) }, [o.setTemp, pendingTemp])
  const [busy, setBusy] = useState(false)
  const [lightWant, setLightWant] = useState<boolean | null>(null)
  useEffect(() => { setLightWant(null) }, [r.light?.on])

  const mode: RangeModeId = o.on ? o.mode ?? plan.mode : plan.mode
  const fixed = o.modes.find((m) => m.id === mode)?.fixed ?? false
  const lightOn = lightWant ?? !!r.light?.on

  const step = (d: number) => {
    if (fixed) return
    if (!o.on) { setPlan((p) => ({ ...p, temp: Math.max(o.minTemp, Math.min(o.maxTemp, p.temp + d)) })); return }
    const next = Math.max(o.minTemp, Math.min(o.maxTemp, (pendingTemp ?? o.setTemp ?? 350) + d))
    setPendingTemp(next)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void send('range/command', { action: 'temp', temp: next }).then((ok) => { if (!ok) setPendingTemp(null) }) }, 800)
  }
  const pick = (id: RangeModeId) => {
    if (!o.on) { setPlan((p) => ({ ...p, mode: id })); return }
    if (id !== o.mode) void send('range/command', { action: 'mode', mode: id })
  }
  const power = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (o.on) await send('range/command', { action: 'off' })
      else await send('range/command', { action: 'start', mode: plan.mode, temp: plan.temp })
    } finally { setBusy(false) }
  }
  const toggleLight = () => { const want = !lightOn; setLightWant(want); void send('range/command', { action: 'light', on: want }).then((ok) => { if (!ok) setLightWant(null) }) }

  const canStart = o.on || (o.remoteEnabled && (o.modes.find((m) => m.id === plan.mode)?.available ?? false))
  const ovenFor = o.on && o.since ? hms((now - Date.parse(o.since)) / 1000) : '—'
  const topFor = top && r.cooktop?.since ? hms((now - Date.parse(r.cooktop.since)) / 1000) : '—'
  const cookLeft = useCountdown(o.cookTimer, now)
  const kitchenLeft = useCountdown(o.kitchenTimer, now)

  const glow = !o.on ? 0 : o.mode === 'broil' ? 1 : o.mode === 'warm' ? 0.4
    : o.setTemp && o.temp ? Math.max(0.35, Math.min(1, (o.temp - 100) / Math.max(1, o.setTemp - 100))) : 0.7
  const disp = !live ? '— —' : o.on ? (o.mode === 'broil' ? 'BROIL' : o.mode === 'warm' ? 'WARM' : o.preheating ? `PRE ${o.temp ?? ''}°` : `${o.setTemp ?? o.temp ?? ''}°`) : lightOn ? 'LIGHT' : 'OFF'
  const statusLine = !live ? 'Can’t reach the range'
    : !o.on ? 'Off'
    : o.preheating && o.setTemp ? `Preheating to ${o.setTemp}° · ${o.label}`
    : pendingTemp !== null ? `${o.label} · setting ${pendingTemp}°`
    : o.setTemp ? `${o.label} ${o.setTemp}° · At temp` : `${o.label} · On`
  const preheatPct = o.preheating && o.setTemp && o.temp ? Math.round(Math.max(0, Math.min(1, (o.temp - 100) / Math.max(1, o.setTemp - 100))) * 100) : null

  return (
    <div className="flex flex-col gap-4">
      {r.lost && (
        <div className="rounded-xl border border-dashed px-4 py-2.5 text-sm" style={{ borderColor: RED, color: '#ff9a9a', background: 'rgba(229,72,77,0.08)' }} role="status">
          Home Assistant lost the range at {clock(r.lost.since)} while the {r.lost.oven && r.lost.cooktop ? 'oven and cooktop were' : r.lost.oven ? 'oven was' : 'cooktop was'} on. Check the stove.
        </div>
      )}
      <div className="grid grid-cols-1 gap-[22px] md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {/* Cooktop */}
        <div className="flex flex-col gap-3.5 rounded-2xl border border-[#232c35] bg-[#11171d] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-[0.08em] text-ink-dim">Cooktop</span>
            <Status on={top} label={!live || !r.cooktop ? '—' : top ? 'On' : 'Off'} />
          </div>
          <div className="w-full" style={{ aspectRatio: '300 / 240' }}><CooktopArt on={top} /></div>
          <div className="flex items-baseline justify-between px-0.5 pt-1">
            <span className="text-xs uppercase tracking-[0.08em] text-ink-dim">Cooktop on for</span>
            <span className="font-mono text-[28px]" style={{ color: top ? '#ff8f8f' : '#56636f' }}>{topFor}</span>
          </div>
        </div>

        {/* Oven */}
        <div className="flex flex-col gap-3.5">
          <div className="flex items-center gap-4">
            <div className="w-[150px] shrink-0" style={{ aspectRatio: '300 / 340' }}>
              <OvenArt glow={glow} preheat={o.preheating} lightOn={lightOn && !o.on ? 0.55 : 0} disp={disp} dispColor={o.on ? '#ffb27a' : '#9fb0c0'} />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-xs uppercase tracking-[0.08em] text-ink-dim">Oven</span>
              <span className="font-display text-[52px] font-semibold leading-none" style={{ color: o.on ? RED : GREY }}>{o.temp !== null && live ? `${o.temp}°` : '—'}</span>
              <span className="text-[15px] text-ink-dim" role="status">{statusLine}</span>
              {preheatPct !== null && (
                <div className="h-1.5 w-[190px] overflow-hidden rounded-full bg-[#29333d]"><div className="h-full" style={{ width: `${preheatPct}%`, background: RED }} /></div>
              )}
              {!o.on && !fixed && live && <span className="text-xs text-ink-faint">Start: {o.modes.find((m) => m.id === plan.mode)?.label} {plan.temp}°</span>}
            </div>
          </div>

          <div role="radiogroup" aria-label="Oven mode" className="grid grid-cols-5 gap-1.5">
            {o.modes.map((m) => {
              const sel = m.id === mode
              return (
                <button key={m.id} role="radio" aria-checked={sel} disabled={!live || !m.available} onClick={() => pick(m.id)}
                  className="h-11 rounded-[10px] border px-1 text-[13px] transition-colors hover:bg-[#232c35] disabled:opacity-40"
                  style={sel ? { borderColor: 'rgba(229,72,77,0.6)', background: 'rgba(229,72,77,0.14)', color: '#ff9a9a' } : { borderColor: '#29333d', background: '#1c242c', color: '#e8edf2' }}>
                  {m.label}
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-4 gap-2">
            <Btn label="5°" aria="Temperature down" disabled={!live || fixed} onClick={() => step(-5)}><path d="M6 12h12" /></Btn>
            <Btn label="5°" aria="Temperature up" disabled={!live || fixed} onClick={() => step(5)}><path d="M6 12h12M12 6v12" /></Btn>
            <Btn label={lightOn ? 'Light on' : 'Light'} aria="Oven light" pressed={lightOn} disabled={!live || !r.light} tint={lightOn ? AMBER : null} onClick={toggleLight}>
              <path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z" />
            </Btn>
            <Btn label={o.on ? 'Turn off' : 'Start'} aria={o.on ? 'Turn the oven off' : 'Start the oven'} disabled={!live || busy || !canStart} tint={o.on ? RED : null} onClick={() => void power()}>
              <path d="M12 3v8" /><path d="M6.3 7.3a8 8 0 1 0 11.4 0" />
            </Btn>
          </div>
          {!o.on && live && (
            <span className="text-[13px]" style={{ color: o.remoteEnabled ? GREY : AMBER }}>
              {o.remoteEnabled ? 'Remote Enable is on at the range' : 'Start needs Remote Enable pressed on the range'}
            </span>
          )}

          <div className="mt-auto flex flex-col gap-2 rounded-[14px] border border-[#232c35] bg-[#11171d] px-4 py-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs uppercase tracking-[0.08em] text-ink-dim">Oven on for</span>
              <span className="font-mono text-[28px]" style={{ color: o.on ? '#ff8f8f' : '#56636f' }}>{ovenFor}</span>
            </div>
            {cookLeft !== null && cookLeft > 0 && <TimerLine label="Cook timer" sec={cookLeft} />}
            {kitchenLeft !== null && kitchenLeft > 0 && <TimerLine label="Kitchen timer" sec={kitchenLeft} />}
          </div>
        </div>
      </div>
    </div>
  )
}

function Status({ on, label }: { on: boolean; label: string }) {
  const c = on ? RED : GREY
  return (
    <span className="flex items-center gap-2 text-base" role="status">
      <span className="h-2 w-2 rounded-full" style={{ background: c, boxShadow: `0 0 8px ${c}` }} aria-hidden />
      <span className="font-semibold" style={{ color: c }}>{label}</span>
    </span>
  )
}

function TimerLine({ label, sec }: { label: string; sec: number }) {
  return (
    <div className="flex items-baseline justify-between border-t border-[#232c35] pt-2">
      <span className="text-xs uppercase tracking-[0.08em] text-ink-dim">{label}</span>
      <span className="font-mono text-lg text-ink">{hms(sec)} left</span>
    </div>
  )
}

function Btn({ label, aria, disabled, pressed, tint, onClick, children }:
  { label: string; aria: string; disabled?: boolean; pressed?: boolean; tint?: string | null; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={aria} aria-pressed={pressed}
      className="flex h-16 flex-col items-center justify-center gap-1 rounded-xl border text-xs transition-colors hover:bg-[#232c35] disabled:opacity-40 disabled:hover:bg-surface-raised"
      style={tint ? { borderColor: `${tint}a6`, background: `${tint}29`, color: tint === RED ? '#ff9a9a' : tint } : { borderColor: '#29333d', background: '#1c242c', color: '#e8edf2' }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
      <span>{label}</span>
    </button>
  )
}
