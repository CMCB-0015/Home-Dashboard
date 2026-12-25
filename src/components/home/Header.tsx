import { useEffect, useState } from 'react'
import { Check, Menu, Moon, Sun, SunMoon } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { setSun, setThemeMode, sunTimes, useDark, useThemeMode, type ThemeMode } from '../../lib/theme'
import { ConnectionsMenu } from '../ConnectionsMenu'
import { StatusBar } from '../StatusBar'
import { Sheet } from '../Sheet'
import { useBoard } from './board'

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    // Turns over right on the minute, not up to 15 s late
    let t = 0
    const next = () => { t = window.setTimeout(() => { setNow(new Date()); next() }, 60_050 - (Date.now() % 60_000)) }
    const wake = () => { if (!document.hidden) setNow(new Date()) }
    next()
    document.addEventListener('visibilitychange', wake)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', wake) }
  }, [])
  return now
}

const MODES = [
  { mode: 'light', name: 'Light', icon: Sun }, { mode: 'dark', name: 'Dark', icon: Moon }, { mode: 'auto', name: 'Auto', icon: SunMoon },
] as const satisfies readonly { mode: ThemeMode; name: string; icon: typeof Sun }[]

const clock = (min: number) => `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')} ${min < 720 ? 'AM' : 'PM'}`

/** Light, dark or auto, for this screen only */
export function ThemeSheet({ onClose }: { onClose: () => void }) {
  const mode = useThemeMode()
  const [rise, set] = sunTimes()
  return (
    <Sheet title="Light or dark" subtitle="For this screen only" wide={false} onClose={onClose} icon={<SunMoon size={30} />} color="var(--color-amber)">
      <div role="radiogroup" aria-label="Light or dark" className="flex flex-col gap-2.5">
        {MODES.map(({ mode: m, name, icon: Icon }) => (
          <button key={m} role="radio" aria-checked={mode === m} onClick={() => setThemeMode(m)}
            className={`flex min-h-[64px] items-center gap-4 rounded-[22px] px-5 text-left ${mode === m ? 'bg-ink text-on-ink' : 'bg-lift text-ink active:bg-lift-strong'}`}>
            <Icon size={24} strokeWidth={2.1} aria-hidden />
            <span className="text-[20px] font-semibold">{name}</span>
            {m === 'auto' && <span className="text-[17px] opacity-80">Light {clock(rise)} to {clock(set)}</span>}
            {mode === m && <Check size={24} strokeWidth={2.6} aria-hidden className="ml-auto" />}
          </button>
        ))}
      </div>
    </Sheet>
  )
}

/** Menu, tabs, status chips, theme and clock. On a phone the chips sit at the top of the Home page instead. */
export function Header() {
  const { fit, page, goTo } = useBoard()
  const { data, live } = useHome()
  const now = useClock()
  const dark = useDark()
  const mode = useThemeMode()
  const [menu, setMenu] = useState(false)
  const [theme, setTheme] = useState(false)
  const today = data?.weather?.today
  useEffect(() => { setSun(today?.sunrise, today?.sunset) }, [today?.sunrise, today?.sunset])

  const time = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/, '')
  const date = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  const ThemeIcon = mode === 'auto' ? SunMoon : dark ? Moon : Sun

  return (
    <header className="head">
      <button type="button" className="menu" aria-label="Connections and settings" aria-expanded={menu} onClick={() => setMenu(true)}><Menu size={28} strokeWidth={2.2} aria-hidden /></button>
      <div className="tabs" role="tablist" aria-label="Pages">
        {(['Home', 'Calendar'] as const).map((name, p) => (
          <button key={name} type="button" role="tab" aria-selected={page === p} className={page === p ? 'tab on' : 'tab'} onClick={() => goTo(p as 0 | 1)}>{name}</button>
        ))}
      </div>
      {fit ? <StatusBar onOpenPlanner={() => goTo(1)} /> : <span style={{ flex: 1 }} />}
      {(!live || data?.homeAssistant === 'not-configured') && <span className="chip sample" title={live ? 'Panel’s server has no Home Assistant yet' : 'Panel’s server isn’t answering'}><span className="chip-t">{live ? '' : 'Offline, '}{live ? 'Sample' : 'sample'} data</span></span>}
      <button type="button" className="theme" aria-label={`Light or dark. Now ${mode === 'auto' ? 'auto' : mode}`} onClick={() => setTheme(true)}><ThemeIcon size={26} strokeWidth={2.1} aria-hidden /></button>
      <div className="date dim">{date}</div>
      <div className="clock" aria-label={`${time}, ${date}`}>{time}</div>
      {menu && <ConnectionsMenu onClose={() => setMenu(false)} onOpenPlanner={() => goTo(1)} />}
      {theme && <ThemeSheet onClose={() => setTheme(false)} />}
    </header>
  )
}
