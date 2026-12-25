import { Tv as TvIcon } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import type { TvState } from '../../types'
import { IconButton, Popup, PopupTitle } from './Popup'

// The TVs pop-up (1.35.0, option A "Classic columns" on the "Panel Connections Drawer"
// canvas, Dec 4, 2026): both TVs side by side. Each has its
// room and name, its picture, a status ("On Netflix", "Off", "Not connected") and
// Power / Vol − / Vol + / Mute. Power turns the TV OFF only (Connor: off only for now),
// so it's dimmed while the TV is off; so are volume and mute. Not connected greys the TV.

const OK = 'var(--color-good)'
const AMBER = 'var(--color-amber)'
const GREY = 'var(--color-ink-dim)'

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
      header={<PopupTitle icon={<TvIcon size={28} strokeWidth={2} aria-hidden />} title="TVs" />}>
      {tvs.length === 0 ? (
        <p className="py-6 text-center text-[17px] text-ink-dim">Can’t reach Home Assistant right now.</p>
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
    <div className={`flex flex-col items-center gap-4 md:px-3 ${divider ? 'pt-4 md:pt-0' : ''}`}>
      <div className="flex flex-col items-center gap-0.5">
        <span className="text-[17px] text-ink-dim">{tv.room}</span>
        <span className="font-display text-[24px] font-semibold">{tv.name}</span>
      </div>

      <div className="relative w-full max-w-[340px]" style={{ aspectRatio: tv.ratio }}>
        <img src={tv.image} alt={tv.name} draggable={false}
          className="block h-full w-full select-none transition-[filter,opacity] duration-300"
          style={{ filter: offline ? 'grayscale(1) brightness(0.7)' : 'none', opacity: offline ? 0.45 : 1 }} />
        {/* The screen goes dark when the TV is off */}
        <div className="absolute bg-[#05080b] transition-opacity duration-300" aria-hidden
          style={{ left: screen.x, right: screen.x, top: screen.y, bottom: screen.y, opacity: on ? 0 : offline ? 0.75 : 0.93 }} />
      </div>

      <div className="flex min-h-6 items-center gap-2 text-[17px]" role="status">
        <span className="h-2 w-2 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} aria-hidden />
        <span className="font-semibold" style={{ color }}>{on ? 'On' : offline ? 'Not connected' : 'Off'}</span>
        {on && tv.app && <><span className="text-ink-dim">{tv.app}</span></>}
      </div>

      <div className="grid w-full grid-cols-4 gap-2.5">
        <IconButton label="Power" aria="Turn off" disabled={!on} onClick={() => onAct('off')}
          color={on ? OK : null}>
          <path d="M12 3v8" /><path d="M6.3 7.3a8 8 0 1 0 11.4 0" />
        </IconButton>
        <IconButton label="Vol −" aria="Volume down" disabled={!on} onClick={() => onAct('volume-down')}>
          <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 12h5" />
        </IconButton>
        <IconButton label="Vol +" aria="Volume up" disabled={!on} onClick={() => onAct('volume-up')}>
          <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 12h5M18 9.5v5" />
        </IconButton>
        <IconButton label={on && tv.muted ? 'Unmute' : 'Mute'} aria={on && tv.muted ? 'Unmute' : 'Mute'} pressed={on && !!tv.muted} disabled={!on}
          onClick={() => onAct(tv.muted ? 'unmute' : 'mute')} color={on && tv.muted ? AMBER : null}>
          <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" />
        </IconButton>
      </div>
    </div>
  )
}
