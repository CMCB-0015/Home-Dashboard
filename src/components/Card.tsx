import type React from 'react'
import type { ReactNode } from 'react'

interface CardProps {
  children: ReactNode
  title?: ReactNode
  subtitle?: ReactNode
  /** Extra content in the header row, right side (e.g. a switch) */
  headerRight?: ReactNode
  className?: string
  bodyClassName?: string
  style?: React.CSSProperties
}

/** A tile on the detail pages, in the same look as the Home page's (.card2 in look.css) */
export function Card({ children, title, subtitle, headerRight, className = '', bodyClassName = '', style }: CardProps) {
  return (
    <section className={`card2 relative flex flex-col overflow-hidden rounded-[28px] ${className}`} style={style}>
      {(title || headerRight) && (
        <div className="flex items-center justify-between gap-3 px-6 pt-5">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
            {title && <h2 className="font-display text-[20px] font-semibold">{title}</h2>}
            {subtitle && <span className="truncate text-[17px] text-ink-dim">{subtitle}</span>}
          </div>
          {headerRight}
        </div>
      )}
      <div className={`min-h-0 flex-1 px-6 pb-6 pt-4 ${bodyClassName}`}>{children}</div>
    </section>
  )
}
