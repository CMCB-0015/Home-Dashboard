import { Fragment } from 'react'
import { Clock, MapPin, Navigation, ExternalLink, AlignLeft, Pencil, Trash2, Repeat } from 'lucide-react'
import { Sheet } from '../Sheet'
import { blockColor } from '../home/blockColor'
import { useDark } from '../../lib/theme'
import { clockTime } from '../../lib/format'
import { endOf, googleMapsDirections, googleMapsEmbed, googleMapsSearch, splitLocation } from './calendarData'
import type { CalendarEvent } from '../../types'

const dateText = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

function whenText(e: CalendarEvent): string {
  const s = new Date(e.start), end = new Date(endOf(e))
  if (e.allDay) {
    const last = new Date(end.getTime() - 1)
    return last.toDateString() === s.toDateString() ? `${dateText(s)}, all day` : `${dateText(s)} – ${dateText(last)}`
  }
  const sameDay = s.toDateString() === end.toDateString()
  return sameDay ? `${dateText(s)}, ${clockTime(e.start)} – ${clockTime(end.toISOString())}`
    : `${dateText(s)} ${clockTime(e.start)} – ${dateText(end)} ${clockTime(end.toISOString())}`
}

/** Plain text with web addresses turned into links */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)]+)/g)
  return <>{parts.map((p, i) => (/^https?:\/\//.test(p)
    ? <a key={i} href={p} target="_blank" rel="noreferrer" className="break-all text-calendar underline">{p}</a>
    : <Fragment key={i}>{p}</Fragment>))}</>
}

/**
 * What tapping an event shows: which calendar, when, the place with a Google
 * map (and buttons to open it or get directions in Google Maps), and the notes.
 */
export function EventSheet({ e, onClose, onEdit, onDelete }: { e: CalendarEvent; onClose: () => void; onEdit?: () => void; onDelete?: () => void }) {
  const loc = e.location ? splitLocation(e.location) : null
  const dark = useDark()
  const row = 'flex items-start gap-4 text-[20px]'
  const icon = 'mt-px shrink-0 text-ink-dim'
  const btn = 'flex h-14 flex-1 items-center justify-center gap-2.5 rounded-full bg-lift px-5 text-[17px] font-semibold active:bg-lift-strong'
  return (
    <Sheet title={e.title} wide={false} onClose={onClose}
      subtitle={e.calendar ? <span className="mt-1.5 inline-flex h-9 items-center rounded-full px-4 font-semibold text-white" style={{ background: blockColor(e.color, dark) }}>{e.calendar}</span> : undefined}>
      <div className={row}><Clock size={24} strokeWidth={2.1} className={icon} aria-hidden /><span className="font-semibold">{whenText(e)}</span></div>
      {e.repeating && <div className={row}><Repeat size={24} strokeWidth={2.1} className={icon} aria-hidden /><span className="text-ink-dim">Repeats</span></div>}

      {e.location && loc && (
        <div className="flex flex-col gap-3.5">
          <div className={row}>
            <MapPin size={24} strokeWidth={2.1} className={icon} aria-hidden />
            <span className="flex min-w-0 flex-col">
              {loc.place && <span className="font-semibold">{loc.place}</span>}
              <span className={loc.place ? 'text-[17px] text-ink-dim' : ''}>{loc.address}</span>
            </span>
          </div>
          {/* Google's own map of the place, darkened to match in dark mode */}
          <div className="overflow-hidden rounded-[26px] bg-lift">
            <iframe title={`Map of ${loc.place ?? loc.address}`} src={googleMapsEmbed(e.location)} loading="lazy" referrerPolicy="no-referrer-when-downgrade"
              className="block h-[240px] w-full border-0" style={dark ? { filter: 'invert(.9) hue-rotate(180deg) saturate(.8)' } : undefined} />
          </div>
          <div className="flex gap-2.5">
            <a href={googleMapsSearch(e.location)} target="_blank" rel="noreferrer" className={btn}><ExternalLink size={20} aria-hidden />Google Maps</a>
            <a href={googleMapsDirections(e.location)} target="_blank" rel="noreferrer" className={btn}><Navigation size={20} aria-hidden />Directions</a>
          </div>
        </div>
      )}

      {e.description && (
        <div className={row}>
          <AlignLeft size={24} strokeWidth={2.1} className={icon} aria-hidden />
          <p className="min-w-0 whitespace-pre-wrap break-words text-[17px] leading-relaxed"><Linkified text={e.description} /></p>
        </div>
      )}

      {/* Edit and Delete (not on read-only calendars like Holidays) */}
      {(onEdit || onDelete) && (
        <div className="flex gap-2.5 pt-1">
          {onEdit && <button type="button" onClick={onEdit} className="flex h-15 flex-1 items-center justify-center gap-2.5 rounded-full bg-ink text-[17px] font-semibold text-on-ink"><Pencil size={20} aria-hidden />Edit</button>}
          {onDelete && <button type="button" onClick={onDelete} className="flex h-15 flex-1 items-center justify-center gap-2.5 rounded-full bg-lift text-[17px] font-semibold text-critical active:bg-lift-strong"><Trash2 size={20} aria-hidden />Delete</button>}
        </div>
      )}
    </Sheet>
  )
}
