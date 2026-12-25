import { useEffect, useRef, useState } from 'react'
import { Check, Droplet, Flame, Leaf, Minus, Plus, Power, Snowflake, Thermometer } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { MODE_LABEL, canAdjust, nudge, setPoint, targetText } from '../../lib/climate'
import { dewFeel, dewPointF } from '../../lib/dew'
import { useDark } from '../../lib/theme'
import type { Thermostat, ThermostatMode } from '../../types'
import { Sheet } from '../Sheet'
import { useBoard } from './board'
import { Go, Quiet } from './bits'
import { Dial, type Draft, type Setpoint } from './Dial'
import { drawAir, runEffect, wake } from './fx'

// Climate on the Home page. The dial is the control (turn it, or tap its center for the
// mode); warm air rises around it while the heat runs, cool air falls while the AC runs.

const MODES: { mode: ThermostatMode; icon: typeof Flame; color: string }[] = [
  { mode: 'heat', icon: Flame, color: 'var(--heat)' },
  { mode: 'cool', icon: Snowflake, color: 'var(--cool)' },
  { mode: 'off', icon: Power, color: 'var(--dim)' },
]
const MODE_ICON: Partial<Record<ThermostatMode, typeof Flame>> = { heat: Flame, cool: Snowflake, off: Power, eco: Leaf }

/** After − or +, wait for the last tap, then send where it ended up (each tap on its own could get lost) */
const SEND_AFTER = 650
/** How long the new target stays on screen while the Nest catches up */
const HOLD_MS = 12_000

/** What the thermostat is being asked for: shown right away, sent once, let go when the Nest agrees */
export function useThermostat(t: Thermostat | undefined) {
  const { update, send } = useHome()
  const [aim, setAim] = useState<Thermostat | null>(null)
  const timer = useRef(0)
  const hold = useRef(0)
  const latest = useRef(t)
  latest.current = t
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(hold.current) }, [])
  const same = !!aim && !!t && aim.mode === t.mode && (aim.mode === 'heat_cool' ? aim.targetLowF === t.targetLowF && aim.targetHighF === t.targetHighF : aim.targetTempF === t.targetTempF)
  const waiting = useRef(false)
  useEffect(() => { if (aim && !waiting.current && (same || aim.mode !== t?.mode)) setAim(null) }, [aim, same, t?.mode])

  const push = (next: Thermostat, after: number) => {
    setAim(next)
    waiting.current = true
    clearTimeout(timer.current); clearTimeout(hold.current)
    timer.current = window.setTimeout(() => {
      waiting.current = false
      hold.current = window.setTimeout(() => setAim(null), HOLD_MS)
      const body = next.mode === 'heat_cool' ? { targetLowF: next.targetLowF, targetHighF: next.targetHighF } : { targetTempF: next.targetTempF }
      void send('climate/set', { deviceId: next.id, ...body }).then((ok) => { if (!ok) setAim(null) })
    }, after)
  }
  const view = t ? (aim ? { ...t, targetTempF: aim.targetTempF, targetLowF: aim.targetLowF, targetHighF: aim.targetHighF } : t) : undefined
  const inRange = (x: Thermostat) => (x.mode === 'heat_cool' ? (x.targetLowF ?? 50) >= 50 && (x.targetHighF ?? 90) <= 90 : x.targetTempF >= 50 && x.targetTempF <= 90)
  return {
    view,
    step: (d: number) => { if (!view || !canAdjust(view)) return; const n = nudge(view, d); if (inRange(n)) push(n, SEND_AFTER) },
    commit: (which: Setpoint, value: number) => { if (view) push(setPoint(view, which, value), 0) },
    pickMode: (mode: ThermostatMode) => {
      const x = latest.current
      if (!x || mode === x.mode) return
      clearTimeout(timer.current)
      waiting.current = false
      setAim(null)
      update((s) => ({
        ...s, thermostats: s.thermostats.map((o) => (o.id !== x.id ? o : {
          ...o, mode, action: mode === 'off' ? 'off' : o.action,
          // Leaving Heat · Cool: show the matching end until the Nest reports its own target
          targetTempF: o.mode === 'heat_cool' && mode === 'heat' && o.targetLowF != null ? o.targetLowF
            : o.mode === 'heat_cool' && mode === 'cool' && o.targetHighF != null ? o.targetHighF : o.targetTempF,
        })),
      }))
      void send('climate/set', { deviceId: x.id, mode })
    },
  }
}

