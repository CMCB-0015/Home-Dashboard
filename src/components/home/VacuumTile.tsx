import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { House, ListChecks, LoaderCircle, Map as MapIcon, Pause, Play, TriangleAlert } from 'lucide-react'
import { HOME } from '../../config/home'
import { useHome } from '../../lib/useHome'
import { PICS } from '../../lib/pics'
import { VAC_GREY, doneBy, estimateRun, roomCenter } from '../../lib/vacuum'
import { pctX, pctY } from '../vacuum/FloorPlan'
import { HoldButton, VacStartSheet, visibleScheduled, type StartCmd } from '../vacuum/Scheduled'
import { describe, useVacuumActions } from '../vacuum/useVacuum'
import { Sheet } from '../Sheet'
import type { ScheduledClean, VacuumState } from '../../types'
import { Go, Quiet } from './bits'

// The Roborock on the Home page. On its dock: what it's doing, the next clean and the start
// buttons. Cleaning: the map with the rooms lighting up, where it is, and when it'll be done.

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
/** "8 PM" today, else "Fri 10 AM" */
function when(iso: string) {
  const d = new Date(iso), t = time(iso).replace(':00 ', ' ')
  return d.toDateString() === new Date().toDateString() ? `Today ${t}` : `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${t}`
}

/** The dock's jobs in a few words (the alert chip up top has the full sentence) */
function chore(v: VacuumState): string | null {
  if (v.state === 'error') return v.error ?? 'Needs a hand'
  if (v.dock.cleanWater === 'empty') return 'Refill the clean water'
  if (v.dock.dirtyWater === 'full') return 'Empty the dirty water'
  return v.dock.problem ?? null
}

export function PresetsSheet({ v, busy, onStart, onLater, onClose }: { v: VacuumState; busy: boolean; onStart: (id: string) => void; onLater: (title: string, subtitle: string, cmd: StartCmd, now: () => void) => void; onClose: () => void }) {
  return (
    <Sheet title="Presets" subtitle="Tap to start. Hold to start later" wide={false} onClose={onClose} icon={<ListChecks size={30} aria-hidden />} color="var(--color-vacuum)">
      <div className="flex flex-col gap-2.5">
        {v.presets.map((p) => {
          const e = estimateRun(v, { rooms: p.rooms, vacuum: p.vacuum, mop: p.mop })
          return (
            <HoldButton key={p.id} disabled={!p.available || busy} title={p.reason} onTap={() => { onClose(); onStart(p.id) }}
              onHold={() => { onClose(); onLater(p.name, p.sub, { action: 'preset', preset: p.id }, () => onStart(p.id)) }}
              className="flex min-h-[72px] select-none items-center gap-4 rounded-[22px] bg-lift px-5 text-left active:bg-lift-strong disabled:opacity-45">
              <span className="h-4 w-4 shrink-0 rounded-full" style={{ background: p.color }} />
              <span className="flex min-w-0 flex-col gap-0.5"><span className="truncate text-[20px] font-semibold">{p.name}</span><span className="truncate text-[17px] text-ink-dim">{p.available ? p.sub : 'Set up rooms'}</span></span>
              {e.state === 'none' ? <Play size={22} fill="currentColor" className="ml-auto" aria-hidden />
                : <span className="ml-auto flex shrink-0 flex-col items-end gap-0.5"><span className="text-[20px] font-semibold" style={{ color: e.state === 'partial' ? 'var(--color-amber)' : undefined }}>{e.minutes} min{e.state === 'partial' ? '+' : ''}</span><span className="text-[17px] text-ink-dim">Done {doneBy(e.minutes)}</span></span>}
            </HoldButton>
          )
        })}
      </div>
    </Sheet>
  )
}

function NextClean({ s, onOpen }: { s: ScheduledClean; onOpen: () => void }) {
  const warn = s.state !== 'pending'
  return (
    <button type="button" className="nextclean" onClick={onOpen} aria-label={warn ? `${s.name} was ${s.state}. ${s.reason ?? ''}` : `Next clean, ${when(s.at)}, ${s.name}`}>
      <span className="l1" style={warn ? { color: 'var(--amber)' } : undefined}>{warn ? (s.state === 'skipped' ? 'Skipped' : 'Missed') : when(s.at)}</span>
      <span className="l2 dim">{s.name}</span>
    </button>
  )
}

