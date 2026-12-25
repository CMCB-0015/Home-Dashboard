import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { tint } from '../vacuum/FloorPlan'

/**
 * A pop-up over the dashboard (1.35.0): the TVs, bedroom fan and range windows. The same
 * frame as Sheet, with room for its own header. × or a tap outside closes it; so does Escape.
 */
export function Popup({ label, header, width, onClose, children }:
  { label: string; header: ReactNode; width: number; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  return createPortal(
    <div data-sheet className="sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-scrim fit:items-center" onClick={(e) => { e.stopPropagation(); onClose() }}>
      <section role="dialog" aria-modal aria-label={label} onClick={(e) => e.stopPropagation()}
        className="sheet-up flex max-h-[94vh] w-full flex-col gap-6 overflow-y-auto rounded-t-[30px] bg-surface p-5 pb-8 text-ink shadow-[0_30px_90px_rgba(0,0,0,.35)] [scrollbar-width:none] md:p-7 fit:rounded-[34px]"
        style={{ maxWidth: width }}>
        <div className="flex items-center gap-4">
          {header}
          <button onClick={onClose} aria-label="Close" className="ml-auto flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-lift active:bg-lift-strong"><X size={26} strokeWidth={2.3} aria-hidden /></button>
        </div>
        {children}
      </section>
    </div>,
    document.body,
  )
}

/** Pop-up header: an icon in a circle, the name, and where it is */
export function PopupTitle({ icon, title, sub }: { icon: ReactNode; title: string; sub?: string }) {
  return (
    <>
      <span className="flex h-15 w-15 shrink-0 items-center justify-center rounded-full bg-lift">{icon}</span>
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="font-display text-[26px] font-semibold leading-tight tracking-tight fit:text-[30px]">{title}</h2>
        {sub && <span className="text-[17px] text-ink-dim">{sub}</span>}
      </div>
    </>
  )
}

/** A square-ish button with its picture over its name. `color` = lit in that color */
export function IconButton({ label, aria, disabled, pressed, color, onClick, children }:
  { label: string; aria: string; disabled?: boolean; pressed?: boolean; color?: string | null; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={aria} aria-pressed={pressed}
      className="flex h-[76px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[22px] bg-lift text-[17px] font-semibold active:bg-lift-strong disabled:opacity-40"
      style={color ? { background: tint(color, 0.18), color } : undefined}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
      <span className="whitespace-nowrap leading-none">{label}</span>
    </button>
  )
}
