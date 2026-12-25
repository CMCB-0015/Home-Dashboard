import { useEffect, useRef, useState, type ReactNode } from 'react'
import type React from 'react'
import { createPortal } from 'react-dom'
import { ExternalLink, Loader2, X } from 'lucide-react'

/**
 * Another of Connor's apps (Twilight, The Brief) shown in a pop-up over the
 * dashboard, so the tablet never leaves full screen for a browser tab.
 * Close with the X, by swiping the top bar down, by tapping the dimmed edge
 * or with Escape; the Home page is right where it was underneath.
 *
 * The apps allow being shown inside Panel (their Content-Security-Policy
 * frame-ancestors lists http://192.168.86.207:8099). If one ever refuses, the
 * small open-in-browser button is the way out.
 */
export function AppSheet({ url, title, subtitle, icon, background = 'var(--color-surface)', onClose }:
  { url: string; title: string; subtitle?: string; icon?: ReactNode; background?: string; onClose: () => void }) {
  const [loaded, setLoaded] = useState(false)
  const [drag, setDrag] = useState(0)
  const startY = useRef<number | null>(null)

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return
    startY.current = e.clientY
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => { if (startY.current !== null) setDrag(Math.max(0, e.clientY - startY.current)) }
  const up = () => {
    if (startY.current === null) return
    startY.current = null
    if (drag > 90) onClose()
    else setDrag(0)
  }

  const round = 'flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-lift active:bg-lift-strong'
  return createPortal(
    <div data-sheet className="sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-scrim fit:px-7 fit:pt-6" onClick={(e) => { e.stopPropagation(); onClose() }}>
      <div role="dialog" aria-modal aria-label={title}
        className="sheet-up flex h-full w-full max-w-[1444px] flex-col overflow-hidden bg-surface text-ink shadow-[0_-10px_70px_rgba(0,0,0,.35)] fit:rounded-t-[34px]"
        style={{ transform: drag ? `translateY(${drag}px)` : undefined, transition: drag ? 'none' : 'transform 0.2s ease-out' }}
        onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 cursor-grab touch-none items-center gap-3 p-3 pl-5 fit:pl-7" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {icon}
          <h2 className="shrink-0 font-display text-[24px] font-semibold tracking-tight">{title}</h2>
          {subtitle && <span className="truncate pl-2 text-[17px] text-ink-dim">{subtitle}</span>}
          <a href={url} target="_blank" rel="noreferrer" aria-label={`Open ${title} in the browser`} className={`${round} ml-auto text-ink-dim`}><ExternalLink size={22} strokeWidth={2.1} aria-hidden /></a>
          <button type="button" onClick={onClose} aria-label={`Close ${title}`} className={round}><X size={26} strokeWidth={2.3} aria-hidden /></button>
        </div>
        <div className="relative min-h-0 flex-1" style={{ background }}>
          {!loaded && (
            <div className="absolute inset-0 flex items-center justify-center gap-3 text-[20px]" style={{ color: background.startsWith('#') ? '#c9d3e4' : 'var(--color-ink-dim)' }}>
              <Loader2 size={24} className="animate-spin" aria-hidden />Loading {title}…
            </div>
          )}
          <iframe src={url} title={title} onLoad={() => setLoaded(true)}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
            className="absolute inset-0 h-full w-full border-0" style={{ opacity: loaded ? 1 : 0, transition: 'opacity 0.2s' }} />
        </div>
      </div>
    </div>,
    document.body,
  )
}
