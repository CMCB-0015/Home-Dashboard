import { BatteryFull, BatteryLow, BatteryMedium, MoonStar, Sun, Video, VideoOff } from 'lucide-react'
import type { Camera } from '../../types'
import { motionNow, motionWhen } from './cameraState'

/** Solar readings below this mean the panel isn't getting sun, so it's left out (Connor, Nov 8: about 10%) */
const SUN_AT = 10

/** Battery to the real level, and the sun when its panel is charging it */
export function BatteryTag({ pct, solar }: { pct: number | null; solar?: number | null }) {
  if (pct === null) return null
  const I = pct <= 20 ? BatteryLow : pct < 70 ? BatteryMedium : BatteryFull
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-[17px] font-semibold" aria-label={`Battery ${pct} percent${solar != null && solar >= SUN_AT ? ', charging from the sun' : ''}`}>
      <I size={24} strokeWidth={2.1} aria-hidden style={{ color: pct <= 20 ? 'var(--color-critical)' : 'var(--color-ink-dim)' }} />{pct}%
      {solar != null && solar >= SUN_AT && <Sun size={20} strokeWidth={2.4} className="ml-1 text-amber" aria-hidden />}
    </span>
  )
}

/** A camera on the Cameras page: its latest picture, with what it saw and its battery underneath */
export function Snapshot({ cam, onOpen }: { cam: Camera; onOpen: () => void }) {
  const dead = cam.off || cam.status === 'offline', now = !dead && motionNow(cam)
  return (
    <button type="button" onClick={onOpen} disabled={cam.off} aria-label={cam.off ? `${cam.name} camera is off` : `Open live view for ${cam.name}`}
      className="card2 block w-full overflow-hidden rounded-[28px] text-left" style={now ? { boxShadow: '0 0 0 4px var(--color-amber), 0 0 34px 4px color-mix(in srgb, var(--color-amber) 55%, transparent)' } : undefined}>
      <span className="relative block aspect-video w-full bg-lift">
        {cam.snapshotUrl ? <img src={cam.snapshotUrl} alt="" className="h-full w-full object-cover" style={dead ? { filter: 'grayscale(1) brightness(.45)' } : undefined} /> : <Video size={48} className="absolute inset-0 m-auto text-ink-faint" aria-hidden />}
        {dead && <span className="absolute inset-0 flex items-center justify-center gap-3 text-[24px] font-semibold text-white">{cam.off ? <MoonStar size={34} aria-hidden /> : <VideoOff size={34} aria-hidden />}{cam.off ? 'Off for stargazing' : 'Offline'}</span>}
      </span>
      <span className="flex items-center gap-4 px-6 py-4">
        <span className="min-w-0 flex-1"><span className="block truncate font-display text-[24px] font-semibold">{cam.name}</span>
          <span className={`block truncate text-[17px] ${now ? 'font-semibold text-amber' : 'text-ink-dim'}`}>{cam.lastMotionAt ? `${cam.lastEvent ?? 'Motion'}, ${motionWhen(cam.lastMotionAt)}` : 'No motion yet'}</span></span>
        <BatteryTag pct={cam.battery} solar={cam.solar} />
      </span>
    </button>
  )
}
