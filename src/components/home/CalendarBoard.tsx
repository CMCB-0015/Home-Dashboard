import { useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { sameDay } from '../../lib/format'
import { useDark } from '../../lib/theme'
import { useLongPress } from '../../lib/useLongPress'
import { useMore } from '../../lib/useMore'
import type { CalendarEvent, Weather } from '../../types'
import { addDays, dayStart, endOf, onDay, splitLocation, useEventsBetween, useHiddenCalendars } from '../calendar/calendarData'
import { applyEdits, useCalendarEdits } from '../calendar/calendarEdits'
import { ymd } from '../calendar/EventEditor'
import { useEventActions } from '../calendar/useEventActions'
import { Sheet } from '../Sheet'
import { WeatherIcon } from '../WeatherIcon'
import { useBoard } from './board'
import { blockColor } from './blockColor'
import { Falling } from './skies'
import { RAIN_MIN, useMinute } from './WeatherTile'

// The Calendar page: the next seven days as columns with their weather, or a whole month.
// Every event is a solid block in its calendar's color. Tap an event for its details, a day
// for its weather, press and hold a day to add something to it.

type View = 'week' | 'month'
const VIEW_KEY = 'panel-calendar-view'

const byTime = (a: CalendarEvent, b: CalendarEvent) => (a.allDay === b.allDay ? Date.parse(a.start) - Date.parse(b.start) : a.allDay ? -1 : 1)
const clock = (t: number, half = true) => { const d = new Date(t), h = d.getHours(), m = d.getMinutes(); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${half ? (h < 12 ? ' AM' : ' PM') : ''}` }
/** "4:45 – 5:30 PM", "11 AM – 1 PM" */
const span = (a: number, b: number) => `${clock(a, new Date(a).getHours() < 12 !== new Date(b).getHours() < 12)} – ${clock(b)}`
const inTime = (min: number) => (min < 60 ? `in ${Math.max(1, min)} min` : `in ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`)

/** A day you can tap or press and hold (a ring fills, then the add panel opens) */
function HoldDay({ onTap, onHold, className, label, children }: { onTap: () => void; onHold: () => void; className: string; label: string; children: ReactNode }) {
  const [holding, setHolding] = useState(false)
  const lp = useLongPress(onTap, () => { setHolding(false); onHold() })
  const end = (fn: () => void) => () => { setHolding(false); fn() }
  return (
    <button type="button" {...lp} aria-label={label} className={className} onPointerDown={() => { setHolding(true); lp.onPointerDown() }}
      onPointerUp={end(lp.onPointerUp)} onPointerLeave={end(lp.onPointerLeave)} onPointerCancel={end(lp.onPointerCancel)}>
      {children}{holding && <span className="hold-ring" aria-hidden />}
    </button>
  )
}

function EventBlock({ e, day, now, next, onOpen }: { e: CalendarEvent; day: Date; now: number; next: boolean; onOpen: () => void }) {
  const dark = useDark()
  const a = Date.parse(e.start), b = endOf(e), today = sameDay(day, new Date(now))
  const past = !e.allDay && b <= now, live = !e.allDay && a <= now && b > now
  const from = a < day.getTime(), to = b > addDays(day, 1).getTime() // an event that runs over midnight
  const when = e.allDay ? 'All day' : from && to ? 'All day' : from ? `Until ${clock(b)}` : to ? `From ${clock(a)}` : today ? span(a, b) : clock(a)
  const place = e.location ? splitLocation(e.location) : null
  const rel = e.saving ? 'Saving' : live ? 'Now' : next && today ? inTime(Math.round((a - now) / 60_000)) : ''
  return (
    <button type="button" className={`ev${past ? ' past' : live ? ' live' : next && today ? ' soon' : ''}`} style={{ '--c': blockColor(e.color, dark) }} onClick={onOpen}
      aria-label={`${e.title}, ${when}${place ? `, ${place.place ?? place.address}` : ''}${e.calendar ? `, ${e.calendar} calendar` : ''}`}>
      <b>{e.title}</b><span className="wn">{when}</span>
      {place && <span className="pl">{place.place ?? place.address}</span>}
      {rel && <span className="rel">{rel}</span>}
    </button>
  )
}

/** A day's events. A very full day scrolls, and fades out where there's more */
function Events({ n, children }: { n: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  return <div ref={ref} className={`evs${useMore(ref, n, true)}`}>{children}</div>
}

interface ViewProps { now: number; shown: (e: CalendarEvent) => boolean; open: (e: CalendarEvent) => void; add: (d: Date) => void }

function Week({ now, shown, open, add, weather }: ViewProps & { weather: Weather | null }) {
  const board = useBoard()
  const today = dayStart(new Date(now)).getTime()
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(new Date(today), i)), [today])
  const { events } = useEventsBetween(days[0], addDays(days[0], 7))
  const all = applyEdits(events, useCalendarEdits()).filter(shown)
  const next = all.filter((e) => !e.allDay && Date.parse(e.start) > now).sort(byTime)[0]
  return (
    <div className="days">
      {days.map((d, i) => {
        const list = all.filter((e) => onDay(e, d)).sort(byTime), key = ymd(d)
        const wi = weather?.daily.findIndex((x) => x.date.slice(0, 10) === key) ?? -1, w = wi >= 0 ? weather!.daily[wi] : null
        const name = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
        return (
          <div key={key} className={`day${i === 0 ? ' today' : ''}`}>
            {w && w.rainChancePct >= 50 && <Falling kind={w.icon === 'snow' ? 'snow' : 'rain'} w={320} h={672} big />}
            <HoldDay className="dh" onTap={() => (w ? board.open({ kind: 'weather', day: wi }) : add(d))} onHold={() => add(d)}
              label={`${i === 0 ? 'Today, ' : ''}${name}.${w ? ` ${w.condition ?? ''}, high ${w.highF}, low ${w.lowF}. Opens the weather.` : ''} Hold to add an event`}>
              <span><span className="dw">{i === 0 && !board.fit ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' })}</span><span className="dn">{d.getDate()}</span></span>
              {w && <span className="dwx"><WeatherIcon kind={w.icon} size={48} /><span className="hl"><span className="hi">{w.highF}</span> <span className="lo">{w.lowF}</span></span><span className="rn">{w.rainChancePct >= RAIN_MIN ? `${w.rainChancePct}%` : ''}</span></span>}
            </HoldDay>
            <Events n={list.length}>{list.map((e) => <EventBlock key={e.id} e={e} day={d} now={now} next={e === next} onOpen={() => open(e)} />)}</Events>
          </div>
        )
      })}
    </div>
  )
}

/** What's on one day of the month */
function DayPanel({ day, list, onOpen, onAdd, onClose }: { day: Date; list: CalendarEvent[]; onOpen: (e: CalendarEvent) => void; onAdd: () => void; onClose: () => void }) {
  const dark = useDark()
  return (
    <Sheet title={day.toLocaleDateString('en-US', { weekday: 'long' })} subtitle={day.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} wide={false} onClose={onClose}>
      <div className="flex flex-col gap-2.5">
        {!list.length && <p className="px-1 text-[20px] text-ink-dim">Nothing planned</p>}
        {list.map((e) => (
          <button key={e.id} type="button" onClick={() => onOpen(e)} className="flex min-h-[68px] flex-col justify-center gap-0.5 rounded-[22px] px-5 py-2.5 text-left text-white" style={{ background: blockColor(e.color, dark) }}>
            <span className="text-[20px] font-semibold leading-snug">{e.title}</span>
            <span className="text-[17px]">{e.allDay ? 'All day' : span(Date.parse(e.start), endOf(e))}{e.location ? `, ${splitLocation(e.location).place ?? splitLocation(e.location).address}` : ''}</span>
          </button>
        ))}
      </div>
      <button type="button" onClick={onAdd} className="flex h-[60px] items-center justify-center gap-2.5 rounded-full bg-ink text-[17px] font-semibold text-on-ink"><Plus size={22} strokeWidth={2.6} aria-hidden />Add an event</button>
    </Sheet>
  )
}

function Month({ now, shown, open, add, month }: ViewProps & { month: Date }) {
  const dark = useDark()
  const [day, setDay] = useState<Date | null>(null)
  const m = month.getTime()
  const { cells, weeks } = useMemo(() => {
    const first = new Date(m), start = addDays(first, -first.getDay())
    const n = Math.ceil((first.getDay() + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7)
    return { weeks: n, cells: Array.from({ length: n * 7 }, (_, i) => addDays(start, i)) }
  }, [m])
  const { events, loading, error } = useEventsBetween(cells[0], addDays(cells[0], weeks * 7))
  const all = applyEdits(events, useCalendarEdits()).filter(shown)
  const today = new Date(now), start = dayStart(today)
  const max = weeks > 5 ? 2 : weeks < 5 ? 4 : 3
  const on = (d: Date) => all.filter((e) => onDay(e, d)).sort(byTime)
  return (
    <>
      <div className="mgrid mhead">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="mdow">{d}</div>)}</div>
      <div className="mgrid mbody" style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}>
        {cells.map((d) => {
          const list = on(d), other = d.getMonth() !== month.getMonth()
          return (
            <HoldDay key={d.toDateString()} className={`mday${other ? ' other' : ''}${d < start && !other ? ' gone' : ''}${sameDay(d, today) ? ' today' : ''}`} onTap={() => setDay(d)} onHold={() => add(d)}
              label={`${d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}${list.length ? `. ${list.map((e) => e.title).join(', ')}` : ''}. Hold to add an event`}>
              <span className="mnum g">{d.getDate()}</span>
              {list.slice(0, max).map((e) => <span key={e.id} className="mev" style={{ '--c': blockColor(e.color, dark) }}>{e.title}</span>)}
              {list.length > max && <span className="mmore">+{list.length - max}<span className="wideonly"> more</span></span>}
            </HoldDay>
          )
        })}
      </div>
      {(loading || error) && <div className="mnote" role="status">{error ?? 'Loading…'}</div>}
      {day && <DayPanel day={day} list={on(day)} onClose={() => setDay(null)} onOpen={(e) => { setDay(null); open(e) }} onAdd={() => { const d = day; setDay(null); add(d) }} />}
    </>
  )
}

export function CalendarBoard() {
  const { data } = useHome()
  const now = useMinute()
  const dark = useDark()
  const [view, setView] = useState<View>(() => { try { return localStorage.getItem(VIEW_KEY) === 'month' ? 'month' : 'week' } catch { return 'week' } })
  const [offset, setOffset] = useState(0) // months from this one
  const { hidden, toggle } = useHiddenCalendars()
  const act = useEventActions()
  if (!data) return null

  const today = new Date(now), month = new Date(today.getFullYear(), today.getMonth() + (view === 'month' ? offset : 0), 1)
  const pick = (v: View) => { setView(v); setOffset(0); try { localStorage.setItem(VIEW_KEY, v) } catch { /* private mode */ } }
  const shown = (e: CalendarEvent) => !e.calendar || !hidden.includes(e.calendar)
  const title = month.toLocaleDateString('en-US', { month: 'long', ...(month.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) })
  const cals = data.calendars ?? []
  const props = { now, shown, open: act.open, add: act.add }
  return (
    <>
      <div className="calhead">
        <div className="g ctitle">{title}</div>
        <div className="segs" role="group" aria-label="Calendar view">
          {(['week', 'month'] as const).map((v) => <button key={v} type="button" className={view === v ? 'seg on' : 'seg'} aria-pressed={view === v} onClick={() => pick(v)}>{v === 'week' ? 'Week' : 'Month'}</button>)}
        </div>
        {view === 'month' && (
          <div className="mnav">
            <button type="button" className="rb" aria-label="Previous month" onClick={() => setOffset((n) => n - 1)}><ChevronLeft size={26} strokeWidth={2.3} aria-hidden /></button>
            <button type="button" className="rb" aria-label="Next month" onClick={() => setOffset((n) => n + 1)}><ChevronRight size={26} strokeWidth={2.3} aria-hidden /></button>
            {offset !== 0 && <button type="button" className="pill" onClick={() => setOffset(0)}>Today</button>}
          </div>
        )}
        <div className="calchips" role="group" aria-label="Calendars">
          {cals.length > 1 && cals.map((c) => { const off = hidden.includes(c.name); return <button key={c.id} type="button" className={off ? 'calchip off' : 'calchip'} style={{ '--c': blockColor(c.color, dark) }} aria-pressed={!off} onClick={() => toggle(c.name)}>{c.name.replace(/^Holidays in .*/, 'Holidays')}</button> })}
        </div>
        <button type="button" className="rb addev" aria-label="Add an event" onClick={() => act.add(view === 'month' && offset ? month : dayStart(today))}><Plus size={28} strokeWidth={2.6} aria-hidden /></button>
      </div>
      {view === 'week' ? <Week {...props} weather={data.weather} /> : <Month {...props} month={month} />}
      {act.layer}
    </>
  )
}
