import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { CalendarDays, Car, ChevronDown, ChevronRight, CloudSun, Droplets, Lightbulb, Music, Plus, Rocket, Settings, ShoppingCart, Thermometer, Trophy, Video, X } from 'lucide-react'
import { useHome } from '../lib/useHome'
import { categories } from '../lib/categories'
import { haUrl, nextGameLine, nextLaunchLine } from '../lib/statusItems'
import { AppSheet } from './AppSheet'
import { useBoard } from './home/board'
import { VacIcon } from './home/icons'
import { SettingsMenu } from './settings/SettingsMenu'
import { TvsPopup } from './connections/TvsPopup'
import { FanPopup } from './connections/FanPopup'
import { RangePopup } from './connections/RangePopup'
import type { Category, Connection, HomeState } from '../types'

// The Connections menu (1.34.0, "Panel Connections Drawer" canvas, Dec 3, 2026).
// The menu button at the start of the header opens it; it slides in from the left.
//   · On the dashboard: every tile, with a › to its page. Weather and Sonos open their
//     windows; Calendar and Shopping list go to the Calendar page.
//   · More connections: Home Assistant integrations without a card, found on their
//     own (server/connections.ts), plus The Brief, Twilight and NOAA tides. A TV or
//     The Brief / Twilight expands in place to show a few quick buttons.
//   · TVs and Bedroom fan (1.35.0) and Range (1.36.0) open their own pop-ups over the menu.
//   · Settings is the last row of the list (it scrolls with it; not pinned).
// No grey subtext, except The Brief and Twilight, which show the next game / launch
// under their name (Connor, Dec 3).

const OK = 'var(--color-good)'
const AMBER = 'var(--color-amber)'
const GREY = 'var(--color-ink-dim)'
const TONE = { ok: OK, idle: GREY, warn: AMBER } as const

/** Card order in the menu */
const CARDS: Category[] = ['climate', 'lights', 'sonos', 'vehicles', 'cameras', 'vacuum', 'irrigation', 'calendar', 'weather', 'list']
const ICON = {
  climate: Thermometer, lights: Lightbulb, sonos: Music, vehicles: Car, cameras: Video, vacuum: VacIcon, irrigation: Droplets, calendar: CalendarDays, weather: CloudSun, list: ShoppingCart,
} as const
/** Cards that live on the Calendar page (no page of their own) */
const PAGE_TWO = new Set<Category>(['calendar', 'list'])
const HA_CARDS = new Set<Category>(['climate', 'lights', 'sonos', 'vehicles', 'cameras', 'vacuum', 'calendar', 'list'])

function cardStatus(cat: Category, data: HomeState, live: boolean): { status: string; tone: keyof typeof TONE } {
  const s = live ? data.sources?.[cat] : 'demo'
  if (s === 'live') return { status: 'Live', tone: 'ok' }
  if (s === 'demo') return { status: 'Demo', tone: 'idle' }
  if (HA_CARDS.has(cat) && data.homeAssistant === 'connecting') return { status: 'Can’t reach', tone: 'warn' }
  return { status: 'Not connected', tone: 'warn' }
}

export function ConnectionsMenu({ onClose, onOpenPlanner }: { onClose: () => void; onOpenPlanner: () => void }) {
  const { data, live } = useHome()
  const { open } = useBoard()
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const [expanded, setExpanded] = useState<string | null>(null)
  const [app, setApp] = useState<Connection['app'] | null>(null)
  const [settings, setSettings] = useState(false)
  const [popup, setPopup] = useState<Connection['opens'] | null>(null)

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !settings && !app && !popup) onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose, settings, app, popup])

  if (!data) return null
  const more = data.connections ?? []

  // Settings and the app pop-up open in place of the menu, like the gear used to
  if (settings) return <SettingsMenu onClose={onClose} />

  return createPortal(
    <>
      <div className="sheet-backdrop fixed inset-0 z-40 bg-scrim" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal aria-label="Connections"
        className="connections-in fixed inset-y-0 left-0 z-40 flex w-[min(480px,100vw)] flex-col bg-surface text-ink shadow-[0_0_80px_rgba(0,0,0,.35)] sm:rounded-r-[34px]">
        <div className="flex items-center justify-between px-7 pb-3 pt-6">
          <h2 className="font-display text-[30px] font-semibold tracking-tight">Connections</h2>
          <button onClick={onClose} aria-label="Close connections" className="flex h-14 w-14 items-center justify-center rounded-full bg-lift active:bg-lift-strong"><X size={26} strokeWidth={2.3} aria-hidden /></button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-6 [scrollbar-width:none]">
          <Group title="On the dashboard" count={CARDS.length} open={!closed.cards} onToggle={() => setClosed((c) => ({ ...c, cards: !c.cards }))}>
            {CARDS.map((cat) => {
              const cfg = categories[cat]
              const st = cardStatus(cat, data, live)
              const Icon = ICON[cat as keyof typeof ICON]
              const inner = <RowInner icon={<span style={{ color: cfg.color }}><Icon size={26} strokeWidth={2.1} /></span>} name={cfg.label} status={st.status} tone={st.tone} chevron="right" />
              const act = cat === 'weather' ? () => open({ kind: 'weather', day: 0 }) : cat === 'sonos' ? () => open({ kind: 'music' }) : PAGE_TWO.has(cat) ? onOpenPlanner : null
              return act ? <button key={cat} type="button" onClick={() => { onClose(); act() }} className={ROW}>{inner}</button>
                : <Link key={cat} to={cfg.path} onClick={onClose} className={ROW}>{inner}</Link>
            })}
          </Group>

          {more.length > 0 && (
            <Group title="More connections" count={more.length} open={!closed.more} onToggle={() => setClosed((c) => ({ ...c, more: !c.more }))}>
              {more.map((c) => <MoreRow key={c.id} c={c}
                sub={c.id === 'feed:brief' ? nextGameLine(data.sports) : c.id === 'feed:twilight' ? nextLaunchLine(data.launches) : null} open={expanded === c.id}
                onToggle={() => setExpanded((x) => (x === c.id ? null : c.id))} onOpenApp={setApp} onOpen={setPopup} />)}
            </Group>
          )}

          <a href={haUrl('/config/integrations/dashboard')} target="_blank" rel="noopener noreferrer" className={`${ROW} text-ink-dim`}>
            <Plus size={26} strokeWidth={2.1} aria-hidden /><span className="text-[17px] font-semibold">Add a connection in Home Assistant</span>
          </a>
          <button type="button" onClick={() => setSettings(true)} className="flex h-16 shrink-0 items-center gap-4 rounded-[24px] bg-lift px-5 text-left active:bg-lift-strong">
            <Settings size={26} strokeWidth={2.1} aria-hidden />
            <span className="flex-1 text-[20px] font-semibold">Settings</span>
            <ChevronRight size={22} className="text-ink-dim" aria-hidden />
          </button>
        </div>
      </div>
      {popup === 'tvs' && <TvsPopup onClose={() => setPopup(null)} />}
      {popup === 'fan' && <FanPopup onClose={() => setPopup(null)} />}
      {popup === 'range' && <RangePopup onClose={() => setPopup(null)} />}
      {app && (
        <AppSheet url={app.url} title={app.kind === 'twilight' ? 'Twilight' : 'The Brief'}
          icon={app.kind === 'twilight' ? <Rocket size={26} strokeWidth={2.1} aria-hidden /> : <Trophy size={26} strokeWidth={2.1} aria-hidden />}
          background={app.kind === 'twilight' ? '#070a1c' : undefined} onClose={() => setApp(null)} />
      )}
    </>,
    document.body,
  )
}

