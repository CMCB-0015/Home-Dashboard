import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, Plus, Settings, X } from 'lucide-react'
import { useHome } from '../lib/useHome'
import { categories } from '../lib/categories'
import { haUrl } from '../lib/statusItems'
import { AppSheet } from './AppSheet'
import { SettingsMenu } from './settings/SettingsMenu'
import type { Category, Connection, HomeState } from '../types'

// The Connections menu (1.34.0, "Panel Connections Drawer" canvas, Dec 3, 2026).
// The plug in the page header opens it; it slides in from the right like Settings.
//   · On the dashboard: every card, with a › to its page (Calendar, Weather and
//     Shopping list live on page 2, so they go there).
//   · More connections: Home Assistant integrations without a card, found on their
//     own (server/connections.ts), plus The Brief, Twilight and NOAA tides. A TV or
//     The Brief / Twilight expands in place to show a few quick buttons.
//   · Settings is the last row of the list (it scrolls with it; not pinned).
// No grey subtext anywhere: name, colored dot and status only (Connor, Dec 3).

const OK = '#4fd18b'
const AMBER = '#f2c14e'
const GREY = '#8493a1'
const TONE = { ok: OK, idle: GREY, warn: AMBER } as const

/** Card order in the menu */
const CARDS: Category[] = ['climate', 'lights', 'sonos', 'vehicles', 'cameras', 'vacuum', 'irrigation', 'calendar', 'weather', 'list']
/** Cards that live on page 2 (no page of their own) */
const PAGE_TWO = new Set<Category>(['calendar', 'weather', 'list'])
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
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const [expanded, setExpanded] = useState<string | null>(null)
  const [app, setApp] = useState<Connection['app'] | null>(null)
  const [settings, setSettings] = useState(false)

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !settings && !app) onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose, settings, app])

  if (!data) return null
  const more = data.connections ?? []

  // Settings and the app pop-up open in place of the menu, like the gear used to
  if (settings) return <SettingsMenu onClose={onClose} />

  return createPortal(
    <>
      <div className="sheet-backdrop fixed inset-0 z-40 bg-[rgba(4,6,9,0.55)]" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal aria-label="Connections"
        className="settings-in fixed inset-y-0 right-0 z-40 flex w-[min(440px,100vw)] flex-col border-l border-edge bg-[#12181e] shadow-[-16px_0_40px_rgba(0,0,0,0.45)]">
        <div className="flex items-center justify-between px-6 pb-4 pt-6">
          <h2 className="font-display text-[22px] font-semibold">Connections</h2>
          <button onClick={onClose} aria-label="Close connections"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1b232b] text-ink hover:bg-[#232c35]">
            <X size={20} />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-6">
          <Group title="On the dashboard" count={CARDS.length} open={!closed.cards} onToggle={() => setClosed((c) => ({ ...c, cards: !c.cards }))}>
            {CARDS.map((cat, i) => {
              const cfg = categories[cat]
              const st = cardStatus(cat, data, live)
              const inner = <RowInner color={cfg.color} name={cfg.label} status={st.status} tone={st.tone} chevron="right" />
              return PAGE_TWO.has(cat) ? (
                <button key={cat} onClick={() => { onClose(); onOpenPlanner() }} className={rowCls(i)}>{inner}</button>
              ) : (
                <Link key={cat} to={cfg.path} onClick={onClose} className={rowCls(i)}>{inner}</Link>
              )
            })}
          </Group>

          {more.length > 0 && (
            <Group title="More connections" count={more.length} open={!closed.more} onToggle={() => setClosed((c) => ({ ...c, more: !c.more }))}>
              {more.map((c, i) => <MoreRow key={c.id} c={c} first={i === 0} open={expanded === c.id}
                onToggle={() => setExpanded((x) => (x === c.id ? null : c.id))} onOpenApp={setApp} />)}
            </Group>
          )}

          <a href={haUrl('/config/integrations/dashboard')} target="_blank" rel="noopener noreferrer"
            className="flex min-h-12 items-center justify-center gap-2 rounded-[14px] border border-dashed border-edge text-sm text-ink hover:bg-surface">
            <Plus size={16} /> Add a connection in Home Assistant
          </a>

          <button onClick={() => setSettings(true)}
            className="flex min-h-14 items-center gap-3 rounded-[14px] border border-edge bg-surface-raised px-4 text-left text-ink hover:bg-[#232c35]">
            <Settings size={19} strokeWidth={1.8} className="text-ink-dim" />
            <span className="flex-1 text-[15px] font-medium">Settings</span>
            <ChevronRight size={18} className="text-ink-faint" />
          </button>
        </div>
      </div>
      {app && (
        <AppSheet url={app.url} title={app.kind === 'twilight' ? 'Twilight' : 'The Brief'}
          background={app.kind === 'twilight' ? '#070a1c' : undefined} onClose={() => setApp(null)} />
      )}
    </>,
    document.body,
  )
}

