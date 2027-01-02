import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronRight, CloudSun, Moon, Snowflake, X } from 'lucide-react'
import { RoborockSection } from './RoborockSection'
import { Switch } from '../Sheet'
import { useHome } from '../../lib/useHome'
import { SCREENSAVER_PREVIEW_EVENT } from '../IdleOverlay'
import { SystemInfo } from './SystemInfo'
import { HolidaySection } from './HolidaySection'
import { AvailableCalendars, CalendarSection } from './CalendarSection'

// Panel's Settings menu (1.27.0): slides out from the right, opened by the gear
// in the page header. Everything here is saved on the Lenovo the moment it
// changes (POST /api/settings), so no rebuild or app restart is needed.
// Each section is an expandable header; new sections stack below Screensaver.
// 1.30.0: every section starts collapsed each time the menu opens (keep it tidy).

const WAITS = [1, 2, 5, 10, 15]

export function SettingsMenu({ onClose }: { onClose: () => void }) {
  const [systemOpen, setSystemOpen] = useState(false)
  // 1.38.0: Settings → Calendar → Available calendars opens as its own page inside the menu
  const [page, setPage] = useState<'main' | 'calendars'>('main')

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') (systemOpen ? setSystemOpen(false) : page !== 'main' ? setPage('main') : onClose()) }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose, systemOpen, page])

  return createPortal(
    <>
      <div className="sheet-backdrop fixed inset-0 z-40 bg-scrim" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal aria-label="Settings"
        className="settings-in fixed inset-y-0 right-0 z-40 flex w-[min(540px,100vw)] flex-col bg-bg text-ink shadow-[0_0_80px_rgba(0,0,0,.35)] sm:rounded-l-[34px]">
        <div className="flex items-center justify-between px-7 pb-4 pt-6">
          <h2 className="font-display text-[30px] font-semibold tracking-tight">Settings</h2>
          <button onClick={onClose} aria-label="Close settings"
            className="flex h-14 w-14 items-center justify-center rounded-full bg-lift-strong active:opacity-80">
            <X size={26} strokeWidth={2.3} aria-hidden />
          </button>
        </div>

        {page === 'calendars' ? (
          <AvailableCalendars onBack={() => setPage('main')} />
        ) : (
          <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-5 pb-4 [scrollbar-width:none]">
            <ScreensaverSection />
            <HolidaySection icon={<Snowflake size={25} strokeWidth={2} />} />
            <CalendarSection onOpenList={() => setPage('calendars')} />
            <WeatherSection />
            <RoborockSection />
          </div>
        )}

        <div className="px-5 pb-4 pt-2">
          <button onClick={() => setSystemOpen(true)}
            className="flex min-h-14 w-full items-center justify-between rounded-full px-5 text-[17px] text-ink-dim active:bg-lift">
            <span>Panel <b className="font-semibold text-ink">{__PANEL_VERSION__}</b></span>
            <span className="flex items-center gap-1.5 font-semibold text-ink">System info<ChevronRight size={20} aria-hidden /></span>
          </button>
        </div>
      </div>
      {systemOpen && <SystemInfo onClose={() => setSystemOpen(false)} />}
    </>,
    document.body,
  )
}

/** An expandable section: icon, title, one-line summary, chevron */
export function Section({ icon, title, summary, open, onToggle, children }:
  { icon: ReactNode; title: string; summary: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="card2 shrink-0 overflow-hidden rounded-[28px]">
      <button onClick={onToggle} aria-expanded={open}
        className="flex min-h-[84px] w-full items-center gap-4 px-5 py-3.5 text-left">
        <span className="flex h-13 w-13 flex-none items-center justify-center rounded-full bg-lift">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[20px] font-semibold">{title}</span>
          <span className="mt-0.5 line-clamp-2 text-[17px] leading-snug text-ink-dim">{summary}</span>
        </span>
        <ChevronDown size={24} aria-hidden className="flex-none text-ink-dim transition-transform duration-200" style={{ transform: `rotate(${open ? 180 : 0}deg)` }} />
      </button>
      {open && <div className="flex flex-col gap-5 px-5 pb-5 pt-1">{children}</div>}
    </div>
  )
}

