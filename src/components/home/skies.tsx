import { useId } from 'react'
import { PICS } from '../../lib/pics'
import type { Weather, WeatherIcon } from '../../types'

// The sky behind the weather: its color, clouds, rain or snow, and the sun (or moon) on its
// path from rise to set. Shared by the Weather tile and the weather window.

export interface SunPath { day: boolean; from: number; to: number; f: number }

const DAY = 86_400_000

/** Where the sun is between sunrise and sunset, or the moon between sunset and sunrise (0 to 1) */
export function sunPath(w: Weather, now: number): SunPath {
  let rise = Date.parse(w.today.sunrise), set = Date.parse(w.today.sunset)
  // A forecast from yesterday (the server was off) still gives the right times of day
  const late = Math.floor((now - new Date(rise).setHours(0, 0, 0, 0)) / DAY)
  if (late) { rise += late * DAY; set += late * DAY }
  const [day, from, to] = now >= rise && now < set ? [true, rise, set]
    : now >= set ? [false, set, w.daily[1]?.sunrise && !late ? Date.parse(w.daily[1].sunrise!) : rise + DAY]
    : [false, set - DAY, rise]
  return { day, from, to, f: Math.max(0, Math.min(1, (now - from) / (to - from))) }
}

export const clockAt = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

export interface Look { tone: 'bright' | 'deep'; sky: 'sunup' | 'dimday' | 'nite' | 'over' | 'drab'; clouds: 'none' | 'few' | 'many'; fall: 'rain' | 'snow' | null }

export function skyLook(icon: WeatherIcon, night: boolean, dark: boolean): Look {
  const fall = icon === 'rain' || icon === 'storm' ? 'rain' : icon === 'snow' ? 'snow' : null
  const gray = !!fall || icon === 'cloudy' || icon === 'fog'
  return {
    tone: night || dark ? 'deep' : 'bright',
    sky: fall ? 'drab' : gray ? 'over' : night ? 'nite' : dark ? 'dimday' : 'sunup',
    clouds: gray ? 'many' : icon === 'pcloudy' || icon === 'pcloudy-night' ? 'few' : 'none',
    fall,
  }
}

/** The path across the sky, the part already travelled, and the sun or moon on it */
export function Arc({ w, h, cx, base, rx, ry, r, stroke, path, drab, showOrb = true }: {
  w: number; h: number; cx: number; base: number; rx: number; ry: number; r: number; stroke: number
  path: SunPath; drab: boolean; showOrb?: boolean
}) {
  const d = `M${cx - rx} ${base}A${rx} ${ry} 0 0 1 ${cx + rx} ${base}`
  return (
    <div className={`arcbox${drab ? ' drabarc' : path.day ? '' : ' moonp'}`} style={{ height: base + 4 }} aria-hidden="true">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <path className="trk" strokeWidth={stroke} d={d} />
        <path className="gone1" strokeWidth={stroke} pathLength={100} strokeDasharray="100 200" strokeDashoffset={(100 - path.f * 100).toFixed(1)} d={d} />
      </svg>
      {showOrb && <div className={`orb ${path.day ? 's' : 'm'}`} style={{ '--r': `${r}px`, left: cx - rx * Math.cos(Math.PI * path.f), top: base - ry * Math.sin(Math.PI * path.f) }} />}
    </div>
  )
}

/** A patch of falling rain or snow under a cloud */
export function Falling({ kind, w, h, big = false }: { kind: 'rain' | 'snow'; w: number; h: number; big?: boolean }) {
  const id = useId()
  return (
    <svg className={`pour ${kind}`} aria-hidden="true" width={w} height={h}>
      <defs>
        {kind === 'rain' && big
          ? <pattern id={id} width="54" height="84" patternUnits="userSpaceOnUse" patternTransform="rotate(9)"><path d="M9 6v17M36 48v17" stroke="var(--drop)" strokeWidth="2.4" strokeLinecap="round" fill="none" /><path d="M24 70v11M49 20v11" stroke="var(--drop)" strokeWidth="1.7" strokeLinecap="round" fill="none" opacity=".6" /></pattern>
          : kind === 'rain'
          ? <pattern id={id} width="21" height="42" patternUnits="userSpaceOnUse" patternTransform="rotate(9)"><path d="M5 3v9M15 25v9" stroke="var(--drop)" strokeWidth="2" strokeLinecap="round" fill="none" /></pattern>
          : <pattern id={id} width="26" height="42" patternUnits="userSpaceOnUse" patternTransform="rotate(9)"><circle cx="6" cy="8" r="2.4" fill="#fff" /><circle cx="19" cy="29" r="1.8" fill="#fff" /></pattern>}
      </defs>
      <rect className="fall" x="-90" y="-180" width={w + 190} height={h + 320} fill={`url(#${id})`} />
    </svg>
  )
}

export function Cloud({ which, left, top, width, slow }: { which: 1 | 2; left: number; top: number; width: number; slow: number }) {
  return <img className="cl" src={which === 1 ? PICS.cumulus1 : PICS.cumulus2} alt="" style={{ left, top, width, animationDuration: `${slow}s` }} />
}
