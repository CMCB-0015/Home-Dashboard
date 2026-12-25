import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'

/** A device's own page: the way back, its name, and the same tiles as the Home page */
export function DetailLayout({ title, subtitle, children, action, wide }:
  { title: string; subtitle?: ReactNode; children: ReactNode; action?: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-full">
      <div className={`mx-auto ${wide ? 'max-w-[1500px]' : 'max-w-[1180px]'} px-4 pb-10 pt-4 md:px-7 md:pt-5`}>
        <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
          <Link to="/" aria-label="Back to Home" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-lift-strong active:opacity-80"><ChevronLeft size={28} strokeWidth={2.4} aria-hidden /></Link>
          <div className="min-w-0 flex-1 basis-[200px]">
            <h1 className="font-display text-[30px] font-semibold leading-tight tracking-tight md:text-[36px]">{title}</h1>
            {subtitle && <p className="mt-0.5 text-[17px] text-ink-dim">{subtitle}</p>}
          </div>
          {action && <div className="flex max-w-full flex-wrap items-center gap-2">{action}</div>}
        </header>
        {children}
      </div>
    </div>
  )
}
