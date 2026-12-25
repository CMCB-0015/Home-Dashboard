import { useCallback, useEffect, useRef, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { UndoBar } from '../UndoBar'
import type { IrrigationSummary, ScheduledQuickRun } from '../../types'
import { useIrrigationActions } from './useIrrigationActions'
import { QuickRunPicker, QuickRunSheet, SchedulePicker, type PickZone } from './QuickRunPicker'
import { inLabel, timeOf, totalMinutes, whenLabel, MINUTE } from './scheduled'

const btn = 'h-14 flex-1 rounded-full bg-lift text-[17px] font-semibold active:bg-lift-strong'

/**
 * Details of a quick run set to start later: when, its zones, and Edit / Start
 * now / Cancel. A waiting run (due, but something else is watering) offers
 * Start now / Cancel; a missed one Run now / Dismiss.
 */
export function ScheduledRunSheet({ run, summary, zones, onCancel, onClose }: {
  run: ScheduledQuickRun; summary: IrrigationSummary; zones: PickZone[]
  onCancel: (r: ScheduledQuickRun) => void; onClose: () => void
}) {
  const a = useIrrigationActions()
  const [editing, setEditing] = useState(false)
  const at = Date.parse(run.at)
  const total = totalMinutes(run.zones)
  const rows = run.zones.map((z) => ({ zoneId: z.zoneId, minutes: z.minutes }))

  if (editing && run.schedule) {
    // A whole schedule: only the time changes (Rachio's schedule decides the zones)
    return (
      <QuickRunSheet eyebrow="Edit scheduled run" title={run.schedule} onClose={onClose}>
        <SchedulePicker zoneNames={run.zones.map((z) => z.name)} minutes={total} initialAt={at} editId={run.id} summary={summary}
          onStart={() => { onClose(); void a.runScheduledNow(run.id) }}
          onSchedule={(t) => { onClose(); void a.updateScheduled(run.id, rows, t) }} />
      </QuickRunSheet>
    )
  }
  if (editing) {
    return (
      <QuickRunSheet title="Edit scheduled quick run" onClose={onClose}>
        <QuickRunPicker zones={zones} first={rows[0]} firstRows={rows} initialAt={at} editId={run.id} summary={summary}
          onStart={(r) => { onClose(); void a.runScheduledNow(run.id, r) }}
          onSchedule={(r, t) => { onClose(); void a.updateScheduled(run.id, r, t) }} />
      </QuickRunSheet>
    )
  }

  const missed = run.state === 'missed', waiting = run.state === 'waiting'
  return (
    <QuickRunSheet title={whenLabel(at)} eyebrow={missed ? 'Quick run missed' : waiting ? 'Quick run waiting' : 'Scheduled quick run'}
      subtitle={missed || waiting ? undefined : `${inLabel(at)}, set ${whenLabel(Date.parse(run.createdAt))}`} onClose={onClose}>
      {(missed || waiting) && run.reason && (
        <p className="flex items-start gap-3 rounded-[22px] bg-amber-dim px-5 py-4 text-[17px] font-semibold">
          <TriangleAlert size={22} className="mt-0.5 shrink-0 text-amber" aria-hidden />
          <span>{run.reason}{waiting && run.reason.endsWith('is watering') ? '. It starts as soon as that ends.' : '.'}</span>
        </p>
      )}
      {run.schedule && <p className="px-1 text-[17px] text-ink-dim">Starts the <b className="font-semibold text-ink">{run.schedule}</b> schedule. Zone times are Rachio’s on the day</p>}
      <ol className="flex flex-col gap-2" aria-label="Zones">
        {run.zones.map((z, k) => (
          <li key={z.zoneId} className="flex h-14 items-center gap-3 rounded-full bg-lift px-5 text-[17px] font-semibold">
            <span className="text-ink-dim">{k + 1}</span><span className="min-w-0 flex-1 truncate">{z.name}</span><span>{run.schedule ? '~' : ''}{z.minutes} min</span>
          </li>
        ))}
      </ol>
      <p className="px-1 text-[17px] text-ink-dim">{run.schedule ? '~' : ''}{total} min in all{!missed && !waiting ? <>, done about <b className="font-semibold text-ink">{timeOf(at + total * MINUTE)}</b></> : null}</p>
      {missed ? (
        <div className="flex gap-2.5">
          <button type="button" onClick={() => { onClose(); void a.dismissScheduled(run.id) }} className={btn}>Dismiss</button>
          <button type="button" onClick={() => { onClose(); void a.runScheduledNow(run.id) }} className="h-14 flex-[1.4] rounded-full bg-ink text-[17px] font-semibold text-on-ink">Run now, {total} min</button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2.5">
          {!waiting && <button type="button" onClick={() => setEditing(true)} className={btn}>Edit</button>}
          <button type="button" onClick={() => { onClose(); onCancel(run) }} className={`${btn} text-critical`}>Cancel it</button>
          <button type="button" onClick={() => { onClose(); void a.runScheduledNow(run.id) }} className="h-14 flex-1 rounded-full bg-ink text-[17px] font-semibold text-on-ink">Start now</button>
        </div>
      )}
    </QuickRunSheet>
  )
}

/**
 * Cancel with a 5-second Undo (like deleting a calendar event): the run is hidden
 * right away and only cancelled on the server when the 5 seconds run out.
 */
export function useCancelWithUndo() {
  const a = useIrrigationActions()
  const [pending, setPending] = useState<ScheduledQuickRun | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const commit = useCallback((r: ScheduledQuickRun) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    setPending(null)
    void a.cancelScheduled(r.id)
  }, [a])
  const cancel = (r: ScheduledQuickRun) => {
    if (pending) commit(pending)
    // Due within the next few seconds: cancel straight away
    if (Date.parse(r.at) - Date.now() < 10_000) { void a.cancelScheduled(r.id); return }
    setPending(r)
    timer.current = setTimeout(() => commit(r), 5000)
  }
  const undo = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; setPending(null) }
  // Leaving the page: finish the cancel now
  // (refs, not deps: the actions object is new on every render, and a cleanup
  // that ran on every render would cancel straight away and skip the Undo)
  const latest = useRef(pending); latest.current = pending
  const actions = useRef(a); actions.current = a
  useEffect(() => () => { if (latest.current) { if (timer.current) clearTimeout(timer.current); void actions.current.cancelScheduled(latest.current.id) } }, [])
  const bar = pending && <UndoBar id={pending.id} text={`Canceled the quick run ${whenLabel(Date.parse(pending.at))}`} onUndo={undo} />
  return { cancel, hiddenId: pending?.id ?? null, bar }
}