/** "Since 9:40 PM", or "Since Tue 9:40 PM" when it wasn't today */
export function sinceText(iso?: string) {
  const d = iso ? new Date(iso) : null
  if (!d || Number.isNaN(d.getTime())) return null
  const day = d.toDateString() === new Date().toDateString() ? '' : `${d.toLocaleDateString('en-US', { weekday: 'short' })} `
  return `Since ${day}${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
}

export function ModeSheet({ t, onPick, onClose }: { t: Thermostat; onPick: (m: ThermostatMode) => void; onClose: () => void }) {
  const { data } = useHome()
  const out = data?.weather?.current
  const modes = MODES.filter((m) => !t.modes?.length || t.modes.includes(m.mode))
  const other = !modes.some((m) => m.mode === t.mode)
  const since = t.mode === 'off' ? sinceText(t.modeSince) : null
  return (
    <Sheet title="Climate" wide={false} onClose={onClose} icon={<Thermometer size={30} aria-hidden />} color="var(--color-climate)"
      subtitle={[`Inside ${t.currentTempF}°`, out ? `outside ${Math.round(out.tempF)}°` : null].filter(Boolean).join(', ')}>
      <div className="flex flex-col gap-2.5">
        {modes.map(({ mode, icon: Icon, color }) => {
          const on = mode === t.mode
          return (
            <button key={mode} type="button" aria-pressed={on} onClick={() => { onPick(mode); onClose() }}
              className={`flex min-h-[64px] items-center gap-4 rounded-[22px] px-5 text-left text-[20px] font-semibold ${on ? 'bg-ink text-on-ink' : 'bg-lift text-ink active:bg-lift-strong'}`}>
              <Icon size={26} strokeWidth={2.2} aria-hidden style={on ? undefined : { color }} />{MODE_LABEL[mode]}
              {on && since && <span className="text-[17px] font-medium opacity-80">{since}</span>}
              {on && <Check size={24} strokeWidth={2.6} aria-hidden className="ml-auto" />}
            </button>
          )
        })}
      </div>
      {other && <p className="text-[17px] text-ink-dim">Now in {MODE_LABEL[t.mode]}. Heat · Cool and Eco are on the Climate page.</p>}
    </Sheet>
  )
}

/** The soft warm or cool air around the dial: one canvas behind it */
function Air({ mode }: { mode: 'heat' | 'cool' | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { page } = useBoard()
  const dark = useDark()
  const now = useRef({ mode, dark, page, heat: mode === 'heat' })
  now.current = { mode, dark, page, heat: mode ? mode === 'heat' : now.current.heat }
  useEffect(() => runEffect({ canvas: ref.current!, rise: 1.7, fall: 1.7, on: () => !!now.current.mode && now.current.page === 0, draw: (c, t, p) => drawAir(c, t, p, now.current.heat, now.current.dark) }), [])
  useEffect(() => { wake() }, [mode, page])
  return <canvas ref={ref} className="fx air" width={349} height={412} aria-hidden="true" />
}

/** `onPage`: on the Climate page, whose own list has every mode */
export function ClimateTile({ onPage = false }: { onPage?: boolean }) {
  const { data } = useHome()
  const [menu, setMenu] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const th = useThermostat(data?.thermostats[0])
  if (!data) return null
  const t = th.view
  if (!t) return <section className="tile t-clim" aria-label="Climate"><div className="tt"><Go to="/climate">Climate</Go></div><Quiet title="Not connected yet" line="Its page says what to set up" /></section>

  const off = t.mode === 'off', eco = t.mode === 'eco'
  const running = !off && t.action === 'heating' ? 'heat' : !off && t.action === 'cooling' ? 'cool' : null
  const range = (t.mode === 'heat_cool' || eco) && t.targetLowF != null && t.targetHighF != null ? { low: t.targetLowF, high: t.targetHighF } : null
  const color = running === 'heat' ? 'var(--heat)' : running === 'cool' ? 'var(--cool)' : off ? 'var(--dim)' : eco ? 'var(--green)' : 'var(--climate)'
  const word = draft ? (draft.which === 'low' ? 'Keep above' : draft.which === 'high' ? 'Keep below' : 'Set to')
    : off ? ['Off', sinceText(t.modeSince)?.replace(/^S/, 's')].filter(Boolean).join(' ')
    : eco ? (range ? `Eco ${range.low}–${range.high}°` : 'Eco')
    : running === 'heat' ? `Heating to ${range ? range.low : t.targetTempF}°`
    : running === 'cool' ? `Cooling to ${range ? range.high : t.targetTempF}°`
    : `Holding ${targetText(t)}`
  const ModeIcon = MODE_ICON[t.mode] ?? Thermometer
  const outside = data.weather?.current
  const dew = off ? dewPointF(t.currentTempF, t.humidityPct) : null

  return (
    <section className={`tile t-clim${running ? ` ${running}` : ''}`} aria-label="Climate">
      <div className="wash" />
      <Air mode={running} />
      <div className="tt">{onPage ? <span className="go">{t.name}</span> : <Go to="/climate" label="Climate page">Climate</Go>}</div>
      <div className="hum dim" aria-label={`Humidity ${t.humidityPct} percent`}><Droplet size={20} strokeWidth={2.2} aria-hidden />{t.humidityPct}%</div>
      <Dial cur={t.currentTempF} target={t.targetTempF} range={range} color={color} off={off || (eco && !range)} locked={off || eco}
        lowColor={eco ? 'var(--green)' : 'var(--cool)'} highColor={eco ? 'var(--green)' : 'var(--heat)'}
        centerLabel={`Inside ${t.currentTempF} degrees. ${word}. Heat, cool or off`} onCenter={() => setMenu(true)} onCommit={th.commit} onTurning={setDraft}
        center={<>
          <span className="dim">{draft ? word : 'Inside'}</span>
          <span className="g now">{draft ? draft.value : t.currentTempF}°</span>
          <span className="word" style={{ color }}>{draft ? 'Let go to set' : word}</span>
        </>} />
      {off ? (
        <>
          <div className="reading left"><span className="dim">Outside</span><b>{outside ? `${Math.round(outside.tempF)}°` : '–'}</b></div>
          <div className="reading right" title={dew !== null ? dewFeel(dew) : undefined}><span className="dim">Dew point</span><b>{dew !== null ? `${dew}°` : '–'}</b></div>
        </>
      ) : (
        <>
          <button type="button" className="step left" aria-label="Cooler" disabled={!canAdjust(t)} onClick={() => th.step(-1)}><Minus size={30} strokeWidth={2.6} aria-hidden /></button>
          <button type="button" className="step right" aria-label="Warmer" disabled={!canAdjust(t)} onClick={() => th.step(1)}><Plus size={30} strokeWidth={2.6} aria-hidden /></button>
        </>
      )}
      <button type="button" className="pill mode" style={{ color }} aria-label={`Mode: ${MODE_LABEL[t.mode]}. Change it`} onClick={() => setMenu(true)}><ModeIcon size={22} strokeWidth={2.2} aria-hidden />{MODE_LABEL[t.mode]}</button>
      {menu && <ModeSheet t={t} onPick={th.pickMode} onClose={() => setMenu(false)} />}
    </section>
  )
}
