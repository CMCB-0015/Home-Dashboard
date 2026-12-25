import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { AlertTriangle, AlignLeft, Check, ChevronLeft, ChevronRight, Clock, MapPin, Repeat } from 'lucide-react'
import { Sheet, Switch } from '../Sheet'
import { blockColor } from '../home/blockColor'
import { useDark } from '../../lib/theme'
import { sameDay } from '../../lib/format'
import { addDays, dayStart, endOf } from './calendarData'
import type { CalendarEvent, CalendarInfo } from '../../types'

/** What the editor holds (times as minutes after midnight, dates as YYYY-MM-DD) */
export interface Draft {
  title: string
  calendarId: string
  allDay: boolean
  date: string
  /** All-day: the last day (inclusive) */
  endDate: string
  startMin: number
  durationMin: number
  location: string
  description: string
}

const pad = (n: number) => String(n).padStart(2, '0')
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const fromYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const dateLabel = (s: string) => fromYmd(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
export function minLabel(min: number, withAmPm = true) {
  const m = ((min % 1440) + 1440) % 1440
  const h = Math.floor(m / 60), mm = m % 60
  const t = `${h % 12 === 0 ? 12 : h % 12}:${pad(mm)}`
  return withAmPm ? `${t} ${h < 12 ? 'AM' : 'PM'}` : t
}
const lengthLabel = (min: number) => min < 60 ? `${min} min` : min % 60 === 0 ? `${min / 60} h` : `${Math.floor(min / 60)} h ${min % 60} m`

/** The suggested start on a day: the next whole hour today, otherwise 9 AM */
const suggestedStart = (day: Date) => { const now = new Date(); return sameDay(day, now) ? Math.min(23 * 60, (now.getHours() + 1) * 60) : 9 * 60 }

/**
 * A typed time → minutes after midnight, or null. Takes "1030a", "10:30 am",
 * "2:15p", "2.15 pm", "14:00", "9". Without AM/PM, 1–6 means afternoon and
 * 7–12 morning/noon; 13–23 is read as a 24-hour time.
 */
export function parseTime(text: string): number | null {
  // "a.m." / "pm" → "a" / "p"; "2.15" → "2:15"
  const t = text.trim().toLowerCase().replace(/\s+/g, '').replace(/([ap])\.?m?\.?$/, '$1').replace(/\./g, ':')
  if (!t) return null
  const m = /^(\d{1,2})(?::?(\d{2}))?([ap])?$/.exec(t)
  if (!m) return null
  let h = Number(m[1])
  const mi = Number(m[2] ?? 0)
  const ap = m[3]
  if (mi > 59) return null
  if (ap) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (ap[0] === 'p' ? 12 : 0)
  } else if (h > 23) {
    return null
  } else if (h >= 1 && h <= 6) {
    h += 12
  }
  return h * 60 + mi
}

/** Defaults for a new event on a day: the next whole hour today, otherwise 9 AM, for an hour, on Family */
export function newDraft(day: Date, calendars: CalendarInfo[]): Draft {
  const start = suggestedStart(day)
  const cal = calendars.find((c) => /family/i.test(c.name)) ?? calendars[0]
  return { title: '', calendarId: cal?.id ?? '', allDay: false, date: ymd(day), endDate: ymd(day), startMin: start, durationMin: 60, location: '', description: '' }
}

/** An existing event, ready to edit */
export function draftFrom(e: CalendarEvent): Draft {
  const s = new Date(e.start)
  const end = new Date(endOf(e))
  if (e.allDay) {
    const last = addDays(dayStart(end), -1)
    return { title: e.title, calendarId: e.calendarId ?? '', allDay: true, date: ymd(s), endDate: ymd(last < s ? s : last), startMin: 9 * 60, durationMin: 60, location: e.location ?? '', description: e.description ?? '' }
  }
  return {
    title: e.title, calendarId: e.calendarId ?? '', allDay: false, date: ymd(s), endDate: ymd(s),
    startMin: s.getHours() * 60 + s.getMinutes(), durationMin: Math.max(5, Math.round((end.getTime() - s.getTime()) / 60_000)),
    location: e.location ?? '', description: e.description ?? '',
  }
}

/** What the server needs */
export function toRequest(d: Draft) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  if (d.allDay) return { title: d.title, allDay: true, start: d.date, end: d.endDate < d.date ? d.date : d.endDate, location: d.location || null, description: d.description || null, timeZone }
  const start = fromYmd(d.date); start.setMinutes(d.startMin)
  const end = new Date(start.getTime() + d.durationMin * 60_000)
  return { title: d.title, allDay: false, start: start.toISOString(), end: end.toISOString(), location: d.location || null, description: d.description || null, timeZone }
}

