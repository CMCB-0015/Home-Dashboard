import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { Switch } from '../Sheet'
import { useHome } from '../../lib/useHome'
import { HOME, matchName } from '../../config/home'
import { Section } from './SettingsMenu'
import type { CalendarInfo } from '../../types'

// Settings → Calendar (1.38.0): which calendars' events become status-bar chips.
// The list is every calendar Panel shows on its Calendar page, from Home Assistant, so new
// calendars appear here on their own; a new one starts ON (so nothing is missed)
// and is turned off here. Saved on the Lenovo by calendar id; every screen follows.

/** Which calendars give chips now: the saved switches, or the default list until those arrive */
function useChipCalendars() {
  const { data } = useHome()
  const cals: CalendarInfo[] = data?.calendars ?? []
  const on = (c: CalendarInfo) => data?.chipCalendars
    ? data.chipCalendars.includes(c.id)
    : HOME.statusBar.calendars.some((n) => !!matchName(n, [{ name: c.name }]).item)
  return { cals, on }
}

export function CalendarSection({ onOpenList }: { onOpenList: () => void }) {
  const [open, setOpen] = useState(false)
  const { cals, on } = useChipCalendars()
  const names = cals.filter(on).map((c) => c.name)
  const summary = !cals.length ? 'Waiting for the calendars' : names.length ? `Chips from ${names.join(', ')}` : 'No calendar chips'
  return (
    <Section icon={<CalendarDays size={25} strokeWidth={2} />} title="Calendar" summary={summary} open={open} onToggle={() => setOpen((o) => !o)}>
      <p className="m-0 text-[17px] text-ink-dim">Choose which calendars show as chips on the Home page.</p>
      <button onClick={onOpenList}
        className="flex min-h-15 items-center gap-2.5 rounded-full bg-lift px-6 text-left text-[17px] active:bg-lift-strong">
        <span className="flex-1 font-semibold">Available calendars</span>
        <span className="text-ink-dim">{names.length} of {cals.length} on</span>
        <ChevronRight size={22} className="text-ink-dim" aria-hidden />
      </button>
    </Section>
  )
}

/** The page the link opens: every calendar with a chips on/off switch */
export function AvailableCalendars({ onBack }: { onBack: () => void }) {
  const { update, send } = useHome()
  const { cals, on } = useChipCalendars()

  const flip = (c: CalendarInfo) => {
    const next = !on(c)
    // Change the screen at once, then save
    update((s) => {
      const cur = s.chipCalendars ?? (s.calendars ?? []).filter(on).map((x) => x.id)
      return { ...s, chipCalendars: next ? [...new Set([...cur, c.id])] : cur.filter((id) => id !== c.id) }
    })
    void send('settings', { calendarChips: { [c.id]: next } }, { quiet: true })
  }

  return (
    <div className="flex flex-1 flex-col overflow-y-auto px-5 pb-4 [scrollbar-width:none]">
      <div className="mb-4 flex items-center gap-3">
        <button onClick={onBack} className="flex h-14 items-center gap-1 rounded-full bg-lift-strong pl-3 pr-5 text-[17px] font-semibold active:opacity-80">
          <ChevronLeft size={22} aria-hidden />Settings
        </button>
        <h3 className="m-0 font-display text-[20px] font-semibold">Available calendars</h3>
      </div>
      {cals.length === 0 ? (
        <p className="text-[17px] text-ink-dim">No calendars yet. They appear here once Home Assistant sends them.</p>
      ) : (
        <div className="card2 flex flex-col rounded-[28px] py-2">
          {cals.map((c) => {
            const isOn = on(c)
            return (
              <div key={c.id} className="flex min-h-[64px] items-center gap-4 px-6 text-[17px]">
                <span className="h-4 w-4 flex-none rounded-full" style={{ background: c.color }} aria-hidden />
                <span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span>
                <Switch on={isOn} label={`Chips from ${c.name}`} onChange={() => flip(c)} />
              </div>
            )
          })}
        </div>
      )}
      <div className="mt-4 flex flex-col gap-2 px-2 text-[17px] text-ink-dim">
        <span>Turned on = its events show as chips on the Home page. The Calendar page still shows every calendar.</span>
        <span>A new calendar shows up here on its own, switched on so you don’t miss anything. Turn it off here if you don’t want its chips.</span>
      </div>
    </div>
  )
}
