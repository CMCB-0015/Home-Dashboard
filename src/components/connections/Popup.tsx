import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

/**
 * A centered pop-up over the dashboard (1.35.0): the TVs and bedroom fan windows opened
 * from the Connections menu. × or a tap outside closes it; so does Escape.
 */
export function Popup({ label, header, width, onClose, children }:
  { label: string; header: ReactNode; width: number; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  return createPortal(
    <div className="sheet-backdrop fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[rgba(6,9,12,0.66)] px-3 py-6 md:py-16" onClick={onClose}>
      <section role="dialog" aria-modal aria-label={label} onClick={(e) => e.stopPropagation()}
        className="flex w-full flex-col gap-[18px] rounded-[22px] border border-edge bg-surface px-5 pb-6 pt-5 shadow-[0_30px_80px_rgba(0,0,0,0.55)] md:px-[26px]"
        style={{ maxWidth: width }}>
        <div className="flex items-center justify-between gap-3">
          {header}
          <button onClick={onClose} aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-edge bg-surface-raised text-ink hover:bg-[#232c35]">
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>,
    document.body,
  )
}