/** How the event will look in the list while it saves */
export function previewEvent(d: Draft, cal: CalendarInfo | undefined, id: string, base?: CalendarEvent): CalendarEvent {
  const r = toRequest(d)
  return {
    ...(base ?? {}),
    id, title: d.title.trim() || '(No title)', location: d.location.trim() || null, description: d.description.trim() || null,
    start: d.allDay ? `${r.start}T00:00:00` : r.start,
    end: d.allDay ? `${ymd(addDays(fromYmd(r.end), 1))}T00:00:00` : r.end,
    allDay: d.allDay, color: cal?.color ?? 'var(--color-calendar)', calendar: cal?.name, calendarId: cal?.id, saving: true,
  }
}


/** Small month grid for picking a day */
export function MiniMonth({ value, onPick, color = 'var(--color-calendar)', min }: { value: string; onPick: (d: string) => void; color?: string; min?: string }) {
  const picked = fromYmd(value)
  const [month, setMonth] = useState(() => new Date(picked.getFullYear(), picked.getMonth(), 1))
  const start = addDays(month, -month.getDay())
  const weeks = Math.ceil((month.getDay() + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7)
  const today = new Date()
  const nav = 'flex h-12 w-12 items-center justify-center rounded-full active:bg-lift-strong'
  return (
    <div className="rounded-[26px] bg-lift p-3">
      <div className="mb-1 flex items-center">
        <button type="button" className={nav} aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={24} strokeWidth={2.3} aria-hidden /></button>
        <span className="flex-1 text-center font-display text-[20px] font-semibold">{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
        <button type="button" className={nav} aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={24} strokeWidth={2.3} aria-hidden /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} className="pb-1 text-[15px] font-semibold text-ink-dim">{d}</span>)}
        {Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i)).map((d) => {
          const on = sameDay(d, picked), inMonth = d.getMonth() === month.getMonth(), isToday = sameDay(d, today)
          const off = !!min && ymd(d) < min
          return (
            <button type="button" key={d.toDateString()} onClick={() => onPick(ymd(d))} aria-pressed={on} disabled={off}
              aria-label={d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
              className={`flex h-12 items-center justify-center rounded-[16px] text-[17px] disabled:opacity-30 ${on ? 'bg-ink font-semibold text-on-ink' : `active:bg-lift-strong ${isToday ? 'font-semibold' : inMonth ? 'font-medium' : 'text-ink-faint'}`}`}
              style={{ color: !on && isToday ? color : undefined }}>
              {d.getDate()}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * A start or end time you can type into ("1030a", "2:15 pm"…) or set with the
 * picker below it. On a touchscreen the first tap only opens the picker (no
 * keyboard covering it); tapping the box again brings the keyboard up. With a
 * mouse or trackpad it's ready to type straight away.
 */
function TimeBox({ label, value, active, draft, onOpen, onType, onDone }: {
  label: string; value: number; active: boolean; draft: string | null
  onOpen: () => void; onType: (text: string) => void; onDone: () => void
}) {
  const bad = active && draft !== null && draft.trim() !== '' && parseTime(draft) === null
  // Touch: stop the first tap from focusing (no keyboard) and open the picker on the
  // tap's click, after the finger lifts. Opening it on touch-down would grow the
  // panel upward under the finger, and the lift would land on a picker button.
  const down = (e: ReactPointerEvent<HTMLInputElement>) => {
    if (e.pointerType === 'touch' && !active) e.preventDefault()
  }
  return (
    <input value={active && draft !== null ? draft : minLabel(value)} aria-label={`${label}: ${minLabel(value)}. Type a time or pick one`}
      aria-expanded={active} inputMode="text" autoComplete="off" spellCheck={false}
      onPointerDown={down}
      onClick={(e) => { if (!active) onOpen(); else if (draft === null) e.currentTarget.select() }}
      onFocus={(e) => { onOpen(); const el = e.target; setTimeout(() => el.select(), 0) }}
      onChange={(e) => onType(e.target.value)}
      onBlur={onDone}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur() } }}
      className="h-14 w-[122px] rounded-full bg-lift px-2 text-center text-[17px] font-semibold text-ink outline-none"
      style={{ boxShadow: active ? `inset 0 0 0 3px ${bad ? 'var(--color-amber)' : 'var(--color-ink)'}` : undefined }} />
  )
}

/** Hours, minutes in 5s and AM / PM, all on screen at once */
function TimePicker({ title, value, readout, readoutTone, onPick, onDone }: {
  title: string; value: number; readout: string; readoutTone: 'dim' | 'good' | 'bad'
  onPick: (min: number) => void; onDone: () => void
}) {
  const v = ((value % 1440) + 1440) % 1440
  const h24 = Math.floor(v / 60), mi = v % 60, pm = h24 >= 12
  /** An hour button picks that hour AM or PM, whichever is closer to the time now set
   *  (from 11:30 AM, "12" is noon; from 9 AM, "1" is 1 PM). AM / PM switches it. */
  const nearestHour = (h: number) => {
    const am = (h % 12) * 60 + mi, pmT = am + 720
    const dist = (t: number) => { const x = Math.abs(t - v); return Math.min(x, 1440 - x) }
    return dist(am) <= dist(pmT) ? am : pmT
  }
  const tone = readoutTone === 'good' ? 'var(--color-list)' : readoutTone === 'bad' ? 'var(--color-amber)' : 'var(--color-ink-dim)'
  const cell = (on: boolean) => `h-12 rounded-full text-[17px] font-semibold ${on ? 'bg-ink text-on-ink' : 'bg-lift-strong active:opacity-80'}`
  // Keep focus in the time box while tapping the picker (so typing can carry on)
  const keep = (e: ReactPointerEvent) => { if (e.pointerType !== 'touch') e.preventDefault() }
  return (
    <div className="flex flex-col gap-2.5 rounded-[26px] bg-lift p-4">
      <div className="flex items-center justify-between gap-3 px-1 text-[17px]">
        <span className="shrink-0 whitespace-nowrap font-semibold">{title}</span>
        <span className="truncate" style={{ color: tone, fontWeight: readoutTone === 'dim' ? 400 : 600 }} aria-live="polite">{readout}</span>
      </div>
      <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Hour">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => {
          const on = (h24 % 12 || 12) === h
          return <button type="button" key={h} onPointerDown={keep} onClick={() => onPick(nearestHour(h))} aria-pressed={on} className={cell(on)}>{h}</button>
        })}
      </div>
      <div className="mt-1.5 grid grid-cols-6 gap-1.5" role="group" aria-label="Minute">
        {Array.from({ length: 12 }, (_, k) => k * 5).map((m) => {
          const on = mi === m
          return <button type="button" key={m} onPointerDown={keep} onClick={() => onPick(h24 * 60 + m)} aria-pressed={on} className={cell(on)}>:{pad(m)}</button>
        })}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2.5">
        <div role="radiogroup" aria-label="AM or PM" className="flex rounded-full bg-lift-strong p-1">
          {(['AM', 'PM'] as const).map((x) => {
            const on = (x === 'PM') === pm
            return (
              <button type="button" key={x} role="radio" aria-checked={on} onPointerDown={keep} onClick={() => { if (!on) onPick(v + (x === 'PM' ? 720 : -720)) }}
                className={`h-12 min-w-[76px] rounded-full px-5 text-[17px] font-semibold ${on ? 'bg-ink text-on-ink' : 'text-ink-dim'}`}>{x}</button>
            )
          })}
        </div>
        <button type="button" onClick={onDone} className="h-14 rounded-full bg-ink px-7 text-[17px] font-semibold text-on-ink">Done</button>
      </div>
    </div>
  )
}

