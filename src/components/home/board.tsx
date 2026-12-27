import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { FIT_QUERY } from '../../lib/useFit'

// The Home and Calendar pages are drawn on one 1500 × 1000 board (the Slate's own size).
// Other wide screens get the same board, scaled to fit. Phones and small windows get
// a scrolling layout instead (.phone in look.css).
export const BOARD = { w: 1500, h: 1000 }

export interface Fit { fit: boolean; k: number; x: number; y: number }

function measure(): Fit {
  const w = window.innerWidth, h = window.innerHeight
  const k = Math.min(w / BOARD.w, h / BOARD.h)
  return { fit: window.matchMedia(FIT_QUERY).matches, k, x: (w - BOARD.w * k) / 2, y: (h - BOARD.h * k) / 2 }
}

export function useBoardFit(): Fit {
  const [f, setF] = useState(measure)
  useEffect(() => {
    const on = () => setF((was) => { const n = measure(); return n.fit === was.fit && n.k === was.k && n.x === was.x && n.y === was.y ? was : n })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return f
}

/** No transform at all at the Slate's own size, so text and pictures stay pixel-sharp */
export const boardStyle = (f: Fit) =>
  Math.abs(f.k - 1) < 0.004 && Math.abs(f.x) < 3 && Math.abs(f.y) < 3 ? undefined : { transform: `translate(${f.x}px, ${f.y}px) scale(${f.k})` }

/** The windows that open over the board */
export type Win =
  | { kind: 'weather'; day: number; tab?: 'radar' | 'tides' }
  | { kind: 'music' }
  | { kind: 'lists' }
  | { kind: 'camera'; id: string }

interface BoardState { fit: boolean; page: 0 | 1; goTo: (p: 0 | 1) => void; win: Win | null; open: (w: Win) => void; close: () => void }
const Ctx = createContext<BoardState | null>(null)

export function BoardProvider({ fit, page, goTo, first = null, children }: { fit: boolean; page: 0 | 1; goTo: (p: 0 | 1) => void; first?: Win | null; children: ReactNode }) {
  const [win, setWin] = useState<Win | null>(first)
  const close = useCallback(() => setWin(null), [])
  useEffect(() => {
    if (!win) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[data-sheet]')) close() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [win, close])
  const value = useMemo<BoardState>(() => ({ fit, page, goTo, win, open: setWin, close }), [fit, page, goTo, win, close])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** Outside the two pages (the Tesla page shows the same car tile) there is no board to page or open windows on */
const NO_BOARD: BoardState = { fit: true, page: 0, goTo: () => {}, win: null, open: () => {}, close: () => {} }
export function useBoard(): BoardState {
  return useContext(Ctx) ?? NO_BOARD
}