const rowCls = (i: number) =>
  `flex min-h-14 w-full items-center gap-3 px-3.5 text-left text-ink hover:bg-[#232c35] ${i ? 'border-t border-edge' : ''}`

function Group({ title, count, open, onToggle, children }: { title: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-col gap-1">
      <button onClick={onToggle} aria-expanded={open}
        className="flex min-h-11 items-center justify-between px-2 text-xs uppercase tracking-[0.08em] text-ink-dim hover:text-ink">
        <span>{title} · {count}</span>
        <ChevronDown size={16} className="transition-transform duration-200" style={{ transform: `rotate(${open ? 180 : 0}deg)` }} />
      </button>
      {open && <div className="overflow-hidden rounded-[14px] border border-edge bg-surface-raised">{children}</div>}
    </div>
  )
}

function RowInner({ color, name, status, tone, chevron }: { color: string; name: string; status: string; tone: keyof typeof TONE; chevron: 'right' | 'down' | 'up' | null }) {
  const c = TONE[tone]
  return (
    <>
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{name}</span>
      <span className="flex shrink-0 items-center gap-1.5 text-xs" style={{ color: c }}>
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} aria-hidden />{status}
      </span>
      <span className="flex w-5 shrink-0 justify-end text-ink-faint" aria-hidden>
        {chevron === 'right' && <ChevronRight size={18} />}
        {chevron && chevron !== 'right' && <ChevronDown size={16} className="transition-transform duration-200" style={{ transform: `rotate(${chevron === 'up' ? 180 : 0}deg)` }} />}
      </span>
    </>
  )
}

function MoreRow({ c, first, open, onToggle, onOpenApp }:
  { c: Connection; first: boolean; open: boolean; onToggle: () => void; onOpenApp: (a: Connection['app']) => void }) {
  const { send } = useHome()
  const canExpand = !!c.player || !!c.app
  const inner = <RowInner color={c.color} name={c.name} status={c.status} tone={c.tone} chevron={canExpand ? (open ? 'up' : 'down') : null} />
  if (!canExpand) return <div className={rowCls(first ? 0 : 1)}>{inner}</div>
  const cmd = (action: string) => { void send('connections/command', { player: c.player, action }) }
  const btn = 'flex min-h-11 items-center rounded-[10px] border border-edge bg-surface px-3.5 text-[13px] text-ink hover:bg-[#232c35]'
  return (
    <div className={first ? '' : 'border-t border-edge'}>
      <button onClick={onToggle} aria-expanded={open} className={rowCls(0)}>{inner}</button>
      {open && (
        <div className="flex flex-wrap gap-2 pb-3.5 pl-9 pr-3.5">
          {c.player && <>
            <button className={btn} onClick={() => cmd('off')}>Turn off</button>
            <button className={btn} onClick={() => cmd('volume-down')} aria-label="Volume down">Volume −</button>
            <button className={btn} onClick={() => cmd('volume-up')} aria-label="Volume up">Volume +</button>
            <button className={btn} onClick={() => cmd(c.muted ? 'unmute' : 'mute')}>{c.muted ? 'Unmute' : 'Mute'}</button>
          </>}
          {c.app && <button className={btn} onClick={() => onOpenApp(c.app)}>Open {c.name}</button>}
        </div>
      )}
    </div>
  )
}
