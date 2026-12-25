import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useHome } from '../lib/useHome'

/** A short message at the bottom of the screen when a button press didn't go through. */
export function Notice() {
  const { notice, clearNotice } = useHome()
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(clearNotice, 6000)
    return () => clearTimeout(t)
  }, [notice, clearNotice])
  if (!notice) return null
  return createPortal(
    <div role="status" className="pointer-events-none fixed inset-x-3 bottom-5 z-[70] flex justify-center">
      <div className="pointer-events-auto flex min-h-16 max-w-[640px] items-center gap-4 rounded-[32px] bg-ink py-2 pl-7 pr-2 text-[17px] font-medium text-on-ink shadow-[0_14px_44px_rgba(0,0,0,.35)]">
        <span className="h-3 w-3 shrink-0 rounded-full bg-critical" aria-hidden />
        <span className="flex-1 leading-snug">{notice}</span>
        <button type="button" onClick={clearNotice} aria-label="Dismiss" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full active:bg-on-ink/15"><X size={22} strokeWidth={2.4} aria-hidden /></button>
      </div>
    </div>,
    document.body,
  )
}