export function VacuumTile() {
  const { data } = useHome()
  const a = useVacuumActions()
  const navigate = useNavigate()
  const [presets, setPresets] = useState(false)
  const [later, setLater] = useState<{ title: string; subtitle: string; cmd: StartCmd; now: () => void } | null>(null)
  if (!data) return null
  const v = data.vacuum
  if (!v) return <section className="tile t-vac" aria-label="Vacuum"><div className="tt" style={{ top: 22 }}><Go to="/vacuum">Vacuum</Go></div><img className="dockpic off" src={PICS.dock} alt="" /><Quiet title="Not connected yet" line="Its page says what to set up" /></section>

  const d = describe(v)
  const moving = d.running || v.state === 'returning'
  const color = d.color === VAC_GREY ? 'var(--vac)' : d.color
  const map = <Link to="/vacuum" className="sq" aria-label="Map and rooms"><MapIcon size={26} strokeWidth={2.1} aria-hidden /></Link>
  const head = <><div className="wash" /><div className="tt" style={{ top: 22 }}><Go to="/vacuum" label="Vacuum, map and rooms">Vacuum</Go></div><div className="bat" style={{ color: (v.batteryPct ?? 100) < 20 ? 'var(--red)' : undefined }} aria-label={`Battery ${v.batteryPct ?? 'unknown'} percent`}>{v.batteryPct === null ? '–' : `${v.batteryPct}%`}</div></>

  if (moving) {
    const plan = d.run?.rooms ?? [], done = d.prog?.done ?? 0, robot = d.cur ? roomCenter(d.cur) : v.state === 'returning' ? HOME.vacuum.dock : null
    const left = v.finishAt ? Math.max(0, (Date.parse(v.finishAt) - Date.now()) / 60_000) : null
    const been = v.cleanMinutes ?? 0
    // How far along, from the time it's taken and the time it should still take
    const pct = left !== null && been + left > 0 ? Math.min(99, Math.max(1, Math.round((been / (been + left)) * 100))) : null
    const n = plan.length
    // One line each, never the same words twice: a long list of rooms becomes "3 rooms"
    const title = !d.running ? 'Heading home' : v.state === 'paused' ? 'Paused' : d.roomName.length > 20 && n > 1 ? `${n} rooms` : d.roomName
    const area = v.cleanAreaFt2 ? `${v.cleanAreaFt2.toLocaleString('en-US')} ft²` : ''
    const where = !d.running ? area : n > 1 ? (d.prog && d.prog.idx >= 0 ? `Room ${d.prog.idx + 1} of ${n}` : title === `${n} rooms` ? '' : `${n} rooms`) : v.state === 'paused' ? d.roomName : ''
    return (
      <section className={`tile t-vac${d.running ? ' cleaning' : ''}${v.state === 'paused' ? ' paused' : ''}`} style={{ '--c': color }} aria-label="Vacuum">
        {head}
        <div className="g vroom">{title}</div>
        <Link to="/vacuum" className="plan" aria-label="Map and rooms">
          {v.rooms.map((r) => { const i = plan.indexOf(r.id); return <img key={r.id} src={`${HOME.vacuum.mapPicture}/${r.id}.png`} alt="" style={{ opacity: !n ? 0.7 : i < 0 ? 0.16 : i < done ? 0.8 : i === done && d.running ? 1 : 0.45 }} /> })}
          {robot && <span className="bot" style={{ left: pctX(robot[0]), top: pctY(robot[1]) }} />}
        </Link>
        <div className="vstat">
          {d.running && pct !== null ? <div className="g vbig">{pct}%</div> : v.cleanMinutes !== null && <div className="g vbig mins">{been}<span className="unit2"> min</span></div>}
          {where && <div className="l2 dim">{where}</div>}
          {d.running && <div className="l3">{v.finishAt ? `Done ${time(v.finishAt).replace(/ [AP]M/, '')}` : v.finishingUp ? 'Finishing up' : area}</div>}
        </div>
        <div className="row3">
          {d.running
            ? <button type="button" className="full" onClick={() => void (v.state === 'paused' ? a.resume() : a.pause())}>{v.state === 'paused' ? <Play size={20} fill="currentColor" aria-hidden /> : <Pause size={20} fill="currentColor" aria-hidden />}{v.state === 'paused' ? 'Resume' : 'Pause'}</button>
            : <button type="button" className="full" disabled={!!a.starting} onClick={() => void a.full()}><Play size={18} fill="currentColor" aria-hidden />Full clean</button>}
          {d.running && <button type="button" className="sq" aria-label="Send it to its dock" onClick={() => void a.dock()}><House size={26} strokeWidth={2.1} aria-hidden /></button>}
          {map}
        </div>
      </section>
    )
  }

  const todo = chore(v), next = visibleScheduled(v)[0], drying = v.dock.mopDrying
  // At the dock with a run still going: it has just been told to start, or it stopped there to wash its mop
  const midRun = v.state === 'docked' ? v.run : null
  const starting = !!midRun && Date.now() - Date.parse(midRun.startedAt) < 120_000
  const dryFor = v.dock.dryingMinutes, dryLeft = dryFor ? `${dryFor >= 60 ? `${Math.floor(dryFor / 60)} h ` : ''}${dryFor % 60} min left` : null
  const full = estimateRun(v, { rooms: [], vacuum: true, mop: true })
  return (
    <section className="tile t-vac" style={{ '--c': 'var(--vac)' }} aria-label="Vacuum">
      {head}
      <Link to="/vacuum" className="dockpic" aria-label="Vacuum, map and rooms"><img src={PICS.dock} alt={`Roborock ${v.name} on its dock`} /></Link>
      <div className="g vroom">{v.state === 'error' ? 'Needs help' : v.state === 'idle' ? 'Off its dock' : starting ? 'Starting' : midRun ? 'Mid-clean' : 'Ready'}</div>
      <div className="vdock">
        {todo ? <div className="chore"><TriangleAlert size={20} strokeWidth={2.3} aria-hidden /><span>{todo}</span></div>
          : midRun ? (!starting && <div className="chore calm"><span>Stopped at its dock</span></div>)
          : drying ? <div className="chore calm"><span>Mop drying{dryLeft && <><br />{dryLeft}</>}</span></div> : null}
        {midRun ? v.finishAt && <div className="nextclean"><span className="l1">Done {time(v.finishAt).replace(/ [AP]M/, '')}</span></div>
          : next && <NextClean s={next} onOpen={() => navigate(`/vacuum?scheduled=${encodeURIComponent(next.id)}`)} />}
      </div>
      <div className="row3">
        <button type="button" className="full" disabled={!!a.starting} aria-busy={a.starting === 'full'} aria-label={`Full clean, vacuum and mop, all rooms${full.state === 'none' ? '' : `, about ${full.minutes} minutes`}`} onClick={() => void a.full()}>
          {a.starting ? <LoaderCircle size={20} strokeWidth={2.4} className="spin" aria-hidden /> : <Play size={18} fill="currentColor" aria-hidden />}{a.starting ? 'Starting…' : 'Full clean'}
        </button>
        <button type="button" className="sq" aria-label="Presets" onClick={() => setPresets(true)}><ListChecks size={26} strokeWidth={2.1} aria-hidden /></button>
        {map}
      </div>
      {presets && <PresetsSheet v={v} busy={!!a.starting} onStart={(id) => void a.preset(id)} onLater={(title, subtitle, cmd, now) => setLater({ title, subtitle, cmd, now })} onClose={() => setPresets(false)} />}
      {later && <VacStartSheet v={v} title={later.title} subtitle={later.subtitle} cmd={later.cmd} onStartNow={later.now} onClose={() => setLater(null)} />}
    </section>
  )
}

