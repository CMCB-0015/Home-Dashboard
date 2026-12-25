import { Component, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import type { Category } from '../../types'

/** A tile's name with the same small chevron everywhere: opens that tile's page */
export function Go({ to, label, children }: { to: string; label?: string; children: ReactNode }) {
  return <Link to={to} className="go" aria-label={label}>{children}<ChevronRight size={20} strokeWidth={2.4} aria-hidden /></Link>
}

/** A tile whose device isn't connected, or isn't answering */
export function Quiet({ title, line }: { title: string; line: string }) {
  return <div className="quiet"><span className="g">{title}</span><span className="dim">{line}</span></div>
}

/**
 * Why there's nothing real to show for a device right now, or null when there is. The server
 * fills in sample values for anything it can't reach; those must never look like the house.
 */
export function useMissing(cat: Category): string | null {
  const { data, live } = useHome()
  if (!data || !live || data.homeAssistant === 'not-configured') return null
  const src = data.sources?.[cat]
  if (src === 'live' || src === undefined) return null
  return cat !== 'irrigation' && data.homeAssistant === 'connecting' ? 'Can’t reach Home Assistant right now' : 'Not connected yet'
}

/** If something in here breaks, only this part goes quiet; it tries again by itself */
export class Safe extends Component<{ children: ReactNode; instead: (retry: () => void) => ReactNode }, { broken: boolean }> {
  state = { broken: false }
  timer = 0
  static getDerivedStateFromError() { return { broken: true } }
  componentDidCatch(e: unknown) {
    console.error('[panel] a part of the screen stopped', e)
    this.timer = window.setTimeout(this.retry, 20_000)
  }
  componentWillUnmount() { clearTimeout(this.timer) }
  retry = () => { clearTimeout(this.timer); this.setState({ broken: false }) }
  render() { return this.state.broken ? this.props.instead(this.retry) : this.props.children }
}

/** A tile that can't take the others down with it */
export function SafeTile({ tile, title, children }: { tile: string; title: string; children: ReactNode }) {
  return (
    <Safe instead={(retry) => (
      <section className={`tile ${tile} missing`} aria-label={title}>
        <button type="button" className="wxall" aria-label={`${title}. Try again`} onClick={retry} />
        <div className="tt"><span className="go">{title}</span></div>
        <Quiet title="This tile stopped" line="Tap to try again" />
      </section>
    )}>{children}</Safe>
  )
}

/** A tile while its device is connected; its name and the reason while it isn't */
export function Connected({ cat, tile, title, to, children }: { cat: Category; tile: string; title: string; to?: string; children: ReactNode }) {
  const missing = useMissing(cat)
  if (!missing) return <SafeTile tile={tile} title={title}>{children}</SafeTile>
  return (
    <section className={`tile ${tile} missing`} aria-label={title}>
      <div className="tt">{to ? <Go to={to}>{title}</Go> : <span className="go">{title}</span>}</div>
      <Quiet title={missing} line="It comes back here by itself" />
    </section>
  )
}
