import { useState } from 'react'
import { Check, LoaderCircle, Plus, Shuffle, X } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { PresetListSheet, PresetSheet } from '../sonos/SavedPresets'
import { Art, QueueSheet, Transport, presetLine, useSonos, shortNames } from '../sonos/SonosParts'
import { isIdle, useSpeakers } from '../sonos/useSpeakers'
import type { SonosFavorite, SonosPreset } from '../../types'
import { useAlbumColors } from './MusicStrip'
import { VolumeBar } from './VolumeBar'

// Speakers and music. Left: what's playing, the volume of the whole group, and every speaker:
// tap one to add it to the music or drop it, any time, without stopping the song. Right: the
// quick-play buttons and the Sonos Favorites, which play on the speakers picked on the left.

const COVERS = [['#1d5a66', '#0e2a3a'], ['#7a8fe0', '#c9b3ea'], ['#5b1f33', '#b0563f'], ['#c2372f', '#f0a04b'], ['#f7c873', '#ee8f6a'], ['#2f7d5c', '#a8d08d']]
/** A favorite without a picture gets a color of its own and its first letter */
function Cover({ f, i }: { f: SonosFavorite; i: number }) {
  const [a, b] = COVERS[i % COVERS.length]
  return f.art ? <img src={f.art} alt="" loading="lazy" /> : <span className="made" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}>{f.name.trim()[0]?.toUpperCase()}</span>
}

