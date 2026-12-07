import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { HOME, matchName } from '../../config/home'
import { Section } from './SettingsMenu'
import type { CalendarInfo } from '../../types'

// Settings → Calendar (1.38.0): which calendars' events become status-bar chips.
// The list is every calendar Panel shows on page 2, from Home Assistant, so new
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
    <Section icon={<CalendarDays size={18} strokeWidth={1.7} />} title="Calendar" summary={summary} open={open} onToggle={() => setOpen((o) => !o)}>
      <p className="m-0 text-[13px] text-ink-dim">Choose which calendars show as chips on the Home page.</p>
      <button onClick={onOpenList}
        className="flex min-h-[52px] items-center gap-2.5 rounded-xl border border-[#222b34] bg-[#1b232b] px-3.5 text-left hover:bg-[#232c35]">
        <span className="flex-1 font-medium">Available calendars</span>
        <span className="text-[13px] text-ink-dim">{names.length} of {cals.length} on</span>
        <ChevronRight size={16} className="text-ink-dim" />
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
    <div className="flex flex-1 flex-col overflow-y-auto px-6 pb-4">
      <div className="mb-3 flex items-center gap-2">
        <button onClick={onBack} className="flex h-11 items-center gap-1 rounded-xl bg-[#1b232b] pl-2 pr-3 text-sm text-ink hover:bg-[#232c35]">
          <ChevronLeft size={18} /> Settings
        </button>
        <h3 className="m-0 ml-2 font-display text-lg font-semibold">Available calendars</h3>
      </div>
      {cals.length === 0 ? (
        <p className="text-sm text-ink-dim">No calendars yet. They appear here once Home Assistant sends them.</p>
      ) : (
        <div className="flex flex-col overflow-hidden rounded-[14px] border border-[#222b34] bg-surface">
          {cals.map((c, i) => {
            const isOn = on(c)
            return (
              <div key={c.id} className={`flex min-h-[58px] items-center gap-3 px-3.5 py-2 ${i ? 'border-t border-[#222b34]' : ''}`}>
                <span className="h-[11px] w-[11px] flex-none rounded-full" style={{ background: c.color }} aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                <button role="switch" aria-checked={isOn} aria-label={`Chips from ${c.name}`} onClick={() => flip(c)}
                  className="flex h-8 w-14 shrink-0 rounded-full p-[3px] transition-colors"
                  style={{ background: isOn ? '#35c2d6' : '#29333d', justifyContent: isOn ? 'flex-end' : 'flex-start' }}>
                  <span className="h-[26px] w-[26px] rounded-full bg-ink" />
                </button>
              </div>
            )
          })}
        </div>
      )}
      <div className="mt-3.5 flex flex-col gap-1.5 text-[13px] text-ink-dim">
        <span>Turned on = its events show as chips on the Home page. Page 2 still shows every calendar.</span>
        <span>A new calendar shows up here on its own, switched on so you don’t miss anything. Turn it off here if you don’t want its chips.</span>
      </div>
    </div>
  )
}
