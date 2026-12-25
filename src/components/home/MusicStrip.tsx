import { useState } from 'react'
import { LoaderCircle, Music, Play, Shuffle } from 'lucide-react'
import { sideColor, useArtColor } from '../../lib/artColor'
import { useHome } from '../../lib/useHome'
import { Sheet } from '../Sheet'
import { Art, QueueSheet, SONOS_HEX, Transport, presetLine, useSonos } from '../sonos/SonosParts'
import { isIdle, useSpeakers } from '../sonos/useSpeakers'
import type { SonosState } from '../../types'
import { useBoard } from './board'
import { VolumeBar } from './VolumeBar'

/** The album's own color, and a second tone to go with it, as CSS variables */
export function useAlbumColors(p: SonosState | null) {
  const art = useArtColor(p?.artUrl ?? null), acc = art ?? SONOS_HEX
  return { '--acc': acc, '--accb': sideColor(acc) }
}

/** Each button is a playlist with its own speakers and volumes */
export function QuickPlaySheet({ p, onMore, onClose }: { p: SonosState; onMore?: () => void; onClose: () => void }) {
  const s = useSonos()
  const [starting, setStarting] = useState<string | null>(null)
  const presets = p.presets ?? []
  return (
    <Sheet title="Quick play" subtitle="Each one has its own speakers and volume" wide={false} onClose={onClose} icon={<Music size={30} aria-hidden />} color="var(--color-sonos)">
      <div className="flex flex-col gap-2.5">
        {presets.map((pr) => {
          const on = p.from === pr.name && !isIdle(p), busy = starting === pr.id
          return (
            <button key={pr.id} type="button" aria-pressed={on} disabled={!pr.available || !!starting} onClick={async () => { setStarting(pr.id); await s.preset(pr.id); setStarting(null); onClose() }}
              className={`flex min-h-[72px] items-center gap-4 rounded-[22px] px-5 text-left disabled:opacity-60 ${on ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`}>
              {busy ? <LoaderCircle size={22} className="shrink-0 animate-spin" aria-hidden /> : <Play size={22} fill="currentColor" className="shrink-0" aria-hidden />}
              <span className="min-w-0"><span className="block truncate text-[20px] font-semibold">{pr.name}</span><span className={`block truncate text-[17px] ${on ? 'opacity-80' : 'text-ink-dim'}`}>{busy ? 'Starting…' : presetLine(pr)}</span></span>
              {pr.shuffle && <Shuffle size={20} className="ml-auto shrink-0" aria-label="Shuffled" />}
            </button>
          )
        })}
        {!presets.length && <p className="text-[17px] text-ink-dim">No quick-play buttons yet. Save one from Speakers and music.</p>}
      </div>
      {onMore && <button type="button" onClick={onMore} className="h-[60px] rounded-full bg-lift text-[17px] font-semibold active:bg-lift-strong">Speakers and music</button>}
    </Sheet>
  )
}

// What's playing, along the bottom of the Home page. The picture, the song or the volume's
// number opens Speakers and music.
export function MusicStrip() {
  const { data } = useHome()
  const { open, fit } = useBoard()
  const spk = useSpeakers()
  const [sheet, setSheet] = useState<'queue' | 'quick' | null>(null)
  const p = data?.sonos ?? null
  const colors = useAlbumColors(p)
  if (!data) return null
  if (!p) return <section className="tile t-son" aria-label="Music"><div className="song" style={{ width: 'auto', marginLeft: 28 }}><span className="g">Sonos isn’t connected yet</span><span className="dim">Its speakers show up here by themselves</span></div></section>
  const idle = isIdle(p), more = () => open({ kind: 'music' })
  return (
    <section className={`tile t-son${p.playing ? ' playing' : ''}`} style={colors} aria-label="Music">
      <div className="wash" />
      <button type="button" className="cover" aria-label="Speakers and music" onClick={more}><Art url={p.artUrl} /></button>
      <button type="button" className="song" aria-label={`${idle ? 'Nothing playing' : `${p.title}, ${p.subtitle}`}. Speakers and music`} onClick={more}>
        <span className="g">{p.title}</span><span className="dim">{idle ? 'Pick a Quick play' : p.subtitle}</span>
      </button>
      <Transport p={p} onQueue={() => setSheet('queue')} />
      <VolumeBar s={spk} id="group" name="Volume" width={fit ? 168 : undefined} height={52} font={24} icon onTap={more} />
      <button type="button" className="pill quickp" onClick={() => setSheet('quick')}>Quick play</button>
      {sheet === 'queue' && <QueueSheet onClose={() => setSheet(null)} />}
      {sheet === 'quick' && <QuickPlaySheet p={p} onClose={() => setSheet(null)} onMore={() => { setSheet(null); more() }} />}
    </section>
  )
}
