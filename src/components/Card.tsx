import type { ReactNode } from 'react'
import type React from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useHome } from '../lib/useHome'
import type { Category } from '../types'

interface CardProps {
  accent: string
  children: ReactNode
  /** Tapping the body of the card opens this page */
  to?: string
  /** Buttons shown in a row along the bottom */
  actions?: ReactNode
  /** Extra content in the header row, right side (e.g. a toggle) */
  headerRight?: ReactNode
  /**
   * The card's own page (1.34.0): every card with a page shows the same small
   * chevron at the right end of its header, linking there. Cards don't draw their own.
   */
  page?: { to: string; label: string }
  title?: string
  subtitle?: string
  className?: string
  padded?: boolean
  /** Extra classes for the body (e.g. to make it scroll) */
  bodyClassName?: string
  /** Which service this card shows — adds a small "Demo" tag while testing, and
   *  shows the card as a placeholder when that service isn't connected yet */
  category?: Category
  /** Show as a placeholder regardless of the data source */
  placeholder?: boolean
  /** Extra styles for the outer box (the Lights card tints itself) */
  style?: React.CSSProperties
  /** Layers drawn over the card's background (rain effect, slide-up panels).
   *  The header, body and footer sit above z-index 1 so a decorative layer
   *  never covers them; panels use z-index 3 to cover them on purpose. */
  overlay?: ReactNode
}

const HA_CATEGORIES: Category[] = ['climate', 'lights', 'sonos', 'calendar', 'list']

export function Card({ accent, children, to, actions, headerRight, page, title, subtitle, className = '', padded = true, bodyClassName = '', category, placeholder, style, overlay }: CardProps) {
  const lift = overlay ? 'relative z-[2]' : ''
  const { live, data } = useHome()
  const source = category ? data?.sources?.[category] : undefined
  const off = !!placeholder || (live && source === 'off')
  const demo = !off && !!category && (!live || source !== 'live')
  const offLabel = category && HA_CATEGORIES.includes(category) && data?.homeAssistant === 'connecting'
    ? 'Can\u2019t reach Home Assistant' : 'Not connected yet'
  const header = title ? (
    <div className={`flex items-center justify-between gap-3 px-5 pt-4 ${lift}`}>
      <div className="flex min-w-0 items-baseline gap-2.5">
        <h2 className="font-display text-[15px] font-semibold text-ink">{title}</h2>
        {subtitle && <span className="truncate text-[11px] text-ink-faint">{subtitle}</span>}
        {demo && <span className="shrink-0 rounded-full border border-edge px-1.5 py-px text-[9px] font-medium uppercase tracking-wider text-ink-faint" title="Placeholder data — this service isn't connected yet">Demo</span>}
      </div>
      {(headerRight || page) && (
        <div className="flex shrink-0 items-center">
          {headerRight && <div className={off ? 'pointer-events-none opacity-30' : ''} aria-hidden={off || undefined}>{headerRight}</div>}
          {/* Same chevron on every card; the page stays reachable even while the card is a placeholder.
              44 px tap area, drawn where the old p-1 chevron sat. */}
          {page && (
            <Link to={page.to} aria-label={page.label}
              className="card-chevron -my-[10px] -mr-[14px] ml-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-faint hover:text-ink">
              <ChevronRight size={16} />
            </Link>
          )}
        </div>
      )}
    </div>
  ) : null

  const pad = `${padded ? 'px-5 pb-4 pt-3' : ''} ${lift} ${bodyClassName}`
  const body = off ? (
    <div className={`relative min-h-0 flex-1 ${pad}`}>
      <div className="pointer-events-none select-none opacity-20 grayscale" aria-hidden>{children}</div>
      <div className="absolute inset-0 flex items-center justify-center p-4">
        <span className="rounded-full border border-edge bg-surface-raised px-3.5 py-1.5 text-xs font-medium text-ink-dim">{offLabel}</span>
      </div>
    </div>
  ) : to ? (
    <Link to={to} className={`block flex-1 transition-colors hover:bg-surface-raised/30 ${pad}`}>{children}</Link>
  ) : (
    <div className={`fit-scroll min-h-0 flex-1 fit:overflow-y-auto ${pad}`}>{children}</div>
  )

  return (
    <div className={`relative flex flex-col overflow-hidden rounded-2xl border border-edge bg-surface fit:min-h-0 ${className}`} style={style}>
      <span className="absolute inset-x-0 top-0 z-[1] h-[3px] transition-colors duration-500" style={{ background: off ? 'var(--color-edge)' : accent }} aria-hidden />
      {!off && overlay}
      {header}
      {body}
      {actions && (
        <div className={`flex min-h-[48px] shrink-0 items-center gap-2 border-t border-edge-soft px-5 py-2.5 ${lift} ${off ? 'pointer-events-none opacity-30' : ''}`} aria-hidden={off || undefined}>
          {actions}
        </div>
      )}
    </div>
  )
}