type Picker = 'date' | 'end-date' | 'start' | 'end' | null

/**
 * The add / edit panel: title, which calendar (Family first), all day,
 * day and time (quick chips), place and notes. Save is one tap.
 */
export function EventEditor({ mode, initial, calendars, repeating, error, onSave, onClose }: {
  mode: 'add' | 'edit'
  initial: Draft
  /** Calendars Panel can write to */
  calendars: CalendarInfo[]
  /** Editing one occurrence of a repeating event */
  repeating?: boolean
  /** Why the last save didn't go through (the panel reopens with it) */
  error?: string | null
  onSave: (d: Draft) => void
  onClose: () => void
}) {
  const [d, setD] = useState<Draft>(initial)
  const [picker, setPicker] = useState<Picker>(null)
  /** What's being typed into the open time box */
  const [typed, setTyped] = useState<string | null>(null)
  /** Still the suggested time (a new event whose time hasn't been touched): a new day resets it */
  const [autoTime, setAutoTime] = useState(mode === 'add')
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }))
  const titleRef = useRef<HTMLInputElement>(null)
  const dark = useDark()

  useEffect(() => { if (mode === 'add' && !error) { const t = setTimeout(() => titleRef.current?.focus(), 250); return () => clearTimeout(t) } }, [mode, error])

  const endMin = d.startMin + d.durationMin
  const field = (on: boolean) => `flex h-14 items-center rounded-full px-5 text-[17px] font-semibold ${on ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`
  const toggle = (p: Picker) => { setTyped(null); setPicker((x) => (x === p ? null : p)) }
  /** Set the start (the length stays) or the end (the length changes; before the start = the next day) */
  const setTime = (which: 'start' | 'end', min: number) => {
    const m = ((min % 1440) + 1440) % 1440
    setAutoTime(false)
    if (which === 'start') set({ startMin: m })
    else setD((x) => { let dur = m - x.startMin; if (dur <= 0) dur += 1440; return { ...x, durationMin: dur } })
  }
  const openTime = (which: 'start' | 'end') => { if (picker !== which) { setTyped(null); setPicker(which) } }
  const typeTime = (which: 'start' | 'end', text: string) => {
    setPicker(which)
    setTyped(text)
    const m = parseTime(text)
    if (m !== null) setTime(which, m)
  }
  const pickDate = (v: string) => {
    // Still the suggested time: suggest again for the new day (9 AM, or the next hour today)
    set({ date: v, endDate: d.endDate < v ? v : d.endDate, ...(autoTime ? { startMin: suggestedStart(fromYmd(v)) } : {}) })
    setPicker(null)
  }
  const typing = typed !== null && typed.trim() !== ''
  const parsedTyped = typing ? parseTime(typed!) : null
  const timeReadout = (which: 'start' | 'end') => typing
    ? (parsedTyped === null ? 'Not a time yet, try 1030a, 2:15 pm or 14:00' : `= ${minLabel(parsedTyped)}`)
    : which === 'start' ? `Starts ${minLabel(d.startMin)}, ends ${minLabel(endMin)}` : `Ends ${minLabel(endMin)}, ${lengthLabel(d.durationMin)} long`
  const cals = calendars

  const box = 'flex min-h-15 items-center gap-4 rounded-[22px] bg-lift px-5 focus-within:outline-3 focus-within:outline-ink'

  return (
    <Sheet title={mode === 'add' ? 'New event' : 'Edit event'} wide={false} top onClose={onClose}
      action={<button type="submit" form="event-form" className="h-14 rounded-full bg-ink px-8 text-[17px] font-semibold text-on-ink">Save</button>}>
      <form id="event-form" onSubmit={(e) => { e.preventDefault(); onSave(d) }} className="flex flex-col gap-4">
        {error && (
          <div role="alert" className="flex items-start gap-3 rounded-[22px] bg-amber-dim px-5 py-3.5 text-[17px]">
            <AlertTriangle size={22} className="mt-0.5 shrink-0 text-amber" aria-hidden />
            <span className="flex-1 font-semibold">{error}<span className="block font-normal text-ink-dim">Everything you typed is still here. Save tries again.</span></span>
          </div>
        )}
        <input ref={titleRef} value={d.title} onChange={(e) => set({ title: e.target.value })} aria-label="Title" placeholder="Add title" maxLength={500}
          className="h-[68px] w-full rounded-[24px] bg-lift px-5 font-display text-[24px] font-semibold text-ink outline-none placeholder:text-ink-dim focus:outline-3 focus:outline-ink" />

        {cals.length > 0 && (
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Calendar">
            {cals.map((c) => {
              const on = c.id === d.calendarId
              return (
                <button type="button" key={c.id} role="radio" aria-checked={on} onClick={() => set({ calendarId: c.id })}
                  className={`flex h-14 items-center gap-3 rounded-full px-5 text-[17px] font-semibold ${on ? 'text-white' : 'bg-lift active:bg-lift-strong'}`} style={on ? { background: blockColor(c.color, dark) } : undefined}>
                  {on ? <Check size={20} strokeWidth={2.8} aria-hidden /> : <span className="h-4 w-4 rounded-full" style={{ background: c.color }} aria-hidden />}{c.name}
                </button>
              )
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={field(picker === 'date')} onClick={() => toggle('date')} aria-expanded={picker === 'date'}>{dateLabel(d.date)}</button>
          {/* The times stay together (on a phone they wrap to their own line as a pair) */}
          <div className="ml-auto flex items-center gap-2">
            {d.allDay ? (
              <>
                <span className="px-1 text-[17px] text-ink-dim">to</span>
                <button type="button" className={field(picker === 'end-date')} onClick={() => toggle('end-date')} aria-expanded={picker === 'end-date'}>{dateLabel(d.endDate < d.date ? d.date : d.endDate)}</button>
              </>
            ) : (
              <>
                <TimeBox label="Starts" value={d.startMin} active={picker === 'start'} draft={picker === 'start' ? typed : null}
                  onOpen={() => openTime('start')} onType={(t) => typeTime('start', t)} onDone={() => setTyped(null)} />
                <span className="text-ink-dim">–</span>
                <TimeBox label="Ends" value={endMin} active={picker === 'end'} draft={picker === 'end' ? typed : null}
                  onOpen={() => openTime('end')} onType={(t) => typeTime('end', t)} onDone={() => setTyped(null)} />
                {endMin >= 1440 && <span className="text-[17px] text-ink-dim">+1 day</span>}
              </>
            )}
          </div>
        </div>

        {picker === 'date' && <MiniMonth value={d.date} onPick={pickDate} />}
        {picker === 'end-date' && <MiniMonth value={d.endDate < d.date ? d.date : d.endDate} onPick={(v) => { set({ endDate: v < d.date ? d.date : v }); setPicker(null) }} />}
        {(picker === 'start' || picker === 'end') && !d.allDay && (
          <TimePicker title={picker === 'start' ? 'Start time' : 'End time'} value={picker === 'start' ? d.startMin : endMin}
            readout={timeReadout(picker)} readoutTone={typing ? (parsedTyped === null ? 'bad' : 'good') : 'dim'}
            onPick={(m) => { setTyped(null); setTime(picker, m) }} onDone={() => { setTyped(null); setPicker(null) }} />
        )}

        <div className="flex flex-col gap-2.5">
          <div className={box}>
            <Clock size={24} strokeWidth={2.1} className="shrink-0 text-ink-dim" aria-hidden />
            <span className="flex-1 text-[17px] font-semibold">All day</span>
            <Switch on={d.allDay} onChange={(v) => { set({ allDay: v, endDate: d.date }); setPicker(null); setTyped(null) }} label="All day" />
          </div>
          {repeating && (
            <div className={box}>
              <Repeat size={24} strokeWidth={2.1} className="shrink-0 text-ink-dim" aria-hidden />
              <span className="py-2.5 text-[17px]"><b className="font-semibold">Repeats.</b> <span className="text-ink-dim">Change how often in Google Calendar</span></span>
            </div>
          )}
          <label className={box}>
            <MapPin size={24} strokeWidth={2.1} className="shrink-0 text-ink-dim" aria-hidden />
            <input value={d.location} onChange={(e) => set({ location: e.target.value })} placeholder="Add place or address" aria-label="Location" maxLength={1000}
              className="h-15 min-w-0 flex-1 border-0 bg-transparent text-[17px] text-ink outline-none placeholder:text-ink-dim" />
          </label>
          <label className={`${box} !items-start py-4`}>
            <AlignLeft size={24} strokeWidth={2.1} className="shrink-0 text-ink-dim" aria-hidden />
            <textarea value={d.description} onChange={(e) => set({ description: e.target.value })} placeholder="Add notes" aria-label="Notes" rows={3} maxLength={8000}
              className="min-w-0 flex-1 resize-none border-0 bg-transparent text-[17px] text-ink outline-none placeholder:text-ink-dim" />
          </label>
        </div>
      </form>
    </Sheet>
  )
}

/** "Which ones?" for a repeating event. Picking an option does it, no second confirm. */
export function RepeatChoice({ action, event, onPick, onCancel }: {
  action: 'delete' | 'save'
  event: CalendarEvent
  onPick: (scope: 'one' | 'following' | 'all') => void
  onCancel: () => void
}) {
  const opt = `h-16 w-full rounded-[22px] bg-lift px-6 text-left text-[20px] font-semibold active:bg-lift-strong ${action === 'delete' ? 'text-critical' : ''}`
  const when = new Date(event.start).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  return (
    <Sheet title={action === 'delete' ? 'Delete which ones?' : 'Save to which ones?'} subtitle={`${event.title}, ${when}`} wide={false} onClose={onCancel}>
      <div className="flex flex-col gap-2.5">
        <button type="button" className={opt} onClick={() => onPick('one')}>This event</button>
        {action === 'delete'
          ? <button type="button" className={opt} onClick={() => onPick('following')}>This and following events</button>
          : <button type="button" className={opt} onClick={() => onPick('all')}>All events</button>}
      </div>
    </Sheet>
  )
}
