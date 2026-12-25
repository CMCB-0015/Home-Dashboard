import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Clock, Droplets, Pause, Play, SkipForward, Square } from 'lucide-react'
import { PAUSE_MINUTES } from '../../config/irrigation'
import { useHome } from '../../lib/useHome'
import { clockTime, mmss } from '../../lib/format'
import { PICS } from '../../lib/pics'
import { useDark } from '../../lib/theme'
import { useLongPress } from '../../lib/useLongPress'
import { DEFAULT_MINUTES, QuickRunPicker, QuickRunSheet, SchedulePicker, type PickZone } from '../irrigation/QuickRunPicker'
import { dayKey, firstScheduled, timeOf, totalMinutes, upcomingScheduled } from '../irrigation/scheduled'
import { useIrrigationActions } from '../irrigation/useIrrigationActions'
import { Sheet } from '../Sheet'
import type { IrrigationRun, IrrigationSummary, QuickRun, RunZone, ScheduledQuickRun } from '../../types'
import { useBoard } from './board'
import { Go } from './bits'
import { drawSpray, runEffect, wake } from './fx'

// The Rachio on the Home page. The lawn's sprinkler sprays while a zone waters. Idle: the next
// run, the week (tap a day for its runs) and the quick runs (tap to start, hold to set the
// time or start later). Watering: time left, what's next, Pause, Next zone and Stop.

const dayOf = (date: string) => new Date(`${date}T12:00:00`)
/** "Tomorrow 5 AM", "Mon 5:30 AM" */
function whenText(at: string) {
  const d = new Date(at), days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000)
  const day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: days < 7 ? 'long' : 'short', ...(days < 7 ? {} : { month: 'short', day: 'numeric' }) })
  return `${day} ${clockTime(at).replace(':00 ', ' ')}`
}

/** "Skipped", or why Rachio skipped it (weather etc.) */
export function skipText(cause?: string | null) {
  const c = (cause ?? '').toUpperCase()
  if (!c || c === 'MANUAL') return 'Skipped'
  if (c.includes('RAIN') || c.includes('PRECIP')) return 'Skipped for rain'
  if (c.includes('FREEZE')) return 'Skipped, too cold'
  if (c.includes('WIND')) return 'Skipped for wind'
  if (c.includes('SATURAT') || c.includes('MOIST')) return 'Skipped, the soil is wet'
  return `Skipped, ${c.toLowerCase().replace(/_/g, ' ')}`
}