export function MusicWindow({ onClose }: { onClose: () => void }) {
  const { data } = useHome()
  const s = useSonos(), spk = useSpeakers()
  const p = data?.sonos ?? null
  const colors = useAlbumColors(p)
  const [sheet, setSheet] = useState<'queue' | 'edit' | 'save' | null>(null)
  const [rename, setRename] = useState<SonosPreset | null>(null)
  const [starting, setStarting] = useState<string | null>(null)
  if (!data || !p) return null

  const idle = isIdle(p), room = data.sonos?.groupChips ?? [], presets = p.presets ?? [], favorites = p.favorites ?? []
  const together = [...spk.crew, ...spk.joining]
  const nameOf = (id: string) => spk.all.find((x) => x.id === id)?.name ?? id
  const where = !together.length ? 'no speaker yet' : together.length === spk.all.length && spk.all.length > 2 ? 'everywhere' : together.length > 2 ? `${together.length} speakers` : together.map(nameOf).join(' + ')
  const run = async (key: string, fn: () => Promise<unknown>) => { setStarting(key); await fn(); setStarting(null) }

  return (
    <div className="scrim" onClick={onClose}>
      <div className="ww mw" role="dialog" aria-modal aria-label="Speakers and music" style={colors} onClick={(e) => e.stopPropagation()}>
        <div className={p.playing ? 'mwash playing' : 'mwash'} />
        <div className="mleft">
          <div className="mnow">
            <Art url={p.artUrl} className="mart" />
            <div className="mtext">
              <div className="g msong">{p.title}</div>
              <div className="mby">{idle ? <span className="dim">Pick something on the right</span> : <><span>{p.subtitle}</span>{p.from && <span className="dim">From {p.from}</span>}</>}</div>
              <Transport p={p} big onQueue={() => setSheet('queue')} />
            </div>
          </div>
          <VolumeBar s={spk} id="group" name="Volume" height={70} font={36} icon />
          <div className="mhead2">
            <div className="g">Speakers</div>
            <div className="segs">
              {room.filter((c) => c.speakerIds.length).map((c) => {
                const on = c.speakerIds.length === together.length && c.speakerIds.every((id) => together.includes(id))
                return <button key={c.label} type="button" className={on ? 'seg setb on' : 'seg setb'} aria-pressed={on} onClick={() => { if (!on) spk.group(c.speakerIds.filter((id) => spk.all.find((x) => x.id === id)?.available)) }}>{c.label}</button>
              })}
            </div>
          </div>
          <div className="mspk">
            {spk.all.map((x) => {
              const on = spk.crew.includes(x.id), join = spk.joining.includes(x.id)
              const sub = !x.available ? 'Not reachable right now' : on ? (idle ? 'Ready' : p.playing ? 'Playing' : 'Paused') : join ? 'Joining the music' : x.state === 'playing' ? 'Playing something else' : x.room && x.room !== x.name ? x.room : 'Off'
              return (
                <div key={x.id} className={`spk${on ? ' on' : join ? ' join' : ''}${x.available ? '' : ' gone'}`}>
                  <button type="button" className="sp" aria-pressed={on || join} disabled={!x.available} onClick={() => spk.tap(x.id)}
                    aria-label={`${x.name}${on ? ', in the group. Tap to drop it from the music' : join ? ', joining. Tap to call it off' : '. Tap to add it to the music'}`}>
                    <span className="ck"><Check size={20} strokeWidth={3.2} aria-hidden /></span>
                    <span className="nm2"><b>{x.name}</b><span className="w">{sub}</span></span>
                    {!on && !join && x.available && <span className="addp"><Plus size={20} strokeWidth={2.6} aria-hidden />Add</span>}
                  </button>
                  {on && <VolumeBar s={spk} id={x.id} name={`${x.name} volume`} width={236} height={54} font={24} />}
                </div>
              )
            })}
          </div>
        </div>

        <div className="mright">
          <div className="mushead">
            <div className="g">Quick play</div>
            <button type="button" className="pill medit" aria-label="Rename or delete quick-play buttons" onClick={() => setSheet('edit')}>Edit</button>
            <button type="button" className="rb" aria-label="Close" onClick={onClose}><X size={26} strokeWidth={2.3} aria-hidden /></button>
          </div>
          <div className="mscroll">
            <div className="qps">
              {presets.map((pr) => {
                const on = p.from === pr.name && !idle, busy = starting === pr.id
                return (
                  <button key={pr.id} type="button" className={on ? 'qp on' : 'qp'} aria-pressed={on} disabled={!pr.available || !!starting} title={pr.reason} onClick={() => void run(pr.id, () => s.preset(pr.id))} aria-label={`Play ${pr.name}, ${presetLine(pr)}`}>
                    <b>{pr.name}</b><span className="w">{busy ? 'Starting…' : presetLine(pr)}</span>
                    {busy ? <span className="shf"><LoaderCircle size={19} className="spin" aria-hidden /></span> : pr.shuffle && <span className="shf"><Shuffle size={19} strokeWidth={2.2} aria-hidden /></span>}
                  </button>
                )
              })}
              {!presets.length && <p className="dim none2">No quick-play buttons yet</p>}
            </div>
            <div className="mfavh dim"><b>Sonos Favorites</b><span>Plays on {shortNames(where)}</span></div>
            <div className="favs">
              {favorites.map((f, i) => {
                const on = p.from === f.name && !idle
                return (
                  <button key={f.id} type="button" className={on ? 'fav on' : 'fav'} disabled={!together.length || !!starting} aria-label={`Play ${f.name} on ${where}`} onClick={() => void run(f.id, () => s.play(f.id, together))}>
                    <span className="pic"><Cover f={f} i={i} />{starting === f.id && <span className="load"><LoaderCircle size={34} className="spin" aria-hidden /></span>}</span><b>{f.name}</b>
                  </button>
                )
              })}
              <button type="button" className="fav new" disabled={!together.length || !favorites.length} aria-label="Save these speakers and their volumes as a quick-play button" onClick={() => setSheet('save')}><span className="pic"><Plus size={44} strokeWidth={2} aria-hidden /></span><b>Save as Quick play</b></button>
            </div>
            {!favorites.length && <p className="dim none2">Favorites come from the Sonos app: open a playlist, then add it to Sonos Favorites</p>}
          </div>
        </div>
      </div>
      {sheet === 'queue' && <QueueSheet onClose={() => setSheet(null)} />}
      {sheet === 'edit' && <PresetListSheet presets={presets} onRename={(x) => { setSheet(null); setRename(x) }} onClose={() => setSheet(null)} />}
      {sheet === 'save' && <PresetSheet favorites={favorites} onClose={() => setSheet(null)}
        mode={{ kind: 'new', shuffle: !!p.shuffle, favoriteId: favorites.find((f) => f.name === p.from)?.id ?? favorites.find((f) => f.name === presets.find((x) => x.name === p.from)?.favorite)?.id ?? null, speakers: spk.all.filter((x) => together.includes(x.id)).map((x) => ({ ...x, volumePct: spk.loud(x.id) })) }} />}
      {rename && <PresetSheet mode={{ kind: 'rename', preset: rename }} favorites={favorites} onClose={() => setRename(null)} />}
    </div>
  )
}
