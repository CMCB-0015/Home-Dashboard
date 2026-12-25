import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CalendarDays, Clock, Plus, TriangleAlert, X } from 'lucide-react'
import { MiniMonth, minLabel, parseTime } from '../calendar/EventEditor'
import { Sheet } from '../Sheet'
import type { IrrigationSummary } from '../../types'
import { clearTimes, dayKey, inLabel, overlaps, timeOf, whenLabel, MINUTE } from './scheduled'

/** Longest quick run per zone, in minutes (Connor: never more than an hour) */
export const MAX_MINUTES = 60
/** Where the wheel starts for a zone with no time of its own */
export const DEFAULT_MINUTES = 10
const SHORTCUTS = [2, 5, 10, 15, 30]
const ROW = 48

// ── Minute wheel ──────────────────────────────────────────────────────────
/**
 * A flick-to-pick column of minutes (1–60). Snaps to a row; tap a number to
 * pick it; arrow keys step. The middle row is the value.
 */
export function MinuteWheel({ value, onChange, rows = 3 }: { value: number; onChange: (m: number) => void; rows?: 3 | 5 }) {
  const ref = useRef<HTMLDivElement>(null)
  const pad = ((rows - 1) / 2) * ROW
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fromScroll = useRef(false)

  // Put the wheel on the value (first show, row switch, shortcut tap)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (fromScroll.current) { fromScroll.current = false; return }
    const top = (value - 1) * ROW
    if (Math.abs(el.scrollTop - top) < 2) return
    if (el.dataset.ready) el.scrollTo({ top, behavior: 'smooth' })
    else { el.scrollTop = top; el.dataset.ready = '1' }
  }, [value])
  useEffect(() => () => { if (settle.current) clearTimeout(settle.current) }, [])

  const onScroll = () => {
    if (settle.current) clearTimeout(settle.current)
    settle.current = setTimeout(() => {
      const el = ref.current
      if (!el) return
      const m = Math.min(MAX_MINUTES, Math.max(1, Math.round(el.scrollTop / ROW) + 1))
      if (m !== value) { fromScroll.current = true; onChange(m) }
    }, 90)
  }

  return (
    <div className="relative select-none" style={{ height: rows * ROW }}>
      {/* Selection band */}
      <div className="pointer-events-none absolute inset-x-0 rounded-[18px] bg-lift" style={{ top: pad, height: ROW }} />
      <div ref={ref} onScroll={onScroll} tabIndex={0} role="spinbutton" aria-label="Run time in minutes"
        aria-valuemin={1} aria-valuemax={MAX_MINUTES} aria-valuenow={value} aria-valuetext={`${value} minutes`}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); onChange(Math.max(1, value - 1)) }
          if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); onChange(Math.min(MAX_MINUTES, value + 1)) }
        }}
        className="no-scrollbar relative h-full snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-[18px] outline-none focus-visible:outline-3 focus-visible:outline-ink"
        style={{ paddingTop: pad, paddingBottom: pad, maskImage: 'linear-gradient(180deg, transparent, #000 30%, #000 70%, transparent)', WebkitMaskImage: 'linear-gradient(180deg, transparent, #000 30%, #000 70%, transparent)' }}>
        {Array.from({ length: MAX_MINUTES }, (_, k) => k + 1).map((m) => (
          <button key={m} type="button" tabIndex={-1} onClick={() => onChange(m)} aria-hidden
            className={`flex w-full snap-center items-baseline justify-center gap-2 font-display font-semibold ${m === value ? 'text-[34px]' : 'text-[24px] text-ink-faint'}`} style={{ height: ROW, lineHeight: `${ROW}px` }}>
            {m}{m === value && <span className="font-body text-[17px] font-medium text-ink-dim">min</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Quick run: zones + times ──────────────────────────────────────────────
export interface PickZone { id: string; name: string }
export interface RunRow { zoneId: string; minutes: number }

/**
 * Pick how long to run one zone, optionally add more zones (each with its own
 * time, run one after another), then Start. Used in the Irrigation page's
 * pop-up and the card's hold panel.
 */
export function QuickRunPicker({ zones, first, firstRows, onStart, onSchedule, summary, initialAt, editId, compact = false }: {
  zones: PickZone[]
  first: RunRow
  /** Editing a scheduled run: its zones */
  firstRows?: RunRow[]
  onStart: (rows: RunRow[]) => void
  /** Start later (“Start at…”); without it the picker only starts now */
  onSchedule?: (rows: RunRow[], at: number) => void
  /** Rachio's runs and other scheduled quick runs, for the overlap check */
  summary?: IrrigationSummary
  /** Editing a scheduled run: its start time (opens on Start at…) */
  initialAt?: number
  editId?: string
  compact?: boolean
}) {
  const [rows, setRows] = useState<RunRow[]>(firstRows?.length ? firstRows : [first])
  const [later, setLater] = useState(initialAt !== undefined)
  const [at, setAt] = useState<number>(() => initialAt ?? defaultStart())
  const [sel, setSel] = useState(0)
  const [adding, setAdding] = useState(false)
  const name = (id: string) => zones.find((z) => z.id === id)?.name ?? 'Zone'
  const left = zones.filter((z) => !rows.some((r) => r.zoneId === z.id))
  const setMin = (m: number) => setRows((rs) => rs.map((r, k) => (k === sel ? { ...r, minutes: m } : r)))
  const total = rows.reduce((n, r) => n + r.minutes, 0)
  const cur = rows[sel] ?? rows[0]
  const multi = rows.length > 1

  return (
    // Starting later: how long on the left, when on the right, so it all fits without scrolling
    <div data-wide={later || undefined} className={later ? 'grid gap-x-9 gap-y-5 fit:grid-cols-2' : 'flex flex-col gap-3'}>
      <div className="flex flex-col gap-3">
        {/* The run: one row per zone; tap a row to set its time on the wheel */}
        {multi && (
          <ol className="flex flex-col gap-2" aria-label="Zones in this quick run">
            {rows.map((r, k) => (
              <li key={r.zoneId} className="flex items-center gap-1.5">
                <button type="button" onClick={() => setSel(k)} aria-pressed={k === sel}
                  className={`flex h-14 min-w-0 flex-1 items-center gap-3 rounded-full px-5 text-left text-[17px] font-semibold ${k === sel ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`}>
                  <span className="opacity-70">{k + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{name(r.zoneId)}</span>
                  <span>{r.minutes} min</span>
                </button>
                <button type="button" aria-label={`Remove ${name(r.zoneId)}`}
                  onClick={() => { setRows((rs) => rs.filter((_, j) => j !== k)); setSel((s) => (s >= k ? Math.max(0, s - 1) : s)) }}
                  className="flex h-14 w-12 shrink-0 items-center justify-center rounded-full text-ink-dim active:bg-lift"><X size={24} aria-hidden /></button>
              </li>
            ))}
          </ol>
        )}

        {multi && <p className="-mb-1 px-1 text-[17px] text-ink-dim">Time for <b className="font-semibold text-ink">{name(cur.zoneId)}</b></p>}
        <MinuteWheel value={cur.minutes} onChange={setMin} rows={compact ? 3 : 5} />
        <div className="grid grid-cols-5 gap-1.5">
          {SHORTCUTS.map((m) => (
            <button key={m} type="button" onClick={() => setMin(m)} aria-pressed={m === cur.minutes} className={`h-14 rounded-full text-[17px] font-semibold ${m === cur.minutes ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`}>{m}</button>
          ))}
        </div>

        {/* Add another zone */}
        {adding ? (
          <div className="flex flex-col gap-2 rounded-[26px] bg-lift p-3">
            <div className="flex items-center justify-between pl-2">
              <p className="text-[17px] font-semibold">Then run</p>
              <button type="button" onClick={() => setAdding(false)} aria-label="Cancel adding a zone" className="flex h-12 w-12 items-center justify-center rounded-full text-ink-dim active:bg-lift-strong"><X size={24} aria-hidden /></button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {left.map((z) => (
                <button key={z.id} type="button"
                  onClick={() => { setRows((rs) => [...rs, { zoneId: z.id, minutes: DEFAULT_MINUTES }]); setSel(rows.length); setAdding(false) }}
                  className="h-14 rounded-full bg-lift-strong px-5 text-[17px] font-semibold active:opacity-80">{z.name}</button>
              ))}
            </div>
          </div>
        ) : left.length > 0 && (
          <button type="button" onClick={() => setAdding(true)}
            className="flex h-14 items-center justify-center gap-2 rounded-full bg-lift text-[17px] font-semibold active:bg-lift-strong">
            <Plus size={22} strokeWidth={2.3} aria-hidden />Add another zone
          </button>
        )}
      </div>

      <div className="flex flex-col gap-3">
        {onSchedule && <When later={later} onChange={setLater} />}
        {later && onSchedule && <StartAt value={at} onChange={setAt} summary={summary} minutes={total} editId={editId} />}
        {later && onSchedule ? (
          <button type="button" disabled={!startOk(at)} onClick={() => onSchedule(rows, at)} className="mt-auto h-16 rounded-full bg-ink px-6 text-[20px] font-semibold text-on-ink disabled:opacity-40">
            {editId ? 'Save' : 'Schedule'}{multi ? ` ${rows.length} zones` : ''} for {whenLabel(at)}
          </button>
        ) : (
          <button type="button" onClick={() => onStart(rows)} className="h-16 rounded-full bg-ink px-6 text-[20px] font-semibold text-on-ink">
            {editId ? `Start now, ${total} min` : multi ? `Start ${rows.length} zones, ${total} min` : `Start${compact ? '' : ` ${name(cur.zoneId)}`}, ${cur.minutes} min`}
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * A whole Rachio schedule (a schedule chip, e.g. "Lawns"): its zones, then
 * Starts: Now | Start at… — no minute wheel, the schedule sets its own times.
 * At the time Panel starts the schedule itself, so that day's Rachio times win.
 */
export function SchedulePicker({ zoneNames, minutes, onStart, onSchedule, summary, initialAt, editId }: {
  zoneNames: string[]
  /** Rachio's estimate for the whole schedule */
  minutes?: number
  onStart: () => void
  onSchedule: (at: number) => void
  summary?: IrrigationSummary
  initialAt?: number
  editId?: string
}) {
  const [later, setLater] = useState(initialAt !== undefined)
  const [at, setAt] = useState<number>(() => initialAt ?? defaultStart())
  return (
    <div className="flex flex-col gap-3">
      <p className="px-1 text-[17px] text-ink-dim">{zoneNames.length ? zoneNames.join(', ') : 'The whole schedule'}{minutes ? `, ~${minutes} min` : ''}</p>
      <When later={later} onChange={setLater} />
      {later && <StartAt value={at} onChange={setAt} summary={summary} minutes={minutes ?? 10} editId={editId}
        note={minutes ? `done ~${timeOf(at + minutes * MINUTE)}` : undefined} />}
      {later ? (
        <button type="button" disabled={!startOk(at)} onClick={() => onSchedule(at)}
          className="h-16 rounded-full bg-ink px-6 text-[20px] font-semibold text-on-ink disabled:opacity-40">
          {editId ? 'Save' : 'Schedule'} for {whenLabel(at)}
        </button>
      ) : (
        <button type="button" onClick={onStart} className="h-16 rounded-full bg-ink px-6 text-[20px] font-semibold text-on-ink disabled:opacity-40">
          {editId ? 'Start now' : 'Start'}{minutes ? `, ~${minutes} min` : ''}
        </button>
      )}
    </div>
  )
}

/** Now, or at a set time */
export function When({ later, onChange }: { later: boolean; onChange: (later: boolean) => void }) {
  return (
    <div role="radiogroup" aria-label="When to start" className="flex rounded-full bg-lift p-1">
      {([false, true] as const).map((v) => (
        <button key={String(v)} type="button" role="radio" aria-checked={later === v} onClick={() => onChange(v)}
          className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-full text-[17px] font-semibold ${later === v ? 'bg-ink text-on-ink' : 'text-ink-dim'}`}>
          {v ? <><Clock size={20} strokeWidth={2.2} aria-hidden />Later</> : 'Now'}
        </button>
      ))}
    </div>
  )
}

// ── Start at…: day + time ─────────────────────────────────────────────────
const AHEAD_DAYS = 14
export const startOk = (t: number) => t >= Date.now() + MINUTE && t <= Date.now() + AHEAD_DAYS * 86_400_000

/** The next whole hour (at least 15 min away) */
export function defaultStart() {
  const d = new Date(Date.now() + 15 * MINUTE)
  d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1)
  return d.getTime()
}
const minOfDay = (t: number) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes() }
const withDay = (t: number, ymd: string) => { const [y, m, dd] = ymd.split('-').map(Number); const d = new Date(t); d.setFullYear(y, m - 1, dd); return d.getTime() }
const withMin = (t: number, min: number) => { const d = new Date(t); d.setHours(Math.floor(min / 60), min % 60, 0, 0); return d.getTime() }

/**
 * Day buttons (today + the next 4, a calendar for further out) and a time you can
 * type ("6a", "545p") or pick (hour, minute, AM / PM), like the calendar editor's
 * picker. Warns when the run would overlap a Rachio run
 * or another scheduled quick run, with the nearest clear times one tap away.
 */
export function StartAt({ value, onChange, summary, minutes, editId, note }: { value: number; onChange: (t: number) => void; summary?: IrrigationSummary; minutes: number; editId?: string
  /** Extra words after "Tomorrow 7:00 AM · in 20 h" (e.g. the estimated finish) */
  note?: string }) {
  const [month, setMonth] = useState(false)
  const [typed, setTyped] = useState<string | null>(null)
  const today = dayKey(Date.now())
  const days = Array.from({ length: 5 }, (_, k) => { const d = new Date(); d.setDate(d.getDate() + k); return d })
  const picked = dayKey(value)
  const v = minOfDay(value), h24 = Math.floor(v / 60), mi = v % 60, pm = h24 >= 12
  const parsed = typed !== null && typed.trim() !== '' ? parseTime(typed) : null
  const bad = typed !== null && typed.trim() !== '' && parsed === null
  const past = value < Date.now() + MINUTE
  const tooFar = value > Date.now() + AHEAD_DAYS * 86_400_000
  const clash = summary && !past ? overlaps(summary, value, minutes, editId) : []
  const fix = summary && clash.length ? clearTimes(summary, value, minutes, editId) : null
  const pick = (on: boolean) => (on ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong')
  const cell = (on: boolean) => `h-12 rounded-full text-[17px] font-semibold ${pick(on)}`
  const dayBtn = (on: boolean) => `flex h-16 flex-1 flex-col items-center justify-center rounded-[22px] px-2 text-[17px] font-semibold leading-tight ${pick(on)}`
  const nearestHour = (h: number) => { const am = (h % 12) * 60 + mi, p = am + 720; return Math.abs(am - v) <= Math.abs(p - v) ? am : p }
  const range = (o: { start: number; end: number }) => `${timeOf(o.start).replace(/ [AP]M$/, (new Date(o.start).getHours() >= 12) === (new Date(o.end).getHours() >= 12) ? '' : '$&')}–${timeOf(o.end)}`

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Day">
        {days.map((d, k) => {
          const key = dayKey(d), on = key === picked
          return (
            <button key={key} type="button" aria-pressed={on} onClick={() => { setMonth(false); onChange(withDay(value, key)) }}
              className={dayBtn(on)}>
              {k === 0 ? 'Today' : k === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short' })}
              <span className="text-[15px] font-medium opacity-75">{k < 2 ? d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' }) : d.getDate()}</span>
            </button>
          )
        })}
        {!days.some((d) => dayKey(d) === picked) && (
          <button type="button" aria-pressed onClick={() => setMonth((m) => !m)} className={dayBtn(true)}>
            {new Date(value).toLocaleDateString('en-US', { weekday: 'short' })}<span className="text-[15px] font-medium opacity-75">{new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
          </button>
        )}
        <button type="button" aria-label="Pick another date" aria-expanded={month} onClick={() => setMonth((m) => !m)}
          className={`flex h-16 w-14 shrink-0 items-center justify-center rounded-[22px] ${pick(month)}`}><CalendarDays size={24} strokeWidth={2.1} aria-hidden /></button>
      </div>
      {month && <MiniMonth value={picked} min={today} onPick={(d) => { onChange(withDay(value, d)); setMonth(false) }} />}

      <div className="flex items-center gap-2.5">
        <input value={typed ?? minLabel(v)} aria-label={`Start time: ${minLabel(v)}. Type a time or pick one`} inputMode="text" autoComplete="off" spellCheck={false}
          onFocus={(e) => { const el = e.target; setTimeout(() => el.select(), 0) }}
          onChange={(e) => { setTyped(e.target.value); const m = parseTime(e.target.value); if (m !== null) onChange(withMin(value, m)) }}
          onBlur={() => setTyped(null)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur() } }}
          className="h-14 w-[126px] rounded-full bg-lift px-2 text-center text-[20px] font-semibold text-ink outline-none focus:outline-3 focus:outline-ink" style={{ boxShadow: bad ? `inset 0 0 0 3px ${AMBER_C}` : undefined }} />
        <span className="min-w-0 flex-1 text-[17px] font-semibold" aria-live="polite"
          style={{ color: bad || past || tooFar ? AMBER_C : 'var(--color-good)' }}>
          {bad ? 'Not a time yet' : past ? 'That time has passed' : tooFar ? 'Up to 14 days ahead' : `${whenLabel(value)}, ${inLabel(value)}${note ? `, ${note}` : ''}`}
        </span>
      </div>
      <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Hour">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => {
          const on = (h24 % 12 || 12) === h
          return <button type="button" key={h} aria-pressed={on} onClick={() => { setTyped(null); onChange(withMin(value, nearestHour(h))) }} className={cell(on)}>{h}</button>
        })}
      </div>
      <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Minute">
        {[0, 10, 15, 20, 30, 45].map((m) => {
          const on = mi === m
          return <button type="button" key={m} aria-pressed={on} onClick={() => { setTyped(null); onChange(withMin(value, h24 * 60 + m)) }} className={cell(on)}>:{String(m).padStart(2, '0')}</button>
        })}
      </div>
      <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="AM or PM">
        {(['AM', 'PM'] as const).map((x) => {
          const on = (x === 'PM') === pm
          return <button type="button" key={x} role="radio" aria-checked={on} onClick={() => { setTyped(null); if (!on) onChange(withMin(value, v + (x === 'PM' ? 720 : -720))) }} className={cell(on)}>{x}</button>
        })}
      </div>

      {clash.length > 0 && (
        <div role="status" className="flex flex-col gap-3 rounded-[22px] bg-amber-dim px-5 py-4 text-[17px]">
          <p className="flex items-start gap-3"><TriangleAlert size={22} className="mt-px shrink-0 text-amber" aria-hidden />
            <span>Runs into {clash.map((o) => <span key={o.start} className="font-semibold">{o.name} <span className="font-normal">{range(o)}</span></span>).reduce<ReactNode[]>((acc, el, k) => (k ? [...acc, ', ', el] : [el]), [])}. It would wait for it to finish.</span></p>
          {fix && (fix.after || fix.before) && (
            <div className="flex flex-wrap gap-1.5">
              {fix.before && <button type="button" onClick={() => { setTyped(null); onChange(fix.before!) }} className="h-12 rounded-full bg-surface px-5 font-semibold active:opacity-80">Start {whenLabel(fix.before)} <span className="text-ink-dim">(ends before)</span></button>}
              {fix.after && <button type="button" onClick={() => { setTyped(null); onChange(fix.after!) }} className="h-12 rounded-full bg-surface px-5 font-semibold active:opacity-80">Start {whenLabel(fix.after)} <span className="text-ink-dim">(after it)</span></button>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const AMBER_C = 'var(--color-amber)'

/** The pop-up around a quick run or a scheduled one */
export function QuickRunSheet({ title, subtitle, eyebrow, onClose, children }: { title: string; subtitle?: string; eyebrow?: string; onClose: () => void; children: ReactNode }) {
  return <Sheet title={title} subtitle={[eyebrow, subtitle].filter(Boolean).join(', ') || undefined} wide={false} onClose={onClose}>{children}</Sheet>
}