const ROW = 'flex min-h-[60px] w-full items-center gap-4 rounded-[22px] px-4 text-left active:bg-lift'

function Group({ title, count, open, onToggle, children }: { title: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-col">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-12 items-center justify-between px-4 text-[17px] text-ink-dim">
        <span><b className="font-semibold text-ink">{title}</b> {count}</span>
        <ChevronDown size={22} className="transition-transform duration-200" style={{ transform: `rotate(${open ? 180 : 0}deg)` }} aria-hidden />
      </button>
      {open && children}
    </div>
  )
}

function RowInner({ icon, name, sub, status, tone, chevron }: { icon: ReactNode; name: string; sub?: string | null; status: string; tone: keyof typeof TONE; chevron: 'right' | 'down' | 'up' | null }) {
  return (
    <>
      <span className="flex w-7 shrink-0 justify-center" aria-hidden>{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col py-2">
        <span className="truncate text-[20px] font-semibold">{name}</span>
        {sub && <span className="truncate text-[17px] text-ink-dim">{sub}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2 text-[17px] text-ink-dim">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: TONE[tone] }} aria-hidden />{status}
      </span>
      <span className="flex w-5 shrink-0 justify-end text-ink-faint" aria-hidden>
        {chevron === 'right' && <ChevronRight size={22} />}
        {chevron && chevron !== 'right' && <ChevronDown size={22} className="transition-transform duration-200" style={{ transform: `rotate(${chevron === 'up' ? 180 : 0}deg)` }} />}
      </span>
    </>
  )
}

function MoreRow({ c, sub, open, onToggle, onOpenApp, onOpen }:
  { c: Connection; sub: string | null; open: boolean; onToggle: () => void; onOpenApp: (a: Connection['app']) => void; onOpen: (p: Connection['opens']) => void }) {
  const { send } = useHome()
  const dot = <span className="h-3.5 w-3.5 rounded-full" style={{ background: c.color, boxShadow: `0 0 10px ${c.color}` }} />
  // TVs, the bedroom fan (1.35.0) and the range (1.36.0) open their own pop-up
  if (c.opens) {
    return <button type="button" onClick={() => onOpen(c.opens)} className={ROW}><RowInner icon={dot} name={c.name} sub={sub} status={c.status} tone={c.tone} chevron="right" /></button>
  }
  const canExpand = !!c.player || !!c.app
  const inner = <RowInner icon={dot} name={c.name} sub={sub} status={c.status} tone={c.tone} chevron={canExpand ? (open ? 'up' : 'down') : null} />
  if (!canExpand) return <div className={ROW}>{inner}</div>
  const cmd = (action: string) => { void send('connections/command', { player: c.player, action }) }
  const btn = 'flex h-14 items-center rounded-full bg-lift px-6 text-[17px] font-semibold active:bg-lift-strong'
  return (
    <>
      <button type="button" onClick={onToggle} aria-expanded={open} className={ROW}>{inner}</button>
      {open && (
        <div className="flex flex-wrap gap-2 pb-3 pl-[60px] pr-3">
          {c.player && <>
            <button type="button" className={btn} onClick={() => cmd('off')}>Turn off</button>
            <button type="button" className={btn} onClick={() => cmd('volume-down')} aria-label="Volume down">Volume −</button>
            <button type="button" className={btn} onClick={() => cmd('volume-up')} aria-label="Volume up">Volume +</button>
            <button type="button" className={btn} onClick={() => cmd(c.muted ? 'unmute' : 'mute')}>{c.muted ? 'Unmute' : 'Mute'}</button>
          </>}
          {c.app && <button type="button" className={btn} onClick={() => onOpenApp(c.app)}>Open {c.name}</button>}
        </div>
      )}
    </>
  )
}
