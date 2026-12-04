import type { ReactNode } from 'react'
import { useHome } from '../../lib/useHome'
import type { TvState } from '../../types'
import { Popup } from './Popup'

// The TVs pop-up (1.35.0, option A "Classic columns" on the "Panel Connections Drawer"
// canvas, Dec 4, 2026): both TVs side by side with a thin line between them. Each has its
// room and name, its picture, a status ("On | Netflix", "TV Off", "Not connected") and
// Power / Vol − / Vol + / Mute. Power turns the TV OFF only (Connor: off only for now),
// so it's dimmed while the TV is off; so are volume and mute. Not connected greys the TV.

const OK = '#4fd18b'
const AMBER = '#f2c14e'
const GREY = '#8493a1'

/** Where the screen sits inside each picture's bezel (it goes dark when the TV is off) */
const SCREEN: Record<string, { x: string; y: string }> = {
  lg: { x: '0.45%', y: '0.8%' },
  frame: { x: '0.9%', y: '1.55%' },
}

export function TvsPopup({ onClose }: { onClose: () => void }) {
  const { data, update, send } = useHome()
  const tvs = data?.tvs ?? []

  const act = (tv: TvState, action: string) => {
    if (tv.state !== 'on') return
    // Show it straight away; the live data confirms (or a failed command puts it back)
    update((s) => ({
      ...s,
      tvs: s.tvs?.map((t) => (t.id !== tv.id ? t
        : action === 'off' ? { ...t, state: 'off', app: null }
        : action === 'mute' || action === 'unmute' ? { ...t, muted: action === 'mute' } : t)),
    }))
    void send('tvs/command', { tv: tv.id, action })
  }

  return (
    <Popup label="TVs" width={900} onClose={onClose}
      header={
        <div className="flex items-center gap-3">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#a7b4c2" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2.5" y="4" width="19" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
          <h2 className="font-display text-2xl font-semibold">TVs</h2>
        </div>
      }>
      {tvs.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-dim">Can’t reach Home Assistant right now.</p>
      ) : (
        <div className="grid grid-cols-1 gap-y-6 md:grid-cols-2">
          {tvs.map((tv, i) => <Tv key={tv.id} tv={tv} divider={i > 0} onAct={(a) => act(tv, a)} />)}
        </div>
      )}
    </Popup>
  )
}

function Tv({ tv, divider, onAct }: { tv: TvState; divider: boolean; onAct: (action: string) => void }) {
  const on = tv.state === 'on', offline = tv.state === 'offline'
  const color = on ? OK : offline ? AMBER : GREY
  const screen = SCREEN[tv.id] ?? { x: '1%', y: '1.5%' }
  return (
    <div className={`flex flex-col items-center gap-4 px-1 md:px-6 ${divider ? 'border-t border-edge pt-6 md:border-l md:border-t-0 md:pt-1' : 'md:pt-1'}`}>
      <div className="flex flex-col items-center gap-0.5">
        <span className="text-xs uppercase tracking-[0.08em] text-ink-dim">{tv.room}</span>
        <span className="font-display text-xl font-semibold">{tv.name}</span>
      </div>

      <div className="relative w-full max-w-[340px]" style={{ aspectRatio: tv.ratio }}>
        <img src={tv.image} alt={tv.name} draggable={false}
          className="block h-full w-full select-none transition-[filter,opacity] duration-300"
          style={{ filter: offline ? 'grayscale(1) brightness(0.7)' : 'none', opacity: offline ? 0.45 : 1 }} />
        {/* The screen goes dark when the TV is off */}
        <div className="absolute bg-[#05080b] transition-opacity duration-300" aria-hidden
          style={{ left: screen.x, right: screen.x, top: screen.y, bottom: screen.y, opacity: on ? 0 : offline ? 0.75 : 0.93 }} />
      </div>

      <div className="flex min-h-6 items-center gap-2 text-base" role="status">
        <span className="h-2 w-2 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} aria-hidden />
        <span className="font-semibold" style={{ color }}>{on ? 'On' : offline ? 'Not connected' : 'TV Off'}</span>
        {on && tv.app && <><span className="text-ink-faint">|</span><span>{tv.app}</span></>}
      </div>

      <div className="grid w-full grid-cols-4 gap-2">
        <TvButton label="Power" aria="Turn off" disabled={!on} onClick={() => onAct('off')}
          tint={on ? OK : null}>
          <path d="M12 3v8" /><path d="M6.3 7.3a8 8 0 1 0 11.4 0" />
        </TvButton>
        <TvButton label="Vol −" aria="Volume down" disabled={!on} onClick={() => onAct('volume-down')}>
          <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 12h5" />
        </TvButton>
        <TvButton label="Vol +" aria="Volume up" disabled={!on} onClick={() => onAct('volume-up')}>
          <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 12h5M18 9.5v5" />
        </TvButton>
        <TvButton label={on && tv.muted ? 'Unmute' : 'Mute'} aria={on && tv.muted ? 'Unmute' : 'Mute'} pressed={on && !!tv.muted} disabled={!on}
          onClick={() => onAct(tv.muted ? 'unmute' : 'mute')} tint={on && tv.muted ? AMBER : null}>
          <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" />
        </TvButton>
      </div>
    </div>
  )
}

function TvButton({ label, aria, disabled, pressed, tint, onClick, children }:
  { label: string; aria: string; disabled: boolean; pressed?: boolean; tint?: string | null; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={aria} aria-pressed={pressed}
      className="flex h-16 flex-col items-center justify-center gap-1 rounded-xl border text-xs transition-colors hover:bg-[#232c35] disabled:opacity-40 disabled:hover:bg-surface-raised"
      style={tint
        ? { borderColor: `${tint}99`, background: `${tint}24`, color: tint }
        : { borderColor: '#29333d', background: '#1c242c', color: '#e8edf2' }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
      <span>{label}</span>
    </button>
  )
}
