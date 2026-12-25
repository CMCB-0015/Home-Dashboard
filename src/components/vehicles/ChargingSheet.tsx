import { useEffect, useState } from 'react'
import { Minus, Plus, Zap } from 'lucide-react'
import { HOME } from '../../config/home'
import { Sheet, Switch } from '../Sheet'
import { GREEN, clock, isCharging, tint, useDebounced, type TeslaAct } from './useTesla'
import type { Tesla } from '../../types'

/** The green line under the battery bar */
function statusLine(t: Tesla) {
  if (isCharging(t)) {
    const done = clock(t.doneAt)
    return ['Charging', t.chargerAmps !== null ? `${t.chargerAmps} A` : null, t.chargeRateMph !== null ? `${t.chargeRateMph} mi/hr` : null, done ? `done by ${done}` : null].filter(Boolean).join(', ')
  }
  if (t.charging === 'complete') return 'Charge complete'
  if (t.charging === 'no_power') return 'Plugged in, the charger isn’t giving power'
  if (t.plugged) return `Stopped at ${t.batteryPct ?? '–'}%`
  return 'Plug in to charge'
}

/**
 * Charging panel (opens from the bolt on the Tesla card): battery and limit,
 * start/stop, amps, charge port, scheduled charging.
 */
export function ChargingSheet({ t, act, onClose }: { t: Tesla; act: TeslaAct; onClose: () => void }) {
  const charging = isCharging(t)
  const [limit, setLimit] = useState(t.chargeLimitPct ?? HOME.tesla.defaultLimit)
  const [amps, setAmps] = useState(t.chargeAmps ?? 32)
  const [time, setTime] = useState(t.schedule?.time ?? '23:00')
  useEffect(() => { if (t.chargeLimitPct !== null) setLimit(t.chargeLimitPct) }, [t.chargeLimitPct])
  useEffect(() => { if (t.chargeAmps !== null) setAmps(t.chargeAmps) }, [t.chargeAmps])
  useEffect(() => { if (t.schedule?.time) setTime(t.schedule.time) }, [t.schedule?.time])

  const sendLimit = useDebounced((v: number) => void act('charge_limit', { value: v }, { chargeLimitPct: v }), 600)
  const sendAmps = useDebounced((v: number) => void act('charge_amps', { value: v }, { chargeAmps: v }), 700)
  const pickLimit = (v: number) => { setLimit(v); sendLimit(v) }
  const nudgeAmps = (d: number) => { const v = Math.min(t.chargeAmpsMax, Math.max(1, amps + d)); setAmps(v); sendAmps(v) }

  const subtitle = t.plugged ? (charging ? 'Plugged in, charging' : 'Plugged in, not charging') : 'Not plugged in'
  const pct = t.batteryPct ?? 0
  const portState = t.plugged ? 'Cable in' : t.portOpen ? 'Open' : t.portOpen === false ? 'Closed' : ''
  const portAction = t.plugged ? 'Release' : t.portOpen ? 'Close' : 'Open'
  const tapPort = () => void (t.plugged || !t.portOpen ? act('port_open', {}, { portOpen: true }) : act('port_close', {}, { portOpen: false }))
  const setSchedule = (enabled: boolean, at = time) => void act('schedule', { enabled, time: at }, { schedule: { enabled, time: at } })
  const sendTime = useDebounced((at: string) => setSchedule(true, at), 900)

  const row = 'flex min-h-14 items-center gap-3 text-[17px]'
  const round = 'flex h-14 w-14 items-center justify-center rounded-full bg-lift active:bg-lift-strong disabled:opacity-35'

  return (
    <Sheet title="Charging" subtitle={subtitle} onClose={onClose} icon={<Zap size={30} strokeWidth={2.1} aria-hidden />} color={charging ? GREEN : undefined}>
      <div className="flex flex-col gap-4 rounded-[28px] bg-lift px-6 py-6" style={charging ? { background: `linear-gradient(90deg, ${tint(GREEN, 0.26)}, transparent 80%), var(--color-lift)` } : undefined}>
        <div className="flex items-baseline gap-4">
          <span className="font-display text-[60px] font-semibold leading-none tracking-tight sm:text-[72px]">{t.batteryPct ?? '–'}%</span>
          {t.rangeMi !== null && <span className="text-[20px] font-semibold">{t.rangeMi} mi</span>}
          <span className="ml-auto text-[17px] text-ink-dim">Limit <b className="font-semibold text-ink">{limit}%</b></span>
        </div>
        <div className="relative h-5 rounded-full bg-lift-strong">
          <div className="absolute inset-y-0 left-0 rounded-full transition-[width]" style={{ width: `${pct}%`, background: charging ? GREEN : 'var(--color-ink-dim)', boxShadow: charging ? `0 0 18px -2px ${tint(GREEN, 0.7)}` : undefined }} />
          <div className="absolute -bottom-1.5 -top-1.5 -ml-0.5 w-1 rounded-full bg-ink" style={{ left: `${limit}%` }} />
        </div>
        <span className="text-[20px] font-semibold" style={{ color: charging ? GREEN : 'var(--color-ink-dim)' }}>{statusLine(t)}</span>
      </div>

      <div className="grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-2">
            <span className="flex items-baseline justify-between text-[17px] font-semibold"><span>Charge limit</span><span className="text-[20px]">{limit}%</span></span>
            <input type="range" min={t.chargeLimitMin} max={t.chargeLimitMax} step={1} value={limit} onChange={(e) => pickLimit(Number(e.target.value))} className="panel-range" />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            {HOME.tesla.chargePresets.map((p) => (
              <button key={p} type="button" onClick={() => pickLimit(p)} aria-pressed={limit === p} className={`h-14 rounded-full text-[17px] font-semibold ${limit === p ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`}>{p}%{p === HOME.tesla.defaultLimit ? ' default' : ''}</button>
            ))}
          </div>
          <button type="button" onClick={() => void act(charging ? 'charge_stop' : 'charge_start', {}, { charging: charging ? 'stopped' : 'starting' })}
            disabled={!t.plugged || t.charging === 'complete' && !charging && limit <= pct}
            className="mt-auto h-15 rounded-full bg-ink text-[17px] font-semibold text-on-ink disabled:opacity-40">
            {charging ? 'Stop charging' : 'Start charging'}
          </button>
        </div>

        <div className="flex flex-col gap-3">
          <div className={row}>
            <span className="font-semibold">Charging amps</span>
            <button type="button" onClick={() => nudgeAmps(-1)} disabled={amps <= 1} aria-label="Fewer amps" className={`${round} ml-auto`}><Minus size={24} strokeWidth={2.4} aria-hidden /></button>
            <span className="w-14 text-center text-[20px] font-semibold">{amps} A</span>
            <button type="button" onClick={() => nudgeAmps(1)} disabled={amps >= t.chargeAmpsMax} aria-label="More amps" className={round}><Plus size={24} strokeWidth={2.4} aria-hidden /></button>
          </div>
          <div className={row}>
            <span className="font-semibold">Charge port</span><span className="text-ink-dim">{portState}</span>
            <button type="button" onClick={tapPort} disabled={t.portOpen === null && !t.plugged} className="ml-auto h-14 rounded-full bg-lift px-6 font-semibold active:bg-lift-strong disabled:opacity-35">{portAction}</button>
          </div>
          {t.schedule && (
            <div className={row}>
              <span className="font-semibold">Scheduled</span>
              <input type="time" value={time} aria-label="Scheduled start time"
                onChange={(e) => { setTime(e.target.value); if (t.schedule?.enabled && e.target.value) sendTime(e.target.value) }}
                className="ml-auto h-14 rounded-full border-0 bg-lift px-5 font-semibold text-ink" />
              <Switch on={t.schedule.enabled} onChange={(v) => setSchedule(v)} label="Scheduled charging" />
            </div>
          )}
        </div>
      </div>
    </Sheet>
  )
}
