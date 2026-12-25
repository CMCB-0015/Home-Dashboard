import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Clock, TriangleAlert } from 'lucide-react'
import { UndoBar } from '../UndoBar'
import type React from 'react'
import { useHome } from '../../lib/useHome'
import { useLongPress } from '../../lib/useLongPress'
import { QuickRunSheet, StartAt, When, defaultStart, startOk } from '../irrigation/QuickRunPicker'
import { inLabel, timeOf, whenLabel } from '../irrigation/scheduled'
import { estimateRun } from '../../lib/vacuum'
import type { ScheduledClean, VacuumState } from '../../types'

/**
 * Scheduled cleans ("Start at…"), kept by Panel on the Lenovo (server/vacuumScheduled.ts).
 * The vacuum's version of the Rachio scheduled quick run: same pop-up, same time picker.
 */
const btn = 'h-14 flex-1 rounded-full bg-lift text-[17px] font-semibold active:bg-lift-strong'
export type StartCmd = ScheduledClean['cmd']

export function useVacuumScheduled() {
  const { send } = useHome()
  const call = useCallback((body: Record<string, unknown>) => send('vacuum/scheduled', body), [send])
  return {
    add: (cmd: StartCmd, at: number) => call({ action: 'add', cmd, at: new Date(at).toISOString() }),
    update: (id: string, cmd: StartCmd, at: number) => call({ action: 'update', id, cmd, at: new Date(at).toISOString() }),
    cancel: (id: string) => call({ action: 'cancel', id }),
    dismiss: (id: string) => call({ action: 'dismiss', id }),
    runNow: (id: string) => call({ action: 'run-now', id }),
  }
}

/** Minutes the command would take, from the learned times (null = no estimate yet) */
export function estimateOf(v: VacuumState, cmd: StartCmd): number | null {
  const p = cmd.action === 'preset' ? v.presets.find((x) => x.id === cmd.preset) : null
  const e = estimateRun(v, p ? { rooms: p.rooms, vacuum: p.vacuum, mop: p.mop } : { rooms: cmd.rooms ?? [], vacuum: cmd.vacuum !== false, mop: cmd.mop !== false, passes: cmd.passes })
  return e.state === 'none' ? null : e.minutes
}

/**
 * Start sheet: what will run, Starts: Now | Start at…, then Start or Schedule.
 * Opened from the clock beside Start on Map & rooms, or by pressing and holding a preset.
 * With `edit`, it's the scheduled clean's Edit (opens on Start at…, button says Save).
 */
export function VacStartSheet({ v, title, subtitle, cmd, edit, onStartNow, onClose }: {
  v: VacuumState
  title: string
  subtitle: string
  cmd: StartCmd
  edit?: ScheduledClean
  onStartNow: () => void
  onClose: () => void
}) {
  const s = useVacuumScheduled()
  const [later, setLater] = useState(!!edit)
  const [at, setAt] = useState<number>(() => (edit ? Date.parse(edit.at) : defaultStart()))
  const [busy, setBusy] = useState(false)
  const est = estimateOf(v, cmd)
  const schedule = async () => {
    setBusy(true)
    const ok = await (edit ? s.update(edit.id, cmd, at) : s.add(cmd, at))
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <QuickRunSheet eyebrow={edit ? 'Scheduled clean' : undefined} title={title} subtitle={`${subtitle}${est ? `, ~${est} min` : ''}`} onClose={onClose}>
      <When later={later} onChange={setLater} />
      {later && <StartAt value={at} onChange={setAt} minutes={est ?? 0} note={est ? `done ~${timeOf(at + est * 60_000)}` : undefined} />}
      {later ? (
        <button type="button" disabled={!startOk(at) || busy} onClick={() => void schedule()}
          className="h-16 rounded-full bg-ink px-6 text-[20px] font-semibold text-on-ink disabled:opacity-40">
          {busy ? 'Saving…' : `${edit ? 'Save' : 'Schedule'} for ${whenLabel(at)}`}
        </button>
      ) : (
        <button type="button" onClick={async () => { if (edit) { if (await s.runNow(edit.id)) onClose() } else { onClose(); onStartNow() } }} className="h-16 rounded-full bg-ink px-6 text-[20px] font-semibold text-on-ink disabled:opacity-40">
          Start {title}{est ? `, ~${est} min` : ''}
        </button>
      )}
    </QuickRunSheet>
  )
}

/** What a scheduled clean will do, in words: "Vacuum + mop · Master, Margaux’s, Guest · Balanced · Medium water" */
export function cleanDetail(v: VacuumState, s: ScheduledClean) {
  const p = s.cmd.action === 'preset' ? v.presets.find((x) => x.id === s.cmd.preset) : null
  const vac = p ? p.vacuum : s.cmd.vacuum !== false, mop = p ? p.mop : s.cmd.mop !== false
  const mode = vac && mop ? 'Vacuum + mop' : vac ? 'Vacuum only' : 'Mop only'
  const all = s.rooms.length >= v.rooms.length
  const rooms = all ? 'whole home' : s.rooms.map((id) => v.rooms.find((r) => r.id === id)?.name.replace(/ (bedroom|room)$/i, '') ?? id).join(', ')
  const extra = [s.cmd.suction && s.cmd.suction[0].toUpperCase() + s.cmd.suction.slice(1), s.cmd.water && mop && `${s.cmd.water[0].toUpperCase() + s.cmd.water.slice(1)} water`, s.cmd.passes && s.cmd.passes > 1 && `${s.cmd.passes}×`].filter(Boolean)
  return [mode, rooms, ...extra].join(', ')
}