/** A second hand while something waters */
export function useSecondTick(on: boolean) {
  const [, set] = useState(0)
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => set((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [on])
}

/** The sprinkler's water, over the lawn */
function Spray({ on }: { on: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { page } = useBoard()
  const dark = useDark()
  const now = useRef({ on, dark, page })
  now.current = { on, dark, page }
  useEffect(() => runEffect({ canvas: ref.current!, rise: 2.1, fall: 4, on: () => now.current.on && now.current.page === 0, draw: (c, t, p) => drawSpray(c, t, p, now.current.dark) }), [])
  useEffect(() => { wake() }, [on, page])
  return <canvas ref={ref} className="fx spray" width={706} height={510} aria-hidden="true" />
}

/** A day's runs, each with its own Skip */
function DaySheet({ date, runs, quick, onSkip, onQuick, onClose }: { date: string; runs: IrrigationRun[]; quick: ScheduledQuickRun[]; onSkip: (r: IrrigationRun) => void; onQuick: (q: ScheduledQuickRun) => void; onClose: () => void }) {
  const row = 'flex min-h-[72px] items-center gap-4 rounded-[22px] bg-lift py-3 pl-5 pr-3 text-left'
  const pill = 'ml-auto flex h-12 shrink-0 items-center rounded-full bg-lift-strong px-5 text-[17px] font-semibold active:opacity-80 disabled:opacity-40'
  return (
    <Sheet title={dayOf(date).toLocaleDateString('en-US', { weekday: 'long' })} subtitle={dayOf(date).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} wide={false} onClose={onClose} icon={<Droplets size={30} aria-hidden />} color="var(--color-irrigation)">
      <div className="flex flex-col gap-2.5">
        {!runs.length && !quick.length && <p className="px-1 text-[20px] text-ink-dim">No watering planned</p>}
        {quick.map((q) => (
          <button key={q.id} type="button" onClick={() => onQuick(q)} className={row}>
            <Clock size={24} strokeWidth={2.2} className="shrink-0 text-irrigation" aria-hidden />
            <span className="flex min-w-0 flex-col gap-0.5"><b className="text-[20px] font-semibold">Quick run {timeOf(Date.parse(q.at))}</b><span className="text-[17px] text-ink-dim">{q.schedule ?? q.zones.map((z) => z.name.trim()).join(', ')}, {totalMinutes(q.zones)} min</span></span>
            <span className={pill}>Details</span>
          </button>
        ))}
        {runs.map((r) => (
          <div key={r.id} className={row}>
            <span className="flex min-w-0 flex-col gap-0.5">
              <b className={`text-[20px] font-semibold ${r.skipped ? 'text-ink-dim line-through' : ''}`}>{r.name} {clockTime(r.at)}</b>
              {r.skipped ? <span className="text-[17px] text-amber">{skipText(r.skipCause)}. Undo it in the Rachio app</span>
                : <span className="text-[17px] text-ink-dim">{[r.minutes ? `${r.minutes} min` : null, r.zoneNames.map((z) => z.trim()).join(', ') || null].filter(Boolean).join(', ')}{!r.canSkip && r.reason ? `. ${r.reason}` : ''}</span>}
            </span>
            {!r.skipped && <button type="button" className={pill} disabled={!r.canSkip} onClick={() => onSkip(r)}>Skip</button>}
          </div>
        ))}
      </div>
    </Sheet>
  )
}

/** Every zone in the run that's going */
function RunSheet({ zones, name, onClose }: { zones: RunZone[]; name: string; onClose: () => void }) {
  return (
    <Sheet title={name} subtitle={`${zones.length} zones`} wide={false} onClose={onClose} icon={<Droplets size={30} aria-hidden />} color="var(--color-irrigation)">
      <ul className="flex flex-col gap-2">
        {zones.map((z, i) => (
          <li key={`${z.zoneId}-${i}`} className={`flex min-h-[60px] items-center gap-4 rounded-[22px] px-5 text-[20px] font-semibold ${z.state === 'now' ? 'bg-ink text-on-ink' : 'bg-lift'} ${z.state === 'done' || z.state === 'skipped' ? 'opacity-55' : ''}`}>
            {z.state === 'done' ? <Check size={22} strokeWidth={3} aria-label="Done" /> : z.state === 'skipped' ? <SkipForward size={22} aria-label="Skipped" /> : <Droplets size={22} strokeWidth={2.2} aria-label={z.state === 'now' ? 'Watering now' : 'Up next'} />}
            <span className={`min-w-0 truncate ${z.state === 'skipped' ? 'line-through' : ''}`}>{z.name.trim()}</span>
            <span className="ml-auto text-[17px] font-medium opacity-80">{z.state === 'skipped' ? 'Skipped' : z.seconds ? `${Math.max(1, Math.round(z.seconds / 60))} min` : ''}</span>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}

/** Tap = start now. Hold = set the minutes, add zones, or start later. */
function QuickButton({ q, onTap, onHold }: { q: QuickRun; onTap: () => void; onHold: () => void }) {
  const [flash, setFlash] = useState(false)
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(false), 600); return () => clearTimeout(t) }, [flash])
  const press = useLongPress(() => { setFlash(true); onTap() }, onHold)
  return (
    <button type="button" {...press} disabled={!q.available} title={q.available ? undefined : q.reason} className={flash ? 'qrun flash' : 'qrun'} aria-label={`Water ${q.label}${q.minutes ? ` for ${q.minutes} minutes` : ''}. Hold to change the time`}>
      {q.label}<span className="q">{q.available ? (q.minutes ? `${q.minutes} min` : q.detail) : 'Not found'}</span>
    </button>
  )
}

function HoldSheet({ q, zones, summary, onClose }: { q: QuickRun; zones: PickZone[]; summary: IrrigationSummary; onClose: () => void }) {
  const a = useIrrigationActions()
  const last = q.lastRunAt ? `Last ran ${new Date(q.lastRunAt).toDateString() === new Date().toDateString() ? 'today' : new Date(q.lastRunAt).toLocaleDateString('en-US', { weekday: 'long' })}` : undefined
  if (q.kind !== 'schedule' && q.zoneIds?.[0]) {
    return (
      <QuickRunSheet title={q.label} subtitle={last} onClose={onClose}>
        <QuickRunPicker zones={zones} first={{ zoneId: q.zoneIds[0], minutes: q.minutes ?? DEFAULT_MINUTES }} summary={summary}
          onStart={(rows) => { onClose(); void a.startZones(rows) }} onSchedule={(rows, at) => { onClose(); void a.scheduleRun(rows, at) }} />
      </QuickRunSheet>
    )
  }
  return (
    <QuickRunSheet eyebrow="Schedule" title={q.label} subtitle={last} onClose={onClose}>
      <SchedulePicker zoneNames={q.zoneNames ?? []} minutes={q.minutes} summary={summary} onStart={() => { onClose(); a.quick(q) }} onSchedule={(at) => { onClose(); void a.scheduleSchedule(q.id, at) }} />
    </QuickRunSheet>
  )
}

/** `onPage`: on the Irrigation page, where its name needs no link */
export function IrrigationTile({ onPage = false }: { onPage?: boolean }) {
  const { data } = useHome()
  const a = useIrrigationActions()
  const navigate = useNavigate()
  const [day, setDay] = useState<number | null>(null)
  const [hold, setHold] = useState<QuickRun | null>(null)
  const [list, setList] = useState(false)
  const active = data?.irrigationZones.find((z) => z.isWatering || z.isPaused)
  useSecondTick(!!active?.isWatering)
  if (!data) return null

  const s = data.irrigation, week = s.week ?? [], paused = !!active?.isPaused
  const lawn = <div className="lawn"><img className="ondark" src={PICS.lawnNight} alt="" /><img className="onlight" src={PICS.lawnDay} alt="" /></div>
  const head = <div className="tt" style={{ top: 22 }}>{onPage ? <span className="go">{active ? (paused ? 'Paused' : 'Watering now') : 'Next run'}</span> : <Go to="/irrigation" label="Irrigation page">Irrigation</Go>}</div>
  const openQuick = (q: ScheduledQuickRun) => { setDay(null); navigate(`/irrigation?scheduled=${encodeURIComponent(q.id)}`) }

  if (active) {
    const w = s.watering && s.watering.zoneId === active.id ? s.watering : null
    const total = w?.zoneSeconds ?? (active.minutesLeft ? active.minutesLeft * 60 : null)
    const left = paused ? w?.pausedRemainingSec ?? null
      : w?.zoneStartedAt && w.zoneSeconds ? Math.max(0, (Date.parse(w.zoneStartedAt) + w.zoneSeconds * 1000 - Date.now()) / 1000)
      : active.minutesLeft ? active.minutesLeft * 60 : null
    const zones = w?.zones && w.zones.length > 1 ? w.zones : null
    const canNext = !!zones && w!.index !== undefined && zones.slice(w!.index + 1).some((z) => z.state === 'next')
    const place = zones && w!.index !== undefined ? `Zone ${w!.index + 1} of ${zones.length}` : null
    const then = w?.nextZone ? `then ${w.nextZone.trim()}` : null
    const line = place ? [place, then].filter(Boolean).join(', ') : then ? then[0].toUpperCase() + then.slice(1) : ''
    const end = paused ? (active.resumesAt ? `Paused until ${clockTime(active.resumesAt)}` : 'Paused') : w?.doneAt ? `Done ${clockTime(w.doneAt)}` : ''
    return (
      <section className={`tile t-irr wet${paused ? ' held' : ''}`} aria-label="Irrigation">
        <div className="wash" />{lawn}<Spray on={!paused} />{head}
        <div className="lring" role="img" aria-label={left !== null ? `${mmss(left)} left` : 'Watering'}>
          <svg viewBox="0 0 132 132" width="132" height="132" aria-hidden="true">
            <circle cx="66" cy="66" r="58" fill="none" stroke="var(--btn2)" strokeWidth="10" />
            <circle className="run" cx="66" cy="66" r="58" fill="none" stroke="var(--irr)" strokeWidth="10" strokeLinecap="round" pathLength={100} strokeDasharray="100" strokeDashoffset={left !== null && total ? (100 * (1 - Math.min(1, left / total))).toFixed(2) : 0} transform="rotate(-90 66 66)" />
          </svg>
          <div className="g">{left === null ? '–' : left >= 3600 ? `${Math.floor(left / 60)}m` : mmss(left)}</div>
        </div>
        <button type="button" className="zoneinfo" disabled={!zones} onClick={() => setList(true)} aria-label={zones ? `${active.name}. ${line}. See every zone` : active.name}>
          <span className="g">{active.name.trim()}</span>
          {line && <span className="l2 dim">{line}</span>}
          {end && <span className="l3">{end}</span>}
        </button>
        <div className="row3">
          <button type="button" className="full" onClick={() => (paused ? a.resume(active) : a.pause(active))}>{paused ? <Play size={20} fill="currentColor" aria-hidden /> : <Pause size={20} fill="currentColor" aria-hidden />}{paused ? 'Resume' : PAUSE_MINUTES === 60 ? 'Pause for an hour' : `Pause ${PAUSE_MINUTES} min`}</button>
          {canNext && <button type="button" className="sq run2" aria-label="Next zone" onClick={() => a.nextZone()}><SkipForward size={26} strokeWidth={2.1} aria-hidden /></button>}
          <button type="button" className="sq run2" aria-label="Stop watering" onClick={() => a.stop(active)}><Square size={24} strokeWidth={2.4} aria-hidden /></button>
        </div>
        {list && zones && <RunSheet zones={zones} name={w!.schedule ?? 'Quick run'} onClose={() => setList(false)} />}
      </section>
    )
  }

  const first = firstScheduled(s), next = s.nextRun, delayed = data.irrigationZones.some((z) => z.rainDelay)
  // The run shown up top can be skipped right here: tomorrow's all at once, a later one by itself
  const nextDay = next ? week.find((d) => d.runs.some((r) => r.at === next.at && !r.skipped)) : undefined
  const nextRun = nextDay?.runs.find((r) => r.at === next!.at)
  const isTomorrow = !!next && dayKey(Date.parse(next.at)) === dayKey(new Date(new Date().setHours(0, 0, 0, 0) + 30 * 3_600_000))
  const skip = first ? null : isTomorrow && s.skipTomorrow.available ? a.skipTomorrow : nextRun?.canSkip ? () => a.skipRun(nextDay!.date, nextRun) : null
  const what = next ? [next.name, next.minutes ? `${next.minutes} min` : null].filter(Boolean).join(', ') : ''
  return (
    <section className="tile t-irr" aria-label="Irrigation">
      <div className="wash" />{lawn}<Spray on={false} />{head}
      {skip && <button type="button" className="pill skip" onClick={skip} aria-label={`Skip ${isTomorrow ? 'tomorrow’s watering' : `the run on ${dayOf(nextDay!.date).toLocaleDateString('en-US', { weekday: 'long' })}`}`}>Skip</button>}
      {first ? (
        <button type="button" className="nextrun" onClick={() => openQuick(first)} aria-label={`Quick run ${whenText(first.at)}. Details`}>
          <span className="g">{first.state === 'waiting' ? 'Quick run waiting' : whenText(first.at)}</span>
          <span className="l2 dim">{first.state === 'waiting' && first.reason ? `${first.reason}, starts after` : `Quick run, ${first.schedule ?? (first.zones.length === 1 ? first.zones[0].name.trim() : `${first.zones.length} zones`)}, ${totalMinutes(first.zones)} min`}</span>
        </button>
      ) : (
        <div className="nextrun">
          <span className="g">{next ? whenText(next.at) : delayed ? 'Paused for rain' : 'Nothing planned'}</span>
          <span className="l2 dim">{what}{next && delayed ? ', paused for rain' : ''}{s.lastSkipped && <span className="amber">{what ? '. ' : ''}{s.lastSkipped.name} was skipped today</span>}</span>
        </div>
      )}
      <div className="wkrow">
        {week.map((d, i) => {
          const live = d.runs.filter((r) => !r.skipped), quick = upcomingScheduled(s).filter((q) => dayKey(Date.parse(q.at)) === d.date)
          const k = live.length || quick.length ? ' wet' : d.runs.length ? ' skip' : ''
          const name = dayOf(d.date).toLocaleDateString('en-US', { weekday: 'long' })
          return (
            <button key={d.date} type="button" className={`wk${k}${i === 0 ? ' now' : ''}`} onClick={() => setDay(i)}
              aria-label={`${name}: ${[...live.map((r) => `${r.name} ${clockTime(r.at)}`), ...quick.map((q) => `quick run ${timeOf(Date.parse(q.at))}`)].join(', ') || (d.runs.length ? 'skipped' : 'no watering')}`}>
              <span>{name.slice(0, 2)}</span><i>{quick.length > 0 && <Clock size={14} strokeWidth={2.8} aria-hidden />}</i>
            </button>
          )
        })}
      </div>
      <div className="row3 qruns">{s.quickRuns.map((q) => <QuickButton key={q.id} q={q} onTap={() => a.quick(q)} onHold={() => setHold(q)} />)}</div>
      {day !== null && week[day] && (
        <DaySheet date={week[day].date} runs={week[day].runs} quick={upcomingScheduled(s).filter((q) => dayKey(Date.parse(q.at)) === week[day].date)}
          onSkip={(r) => a.skipRun(week[day].date, r)} onQuick={openQuick} onClose={() => setDay(null)} />
      )}
      {hold && <HoldSheet q={hold} summary={s} zones={data.irrigationZones.map((z) => ({ id: z.id, name: z.name.trim() }))} onClose={() => setHold(null)} />}
    </section>
  )
}
