import { useEffect, useRef, useState } from 'react'
import type React from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { LoaderCircle, RotateCcw, X } from 'lucide-react'
import { useLiveStream } from './useLiveStream'
import { BatteryTag } from './Snapshot'
import type { Camera } from '../../types'
import { IDLE_EVENT } from '../IdleOverlay'

/**
 * Live view pop-up. Closes with the ×, a swipe down on the top bar, the dimmed
 * edge or Escape. The camera only streams while this is open — closing
 * it ends the stream (battery camera). Switching cameras ends one stream and
 * starts the other. If the screen goes to the background the stream ends and
 * the pop-up closes.
 */
export function CameraSheet({ cameras, startId, onClose }:
  { cameras: Camera[]; startId: string; onClose: () => void }) {
  const [id, setId] = useState(startId)
  const [attempt, setAttempt] = useState(0)
  const { videoRef, phase, error } = useLiveStream(id, attempt)
  // One quiet retry before showing an error (a waking camera sometimes misses the first try)
  const retried = useRef(false)
  useEffect(() => { retried.current = false }, [id])
  const showError = phase === 'error' && retried.current
  useEffect(() => {
    if (phase === 'error' && !retried.current) { retried.current = true; setAttempt((n) => n + 1) }
  }, [phase])
  const [secs, setSecs] = useState(0)
  const [drag, setDrag] = useState(0)
  const startY = useRef<number | null>(null)
  const cam = cameras.find((c) => c.id === id) ?? cameras[0]

  useEffect(() => {
    setSecs(0)
    if (phase !== 'live') return
    const t = setInterval(() => setSecs((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [phase, id, attempt])
  // Battery: leaving the screen (tablet asleep, other app) ends live view
  useEffect(() => {
    const hide = () => { if (document.hidden) onClose() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener(IDLE_EVENT, onClose) // the idle screensaver came on
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener(IDLE_EVENT, onClose) }
  }, [onClose])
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
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`

  return createPortal(
    <div data-sheet className="sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-scrim fit:items-center fit:p-6" onClick={(e) => { e.stopPropagation(); onClose() }}>
      <div role="dialog" aria-modal aria-label={`${cam.name} live view`}
        className="sheet-up flex h-full w-full max-w-[1400px] flex-col overflow-hidden bg-surface text-ink shadow-[0_30px_90px_rgba(0,0,0,.35)] fit:rounded-[34px]"
        style={{ transform: drag ? `translateY(${drag}px)` : undefined, transition: drag ? 'none' : 'transform 0.2s ease-out' }}
        onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 cursor-grab touch-none items-center gap-4 px-5 py-4 md:px-6" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <h2 className="font-display text-[24px] font-semibold md:text-[30px]">{cam.name}</h2>
          {phase === 'live'
            ? <span className="flex items-center gap-2 text-[17px] font-semibold"><span className="h-3 w-3 animate-pulse rounded-full bg-red" />Live <span className="font-medium text-ink-dim tabular-nums">{clock}</span></span>
            : <span className="truncate text-[17px] text-ink-dim">{phase === 'connecting' ? 'Waking the camera…' : phase === 'ended' ? 'Live view ended' : 'Not connected'}</span>}
          <span className="ml-auto" />
          <BatteryTag pct={cam.battery} solar={cam.solar} />
          <button type="button" onClick={onClose} aria-label="Close live view" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-lift active:bg-lift-strong"><X size={26} strokeWidth={2.3} aria-hidden /></button>
        </div>

        <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
          <div className="relative aspect-video max-h-full w-full max-w-full overflow-hidden" style={{ maxWidth: 'calc((100vh - 210px) * 16 / 9)' }}>
            {cam.snapshotUrl && phase !== 'live' && (
              <img src={cam.snapshotUrl} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ filter: 'blur(6px) brightness(.45)' }} />
            )}
            <video ref={videoRef} autoPlay muted playsInline className="absolute inset-0 h-full w-full bg-black object-contain"
              style={{ opacity: phase === 'live' ? 1 : 0, transition: 'opacity .3s' }} />
            {(phase === 'connecting' || (phase === 'error' && !showError)) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white">
                <LoaderCircle size={40} className="animate-spin" aria-hidden />
                <span className="text-[24px] font-semibold">Starting live view</span>
                <span className="text-[17px] opacity-80">Battery cameras take a few seconds to wake</span>
              </div>
            )}
            {(showError || phase === 'ended') && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center text-[20px] text-white">
                <span className="max-w-[46ch]">{error ?? 'Live view ended to save the camera’s battery.'}</span>
                <button type="button" onClick={() => { retried.current = false; setAttempt((n) => n + 1) }} className="flex h-14 items-center gap-2.5 rounded-full bg-white px-6 text-[17px] font-semibold text-[#15212b]">
                  <RotateCcw size={20} aria-hidden />{phase === 'ended' ? 'Watch again' : 'Try again'}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3 px-5 py-4 md:px-6">
          {cameras.map((c) => <button key={c.id} type="button" aria-pressed={c.id === cam.id} onClick={() => setId(c.id)} className={`h-14 rounded-full px-6 text-[17px] font-semibold ${c.id === cam.id ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`}>{c.name}</button>)}
          <Link to="/cameras" onClick={onClose} className="ml-auto flex h-14 items-center rounded-full px-5 text-[17px] font-semibold text-ink-dim active:bg-lift">All cameras</Link>
        </div>
      </div>
    </div>,
    document.body,
  )
}