function ScreensaverSection() {
  const { data, update, send } = useHome()
  const cfg = data?.idle
  const [open, setOpen] = useState(false)
  // What was just changed here wins over the live data until it's saved, so a
  // live update arriving mid-drag can't snap a slider back
  const [local, setLocal] = useState<{ on?: boolean; minutes?: number; text?: number; chips?: number }>({})
  const master = cfg?.master ?? true
  const on = local.on ?? cfg?.on ?? cfg?.enabled ?? true
  const minutes = local.minutes ?? cfg?.minutes ?? 2
  const text = local.text ?? cfg?.brightness ?? 32
  const chips = local.chips ?? cfg?.chips ?? 40

  // Change the screen right away; save after the finger settles (sliders send many values)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<Record<string, unknown>>({})
  const change = useCallback((patch: { on?: boolean; minutes?: number; text?: number; chips?: number }, delay = 0) => {
    setLocal((l) => ({ ...l, ...patch }))
    update((s) => {
      const i = s.idle ?? { enabled: true, minutes: 2, brightness: 32 }
      const nextOn = patch.on ?? i.on ?? i.enabled
      return { ...s, idle: { ...i, on: nextOn, enabled: nextOn && (i.master ?? true),
        minutes: patch.minutes ?? i.minutes, brightness: patch.text ?? i.brightness, chips: patch.chips ?? i.chips ?? 40 } }
    })
    pending.current = { ...pending.current, ...patch }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const screensaver = pending.current
      pending.current = {}
      void send('settings', { screensaver }).then(() => {
        // Saved (or put back): the live data is right again, unless more changed meanwhile
        if (!Object.keys(pending.current).length) setTimeout(() => { if (!Object.keys(pending.current).length) setLocal({}) }, 1500)
      })
    }, delay)
  }, [update, send])
  useEffect(() => () => { // closing the menu mid-drag still saves
    if (timer.current && Object.keys(pending.current).length) {
      clearTimeout(timer.current)
      void send('settings', { screensaver: pending.current })
    }
  }, [send])

  const summary = !master ? 'Off in the app’s Configuration (idle_dim)'
    : on ? `On, after ${minutes} min, text ${text}%, chips ${chips}%` : 'Off'
  const t = text / 100, c = chips / 100
  const ink = (a: number) => `rgba(232, 237, 242, ${a})`

  return (
    <Section icon={<Moon size={25} strokeWidth={2} />} title="Screensaver" summary={summary} open={open} onToggle={() => setOpen(!open)}>
      {/* live preview */}
      <div className="relative flex h-[178px] flex-col items-center justify-center gap-1.5 rounded-[22px] bg-[#020304]"
        style={{ opacity: on && master ? 1 : 0.35 }}>
        <span className="font-display text-[52px] font-medium leading-none tracking-[-0.02em]" style={{ color: ink(t) }}>{previewTime()}</span>
        <span className="text-[15px]" style={{ color: ink(t * 0.8) }}>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</span>
        {chips > 0 && (
          <span className="mt-1.5 flex gap-1.5">
            <PreviewChip dot={`rgba(242, 193, 78, ${c})`} border={`rgba(242, 193, 78, ${c * 0.6})`} color={ink(c * 0.8)}>Clean water tank is empty</PreviewChip>
            <PreviewChip star={`rgba(207, 218, 255, ${c})`} border={`rgba(70, 92, 160, ${c * 0.6})`} color={ink(c * 0.8)}>Falcon 9, Thu 6:42 PM</PreviewChip>
          </span>
        )}
        <span className="absolute left-[11px] top-[9px] text-[15px] text-[#8797a5]">Preview</span>
      </div>

      {!master && (
        <p className="rounded-[22px] bg-lift px-5 py-3.5 text-[17px] text-ink-dim">
          The screensaver is switched off in Home Assistant → Apps → Panel → Configuration (<span className="font-mono">idle_dim</span>). That switch wins; turn it back on there to use these.
        </p>
      )}

      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-[17px] font-semibold">On</div>
          <div className="mt-0.5 text-[17px] text-ink-dim">Dims Panel when no one’s using it</div>
        </div>
        <Switch on={on} label="Screensaver on or off" disabled={!master} onChange={(v) => change({ on: v })} />
      </div>

      <div>
        <div className="mb-2.5 text-[17px] font-semibold">Dim after</div>
        <div className="grid grid-cols-5 gap-1.5">
          {WAITS.map((m) => (
            <button key={m} onClick={() => change({ minutes: m })} aria-pressed={minutes === m}
              className={`h-12 rounded-full text-[17px] font-semibold ${minutes === m ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`}>
              {m} min
            </button>
          ))}
        </div>
      </div>

      <Slider label="Clock & text" value={text} min={10} max={60} step={1} onChange={(v) => change({ text: v }, 350)} />
      <div>
        <Slider label="Notification chips" value={chips} min={0} max={100} step={5} onChange={(v) => change({ chips: v }, 350)} />
        <div className="text-[17px] text-ink-dim">0% hides the chips. Separate from the clock.</div>
      </div>

      <button onClick={() => window.dispatchEvent(new Event(SCREENSAVER_PREVIEW_EVENT))}
        className="h-14 rounded-full bg-lift text-[17px] font-semibold active:bg-lift-strong">
        Preview now
      </button>
    </Section>
  )
}

