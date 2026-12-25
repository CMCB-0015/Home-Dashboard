import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { BoardProvider, boardStyle, useBoardFit } from '../components/home/board'
import { Header } from '../components/home/Header'
import { Safe } from '../components/home/bits'
import { Windows } from '../components/home/Windows'
import { HomePage } from './HomePage'
import { SpeakersProvider } from '../components/sonos/useSpeakers'
import { PlannerPage } from './PlannerPage'

// The two pages, Home and Calendar. Native horizontal scrolling with snap, so a finger
// swipe just works; the tabs in the header and the arrow keys switch pages too.
export function Pager() {
  const ref = useRef<HTMLDivElement>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const f = useBoardFit()
  const [page, setPage] = useState<0 | 1>(location.hash === '#plan' ? 1 : 0)
  const shown = useRef(page)

  const goTo = useCallback((p: 0 | 1, smooth = true) => {
    const el = ref.current
    if (!el) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: p * el.clientWidth, behavior: smooth && !calm ? 'smooth' : 'auto' })
  }, [])

  // Start on the right page when coming back from a detail screen, or when the layout changes
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { goTo(page, false) }, [f.fit])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onScroll = () => {
      const p = (Math.round(el.scrollLeft / el.clientWidth) === 1 ? 1 : 0) as 0 | 1
      if (p === shown.current) return
      shown.current = p
      setPage(p)
      navigate({ hash: p === 1 ? 'plan' : '' }, { replace: true })
    }
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.defaultPrevented || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.closest('[role=slider], [role=dialog]')) return
      if (e.key === 'ArrowRight') goTo(1)
      if (e.key === 'ArrowLeft') goTo(0)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => { el.removeEventListener('scroll', onScroll); window.removeEventListener('keydown', onKey) }
  }, [goTo, navigate, f.fit])

  const pages = (
    <div ref={ref} className="pager">
      <section aria-label="Home" inert={page !== 0}><HomePage /></section>
      <section aria-label="Calendar" inert={page !== 1}><PlannerPage /></section>
    </div>
  )
  return (
    <BoardProvider fit={f.fit} page={page} goTo={goTo} first={location.pathname === '/sonos' ? { kind: 'music' } : null}>
      <SpeakersProvider>
        {f.fit
          ? <div className="wallscreen"><div className="px A fit" style={boardStyle(f)}>{pages}<Header /><Safe instead={() => null}><Windows /></Safe></div></div>
          : <div className="px A phone"><Header />{pages}<Safe instead={() => null}><Windows /></Safe></div>}
      </SpeakersProvider>
    </BoardProvider>
  )
}
