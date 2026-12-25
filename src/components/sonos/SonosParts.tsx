import { useEffect, useState } from 'react'
import { ListMusic, LoaderCircle, Music, Pause, Play, Shuffle, SkipBack, SkipForward, Volume2 } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { Sheet } from '../Sheet'
import type { QueueItem, SonosPreset, SonosState } from '../../types'

/** Sonos pink as a hex value, for the color math (the album's own color takes over when there's art) */
export const SONOS_HEX = '#e0a1c8'

/** Sonos commands, with the screen updated right away. */
export function useSonos() {
  const { update, send } = useHome()
  const patch = (fn: (s: SonosState) => SonosState) => update((st) => (st.sonos ? { ...st, sonos: fn(st.sonos) } : st))
  return {
    togglePlay: (p: SonosState) => { patch((s) => ({ ...s, playing: !s.playing })); return send('sonos/command', { command: p.playing ? 'pause' : 'play' }) },
    next: () => send('sonos/command', { command: 'next' }),
    previous: () => send('sonos/command', { command: 'previous' }),
    shuffle: (on: boolean) => { patch((s) => ({ ...s, shuffle: on })); return send('sonos/command', { command: 'shuffle', value: on }) },
    preset: (id: string) => send('sonos/preset', { id }),
    play: (favoriteId: string, speakerIds: string[], shuffle?: boolean) => send('sonos/play', { favoriteId, speakerIds, shuffle }),
  }
}

/** Shuffle, previous, play or pause, next, up next (styled by look.css) */
export function Transport({ p, big = false, onQueue }: { p: SonosState; big?: boolean; onQueue: () => void }) {
  const s = useSonos()
  const n = big ? 25 : 22
  return (
    <div className={big ? 'transport large' : 'transport'}>
      <button type="button" className={p.shuffle ? 'ib on' : 'ib'} aria-pressed={!!p.shuffle} aria-label="Shuffle" onClick={() => void s.shuffle(!p.shuffle)}><Shuffle size={n} strokeWidth={2.1} aria-hidden /></button>
      <button type="button" className="ib" aria-label="Previous" onClick={() => void s.previous()}><SkipBack size={n} strokeWidth={2} fill="currentColor" aria-hidden /></button>
      <button type="button" className="ib play" aria-label={p.playing ? 'Pause' : 'Play'} onClick={() => void s.togglePlay(p)}>{p.playing ? <Pause size={big ? 30 : 25} strokeWidth={2} fill="currentColor" aria-hidden /> : <Play size={big ? 30 : 25} strokeWidth={2} fill="currentColor" aria-hidden />}</button>
      <button type="button" className="ib" aria-label="Next" onClick={() => void s.next()}><SkipForward size={n} strokeWidth={2} fill="currentColor" aria-hidden /></button>
      <button type="button" className="ib" aria-label="Up next" onClick={onQueue}><ListMusic size={n + 2} strokeWidth={2.1} aria-hidden /></button>
    </div>
  )
}

/** The queue of what's playing. Tapping a song jumps to it. */
export function QueueSheet({ onClose }: { onClose: () => void }) {
  const { send, data } = useHome()
  const [q, setQ] = useState<{ from: string | null; items: QueueItem[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const key = `${data?.sonos?.id}-${data?.sonos?.title}`
  useEffect(() => {
    let cancelled = false
    fetch('/api/sonos/queue')
      .then(async (r) => { const b = await r.json(); if (!r.ok) throw new Error(b.error ?? 'Couldn’t read the queue'); return b })
      .then((b) => { if (!cancelled) { setQ(b); setError(null) } })
      .catch((e) => { if (!cancelled) setError(e instanceof Error && !/fetch/i.test(e.message) ? e.message : 'The queue shows when the dashboard is connected') })
    return () => { cancelled = true }
  }, [key])
  return (
    <Sheet title="Up next" subtitle={[q?.from ? `From ${q.from}` : null, data?.sonos?.shuffle ? 'shuffled' : null].filter(Boolean).join(', ') || 'Tap a song to jump to it'} wide={false} onClose={onClose} icon={<ListMusic size={30} aria-hidden />} color="var(--color-sonos)">
      <div className="-mx-1 flex max-h-[60vh] flex-col gap-2 overflow-y-auto px-1 [scrollbar-width:none]">
        {error && <p className="py-2 text-[17px] text-ink-dim">{error}</p>}
        {!error && !q && <p className="flex items-center gap-2 py-2 text-[17px] text-ink-dim"><LoaderCircle size={20} className="animate-spin" aria-hidden />Loading</p>}
        {q && !q.items.length && <p className="py-2 text-[17px] text-ink-dim">The queue is empty.</p>}
        {q?.items.map((t) => (
          <button key={t.position} type="button" disabled={t.current} onClick={() => { void send('sonos/queue-jump', { position: t.position }); onClose() }}
            className={`flex min-h-[64px] w-full shrink-0 items-center gap-4 rounded-[22px] px-5 text-left ${t.current ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`}>
            {t.current ? <Volume2 size={22} className="shrink-0" aria-label="Playing now" /> : <span className="w-[22px] shrink-0 text-[17px] text-ink-dim">{t.position + 1}</span>}
            <span className="min-w-0"><span className="block truncate text-[20px] font-semibold">{t.title || 'Untitled'}</span><span className={`block truncate text-[17px] ${t.current ? 'opacity-80' : 'text-ink-dim'}`}>{t.artist}</span></span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}

export function Art({ url, className = '' }: { url: string | null; className?: string }) {
  return url ? <img src={url} alt="" className={`art ${className}`} /> : <span className={`art none ${className}`}><Music size="42%" strokeWidth={1.8} aria-hidden /></span>
}

/** "Patio 1 + Patio 2" → "Patio 1 + 2" */
export const shortNames = (where: string) => where.split(' + ').map((n, i, all) => { const [a, ...rest] = n.split(' '); return i && rest.length && all[i - 1].startsWith(`${a} `) ? rest.join(' ') : n }).join(' + ')

/** "Patio 1 + 2, 30" */
export const presetLine = (pr: SonosPreset) => (pr.available ? `${shortNames(pr.where.replace(' · Shuffle', ''))}, ${pr.volume.replace('Vol ', '')}` : pr.reason ?? 'Not set up')