function previewTime() {
  return new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/, '')
}

function PreviewChip({ children, dot, star, border, color }: { children: ReactNode; dot?: string; star?: string; border: string; color: string }) {
  return (
    <span className="flex h-5 items-center gap-[5px] rounded-full px-[9px] text-[14px]" style={{ border: `1px solid ${border}`, color }}>
      {star ? <span style={{ color: star }}>✦</span> : <span className="h-[5px] w-[5px] rounded-full" style={{ background: dot }} />}
      {children}
    </span>
  )
}

export function Slider({ label, value, min, max, step, onChange }:
  { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-[17px] font-semibold">
        <span>{label}</span><span className="text-ink-dim">{value}%</span>
      </div>
      <input type="range" className="panel-range" min={min} max={max} step={step} value={value} aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  )
}

const ago = (iso: string | null, now: number) => {
  if (!iso) return null
  const m = Math.round((now - Date.parse(iso)) / 60_000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`
}
const at = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '—')

/** Where the forecast comes from (1.27.2): main source, backup, and how each is doing */
function WeatherSection() {
  const { data } = useHome()
  const st = data?.weatherStatus
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t) }, [])
  const using = st?.sources.find((s) => s.name === st.sourceName) ?? null
  const main = st?.sources.find((s) => s.role === 'main') ?? null
  const updated = ago(st?.updatedAt ?? null, now)
  const summary = !st ? 'Waiting for the first forecast' : using ? `${using.name}${using.role === 'backup' ? ' (backup)' : ''}, updated ${updated}` : 'Unavailable, retrying every 10 min'
  const dot = !using ? 'var(--color-red)' : using.role === 'main' ? 'var(--color-good)' : 'var(--color-amber)'

  return (
    <Section icon={<CloudSun size={25} strokeWidth={2} />} title="Weather" summary={summary} open={open} onToggle={() => setOpen((o) => !o)}>
      <div className="flex items-center gap-3">
        <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: dot }} aria-hidden />
        <div className="min-w-0">
          <div className="text-[17px] text-ink-dim">Pulling from</div>
          <div className="text-[20px] font-semibold">{using ? using.name : 'Nothing right now'}</div>
        </div>
      </div>
      <p className="m-0 text-[17px] leading-relaxed text-ink-dim">
        {!using
          ? 'Neither source answered. Panel keeps the last forecast for up to 3 hours and tries both again every 10 minutes.'
          : using.role === 'backup'
            ? `${main?.name ?? 'The main source'} isn't answering, so Panel is using the backup. It tries ${main?.name ?? 'the main source'} again every 10 minutes and switches back on its own. The backup has no UV index or air quality, so those chips are hidden for now.`
            : 'The main source is working. If it stops answering, Panel switches to the backup automatically.'}
      </p>
      <div className="flex flex-col gap-2.5">
        {(st?.sources ?? []).map((s) => (
          <div key={s.name} className="flex flex-col gap-0.5 rounded-[22px] bg-lift px-5 py-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[17px] font-semibold">{s.name} <span className="font-normal text-ink-dim">{s.role}</span></span>
              <span className="shrink-0 text-[17px]" style={{ color: s.ok === null ? 'var(--color-ink-dim)' : s.ok ? 'var(--color-good)' : 'var(--color-amber)' }}>
                {s.ok === null ? 'Not needed yet' : s.ok ? 'Working' : 'Not answering'}
              </span>
            </div>
            <span className="text-[17px] text-ink-dim">
              {s.ok === null ? 'Only tried when the main source fails' : s.ok ? `Last loaded ${at(s.lastOk)}` : `Last tried ${at(s.lastTry)}${s.lastOk ? `, last worked ${at(s.lastOk)}` : ''}`}
            </span>
            {s.ok === false && s.error && <span className="break-words font-mono text-[15px] text-ink-dim">{s.error}</span>}
          </div>
        ))}
      </div>
      <div className="text-[17px] text-ink-dim">Past 24 h rain: {data?.weather?.rainPastSource ?? (using?.role === 'backup' ? 'not available from the backup' : '—')}</div>
      <div className="text-[17px] text-ink-dim">Location: {data?.weather?.location ?? 'San Clemente'}, refreshes every 10 minutes</div>
    </Section>
  )
}
