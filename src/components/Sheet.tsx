import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

/**
 * The pop-up used by the light, Tesla, vacuum, calendar and shopping panels:
 * a card in the middle of the Slate, a panel from the bottom on a phone.
 * The × closes it, so does tapping outside it or pressing Escape.
 */
export function Sheet({ title, subtitle, onClose, children, wide = true, icon, color, action, top }:
  { title: string; subtitle?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean; icon?: ReactNode; color?: string
    /** A button beside the × (Save) */ action?: ReactNode
    /** Near the top of the Slate instead of the middle, clear of the on-screen keyboard */ top?: boolean }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  return createPortal(
    <div data-sheet className={`sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-scrim ${top ? 'fit:items-start fit:pt-6' : 'fit:items-center'}`} onClick={(e) => { e.stopPropagation(); onClose() }}>
      <div role="dialog" aria-modal aria-label={title}
        className={`sheet-up flex max-h-[94vh] w-full flex-col gap-5 overflow-y-auto rounded-t-[30px] bg-surface p-5 pb-8 text-ink shadow-[0_30px_90px_rgba(0,0,0,.35)] [scrollbar-width:none] md:p-7 fit:rounded-[34px] fit:pb-7 fit:has-[[data-wide]]:max-w-[1040px] ${wide ? 'max-w-[920px]' : 'max-w-[560px]'}`}
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-4">
          {icon && <span className="flex h-15 w-15 shrink-0 items-center justify-center rounded-full bg-lift" style={{ color }}>{icon}</span>}
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="font-display text-[26px] font-semibold leading-tight tracking-tight fit:text-[30px]">{title}</h2>
            {subtitle && <span className="text-[17px] text-ink-dim">{subtitle}</span>}
          </div>
          <span className="ml-auto" />
          {action}
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-lift text-ink active:bg-lift-strong"><X size={26} strokeWidth={2.3} aria-hidden /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** On/off switch (green when on unless told otherwise) */
export function Switch({ on, onChange, label, color = 'var(--color-good)', disabled }:
  { on: boolean; onChange: (v: boolean) => void; label: string; color?: string; disabled?: boolean }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className="flex h-9 w-[60px] shrink-0 rounded-full p-1 transition-colors disabled:opacity-40"
      style={{ background: on ? color : 'var(--color-lift-strong)', justifyContent: on ? 'flex-end' : 'flex-start' }}>
      <span className="h-7 w-7 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,.3)]" />
    </button>
  )
}
