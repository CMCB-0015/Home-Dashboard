import { useEffect, useState } from 'react'
import { useHome } from '../lib/useHome'
import { WeatherIcon } from './WeatherIcon'
import { skyNow } from '../lib/sky'
import { ConnectionsMenu } from './ConnectionsMenu'

function useNow(intervalMs = 15_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

interface Props {
  title: string
  subtitle: string
  page: 0 | 1
  onPageChange: (p: 0 | 1) => void
  showWeather?: boolean
}

export function PageHeader({ title, subtitle, page, onPageChange, showWeather }: Props) {
  const now = useNow()
  const [menuOpen, setMenuOpen] = useState(false)
  const { data, live } = useHome()
  const w = data?.weather
  const time = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/, '')
  const date = now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })

  return (
    <header className="flex items-start justify-between gap-4 px-5 pb-4 pt-5 md:px-8 md:pt-7">
      <div className="flex min-w-0 items-center gap-2">
        {/* Connections menu (1.34.1): a sidebar icon like the Claude app's, beside the title.
            The menu slides in from the left; Settings is its last row. 44 px tap area. */}
        <button onClick={() => setMenuOpen(true)} aria-label="Connections and settings" aria-expanded={menuOpen}
          className="gear-button -ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-0 bg-transparent text-ink-dim outline-none transition-colors hover:bg-surface hover:text-ink active:text-ink"
          style={menuOpen ? { background: 'var(--color-surface-raised)', color: 'var(--color-ink)' } : undefined}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="3" y="5" width="18" height="14" rx="3.5" /><path d="M15 9v6" />
          </svg>
        </button>
        <div className="min-w-0">
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
        <p className="mt-1 truncate text-sm text-ink-dim">
          {subtitle}
          {!live && <span className="ml-2 text-ink-faint">· offline, showing demo data</span>}
        </p>
        </div>
      </div>

      {/* Page dots (hidden on phones) */}
      <div className="flex items-center pt-3">
        <div className="hidden sm:flex" role="tablist" aria-label="Pages">
          {[0, 1].map((p) => (
            <button
              key={p}
              role="tab"
              aria-selected={page === p}
              aria-label={p === 0 ? 'Home page' : 'Calendar page'}
              onClick={() => onPageChange(p as 0 | 1)}
              className="flex h-6 w-7 items-center justify-center"
            >
              <span className={`block h-1.5 rounded-full transition-all ${page === p ? 'w-5 bg-ink' : 'w-1.5 bg-ink-faint'}`} />
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-5">
        {showWeather && w && (
          <button onClick={() => onPageChange(1)} className="hidden items-center gap-2 text-left md:flex" aria-label="Open weather">
            <WeatherIcon kind={skyNow(w).icon} size={40} />
            <div>
              <div className="text-[28px] font-light leading-none">{w.current.tempF}°</div>
              <div className="mt-1 text-[11px] text-ink-dim">{skyNow(w).condition}</div>
            </div>
            <span className="ml-3 h-10 w-px bg-edge" />
          </button>
        )}
        <div className="text-right">
          <div className="font-mono text-[28px] leading-none">{time}</div>
          <div className="mt-1.5 text-xs text-ink-dim">{date}</div>
        </div>
      </div>
      {menuOpen && <ConnectionsMenu onClose={() => setMenuOpen(false)} onOpenPlanner={() => onPageChange(1)} />}
    </header>
  )
}