/** Details: when, what, estimate; Edit · Start now · Cancel (5 s Undo). Skipped / missed: why, Run now · Dismiss. */
export function VacScheduledSheet({ v, s, onEdit, onCancel, onClose }: { v: VacuumState; s: ScheduledClean; onEdit: () => void; onCancel: () => void; onClose: () => void }) {
  const act = useVacuumScheduled()
  const at = Date.parse(s.at)
  const est = estimateOf(v, s.cmd)
  const done = s.state !== 'pending'
  const created = new Date(s.createdAt)
  return (
    <QuickRunSheet eyebrow={done ? (s.state === 'skipped' ? 'Clean skipped' : 'Clean missed') : 'Scheduled clean'} title={whenLabel(at)}
      subtitle={done ? s.reason ?? undefined : `${inLabel(at)}, set ${created.toLocaleDateString('en-US', { weekday: 'short' })} ${timeOf(created.getTime())}`} onClose={onClose}>
      <div className="flex flex-col gap-1 rounded-[24px] bg-lift px-5 py-4">
        <span className="text-[20px] font-semibold">{s.name}</span>
        <span className="text-[17px] text-ink-dim">{cleanDetail(v, s)}</span>
        {est !== null && <span className="text-[17px] text-ink-dim">About {est} min{!done && `, done about ${timeOf(at + est * 60_000)}`}</span>}
      </div>
      {done ? (
        <div className="flex gap-2.5">
          <button type="button" onClick={async () => { if (await act.dismiss(s.id)) onClose() }} className={btn}>Dismiss</button>
          <button type="button" onClick={async () => { if (await act.runNow(s.id)) onClose() }} className="h-14 flex-[1.4] rounded-full bg-ink text-[17px] font-semibold text-on-ink">Run now</button>
        </div>
      ) : (
        <>
          <p className="px-1 text-[17px] leading-relaxed text-ink-dim">Skips (with a chip) if the robot is already cleaning, cleaned {s.rooms.length === 1 ? 'this room' : 'these rooms'} in the last 2 h, the dock can’t mop, or the battery is under 20%.</p>
          <div className="flex gap-2.5">
            <button type="button" onClick={onEdit} className={btn}>Edit</button>
            <button type="button" onClick={() => { onCancel(); onClose() }} className={`${btn} text-critical`}>Cancel it</button>
            <button type="button" onClick={async () => { if (await act.runNow(s.id)) onClose() }} className="h-14 flex-1 rounded-full bg-ink text-[17px] font-semibold text-on-ink">Start now</button>
          </div>
        </>
      )}
    </QuickRunSheet>
  )
}

/** Cancel with a 5-second Undo bar (like the Rachio quick runs and calendar deletes) */
export function useCancelCleanWithUndo(): { cancel: (s: ScheduledClean) => void; bar: ReactNode } {
  const act = useVacuumScheduled()
  const [pending, setPending] = useState<ScheduledClean | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const actRef = useRef(act); actRef.current = act
  const latest = useRef(pending); latest.current = pending
  const commit = (s: ScheduledClean) => { if (timer.current) clearTimeout(timer.current); timer.current = null; setPending(null); void actRef.current.cancel(s.id) }
  const cancel = (s: ScheduledClean) => {
    if (latest.current) commit(latest.current)
    if (Date.parse(s.at) - Date.now() < 10_000) { void act.cancel(s.id); return }
    setPending(s)
    timer.current = setTimeout(() => commit(s), 5000)
  }
  const undo = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; setPending(null) }
  useEffect(() => () => { if (latest.current) { if (timer.current) clearTimeout(timer.current); void actRef.current.cancel(latest.current.id) } }, [])
  const bar = pending && <UndoBar id={pending.id} text={`Canceled ${pending.name}, ${whenLabel(Date.parse(pending.at))}`} onUndo={undo} />
  return { cancel, bar }
}

/** Short time for the narrow card: "8:00 PM" today, else "Wed 10 AM" */
function shortWhen(t: number) {
  const d = new Date(t), today = new Date()
  const time = timeOf(t).replace(':00 ', ' ')
  return d.toDateString() === today.toDateString() ? timeOf(t) : `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${time}`
}

/** Card row for the next scheduled clean (or one that was skipped / missed) */
export function NextCleanRow({ s, onOpen }: { s: ScheduledClean; onOpen: () => void }) {
  const warn = s.state !== 'pending'
  return (
    <button type="button" onClick={onOpen} className="card2 flex min-h-[68px] w-full items-center gap-3 rounded-[26px] px-5 text-left text-[17px] active:opacity-85">
      {warn ? <TriangleAlert size={22} className="shrink-0 text-amber" aria-hidden /> : <Clock size={22} strokeWidth={2.1} className="shrink-0 text-ink-dim" aria-hidden />}
      <span className="min-w-0 truncate font-semibold">{warn ? `${s.state === 'skipped' ? 'Skipped' : 'Missed'}, ${s.name}` : s.name}</span>
      <span className="ml-auto min-w-0 truncate text-right text-ink-dim">{warn ? s.reason : shortWhen(Date.parse(s.at))}</span>
    </button>
  )
}

/** The list shown on the card/page: pending first by time, then skipped / missed */
export const visibleScheduled = (v: VacuumState) => [...(v.scheduled ?? [])].sort((a, b) => (a.state === 'pending' ? 0 : 1) - (b.state === 'pending' ? 0 : 1) || Date.parse(a.at) - Date.parse(b.at))

/** A button where a tap does one thing and press-and-hold another (presets: tap = start now, hold = Start sheet) */
export function HoldButton({ onTap, onHold, children, ...rest }: { onTap: () => void; onHold: () => void; children: ReactNode } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'>) {
  const lp = useLongPress(onTap, onHold)
  return <button type="button" {...rest} {...lp}>{children}</button>
}
