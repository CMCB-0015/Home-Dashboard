import { useEffect, useState } from 'react'
import { Check, Music, Pencil, Trash2 } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { Sheet } from '../Sheet'
import type { SonosFavorite, SonosPreset, SonosSpeaker } from '../../types'
import { presetLine } from './SonosParts'

/** POST to the dashboard server and return the error message, if any */
async function post(path: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (res.ok) return null
    const err = await res.json().catch(() => ({}))
    return err.error ?? 'That didn’t go through'
  } catch {
    return 'The dashboard isn’t connected, so nothing was saved'
  }
}

type SheetMode =
  | { kind: 'new'; speakers: SonosSpeaker[]; shuffle: boolean; favoriteId: string | null }
  | { kind: 'rename'; preset: SonosPreset }

const btn = 'h-[60px] flex-1 rounded-full text-[17px] font-semibold disabled:opacity-40'

/**
 * "Save as Quick play": the speakers playing together (at their current volumes) + a
 * Sonos Favorite + shuffle become a new button. Also renames saved buttons.
 */
export function PresetSheet({ mode, favorites, onClose }: { mode: SheetMode; favorites: SonosFavorite[]; onClose: () => void }) {
  const isNew = mode.kind === 'new'
  const [favId, setFavId] = useState<string | null>(isNew ? mode.favoriteId : null)
  const fav = favorites.find((f) => f.id === favId)
  const [name, setName] = useState(isNew ? '' : mode.preset.name)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const shownName = name.trim() || (isNew ? fav?.name ?? '' : '')

  const save = async () => {
    setBusy(true); setError(null)
    const err = isNew
      ? await post('sonos/preset-save', { name: shownName, favoriteId: favId, shuffle: mode.shuffle, speakers: mode.speakers.map((s) => ({ id: s.id, volume: s.volumePct })) })
      : await post('sonos/preset-rename', { id: mode.preset.id, name: shownName })
    setBusy(false)
    if (err) setError(err)
    else onClose()
  }
  const ready = !!shownName && (!isNew || (!!favId && mode.speakers.length > 0))

  return (
    <Sheet title={isNew ? 'New quick-play button' : 'Rename'} subtitle={isNew ? 'One tap plays it on these speakers, this loud' : presetLine(mode.preset)} wide={false} onClose={onClose}
      icon={isNew ? <Music size={30} aria-hidden /> : <Pencil size={26} aria-hidden />} color="var(--color-sonos)">
      <label className="block">
        <span className="mb-2 block text-[17px] font-semibold text-ink-dim">Name</span>
        <input value={name} onChange={(e) => { setName(e.target.value); setError(null) }} maxLength={30} autoFocus={!isNew} placeholder={isNew ? fav?.name ?? 'For example: Dinner' : ''}
          onKeyDown={(e) => { if (e.key === 'Enter' && ready && !busy) void save() }}
          className="h-[60px] w-full rounded-[22px] bg-lift px-5 text-[20px] text-ink outline-none placeholder:text-ink-dim focus:outline-2 focus:outline-ink" />
      </label>
      {isNew && (
        <>
          <div>
            <p className="mb-2 text-[17px] font-semibold text-ink-dim">Plays</p>
            <div className="flex flex-wrap gap-2">
              {favorites.map((f) => {
                const on = f.id === favId
                return (
                  <button key={f.id} type="button" onClick={() => { setFavId(f.id); setError(null) }} aria-pressed={on} className={`flex h-12 items-center gap-2 rounded-full px-5 text-[17px] font-semibold ${on ? 'bg-ink text-on-ink' : 'bg-lift'}`}>
                    {on && <Check size={18} strokeWidth={3} aria-hidden />}{f.name}
                  </button>
                )
              })}
            </div>
          </div>
          <div>
            <p className="mb-2 text-[17px] font-semibold text-ink-dim">On</p>
            <div className="flex flex-col gap-1 rounded-[22px] bg-lift px-5 py-3.5 text-[17px]">
              {mode.speakers.map((s) => <p key={s.id} className="flex justify-between"><span className="font-semibold">{s.name}</span><span className="text-ink-dim">Volume {s.volumePct}</span></p>)}
              <p className="text-ink-dim">Shuffle {mode.shuffle ? 'on' : 'off'}</p>
            </div>
          </div>
        </>
      )}
      {error && <p role="alert" className="rounded-[22px] bg-amber-dim px-5 py-3.5 text-[17px]">{error}</p>}
      <div className="flex gap-2.5">
        <button type="button" onClick={onClose} className={`${btn} bg-lift active:bg-lift-strong`}>Cancel</button>
        <button type="button" onClick={() => void save()} disabled={!ready || busy} className={`${btn} bg-ink text-on-ink`}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </Sheet>
  )
}

/** Every quick-play button, with rename and delete for the ones saved here */
export function PresetListSheet({ presets, onRename, onClose }: { presets: SonosPreset[]; onRename: (p: SonosPreset) => void; onClose: () => void }) {
  const { send } = useHome()
  return (
    <Sheet title="Quick-play buttons" subtitle="Rename or delete the ones you saved" wide={false} onClose={onClose} icon={<Music size={30} aria-hidden />} color="var(--color-sonos)">
      <div className="flex flex-col gap-2.5">
        {presets.map((pr) => (
          <div key={pr.id} className="flex min-h-[72px] flex-wrap items-center gap-x-3 gap-y-2 rounded-[22px] bg-lift py-2.5 pl-5 pr-2.5">
            <span className="min-w-[150px] flex-1"><span className="block truncate text-[20px] font-semibold">{pr.name}</span><span className="block truncate text-[17px] text-ink-dim">{presetLine(pr)}</span></span>
            {pr.saved ? (
              <span className="flex shrink-0 items-center gap-2">
                <button type="button" onClick={() => onRename(pr)} className="h-12 rounded-full bg-lift-strong px-5 text-[17px] font-semibold active:opacity-80">Rename</button>
                <DeleteButton name={pr.name} onConfirm={() => void send('sonos/preset-delete', { id: pr.id })} />
              </span>
            ) : <span className="shrink-0 pr-3 text-[17px] text-ink-dim">Built in</span>}
          </div>
        ))}
        {!presets.length && <p className="text-[17px] text-ink-dim">No quick-play buttons yet.</p>}
      </div>
    </Sheet>
  )
}

/** Delete, tap twice to confirm (there's no undo for this one) */
function DeleteButton({ name, onConfirm }: { name: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button type="button" aria-label={armed ? `Yes, delete ${name}` : `Delete ${name}`} onClick={() => { if (armed) { setArmed(false); onConfirm() } else setArmed(true) }}
      className={`flex h-12 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[17px] font-semibold ${armed ? 'bg-red text-white' : 'bg-lift-strong active:opacity-80'}`}>
      <Trash2 size={20} aria-hidden />{armed && 'Tap again'}
    </button>
  )
}
