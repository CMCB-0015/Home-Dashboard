import type { WeatherIcon as Kind } from '../types'

// Simple, original weather glyphs drawn in SVG (0–48 coordinate box).
// Colors come from the theme (.wx-* in look.css), so they suit light and dark.

const disc = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
const rays = (x: number, y: number, a: number, b: number) => Array.from({ length: 8 }, (_, i) => {
  const t = (i * Math.PI) / 4, c = Math.cos(t), s = Math.sin(t)
  return `M${(x + c * a).toFixed(1)} ${(y + s * a).toFixed(1)}L${(x + c * b).toFixed(1)} ${(y + s * b).toFixed(1)}`
}).join('')

const CLOUD = 'M14 36a9 9 0 0 1-1.2-17.9A12 12 0 0 1 35.6 20 8.2 8.2 0 0 1 35 36Z'
const CLOUD_LOW = 'M13 41a8.6 8.6 0 0 1-1.1-17.1A11.6 11.6 0 0 1 34 25.8 7.7 7.7 0 0 1 33.4 41Z' // room for a sun or moon behind it
const CLOUD_HIGH = 'M14 30a8.8 8.8 0 0 1-1.1-17.5A11.8 11.8 0 0 1 35.4 14.4 7.9 7.9 0 0 1 34.8 30Z' // room for rain under it
const MOON = 'M32.5 31A13.6 13.6 0 0 1 19.5 11a14 14 0 1 0 18.4 18 13.4 13.4 0 0 1-5.4 2Z'
const MOON_SMALL = 'M36.4 21.3A9.3 9.3 0 0 1 27.5 7.6a9.6 9.6 0 1 0 12.6 12.3 9.2 9.2 0 0 1-3.7 1.4Z'

interface Art { sun?: string; rays?: string; moon?: string; cloud?: string; drops?: string; snow?: string; bolt?: string; mist?: string }
const ART: Record<Kind, Art> = {
  sun: { sun: disc(24, 24, 9.5), rays: rays(24, 24, 14, 18.5) },
  moon: { moon: MOON },
  pcloudy: { sun: disc(31, 16, 7.5), rays: rays(31, 16, 11, 14.5), cloud: CLOUD_LOW },
  'pcloudy-night': { moon: MOON_SMALL, cloud: CLOUD_LOW },
  cloudy: { cloud: CLOUD },
  fog: { cloud: CLOUD_HIGH, mist: 'M12 36h24M16 42h16' },
  rain: { cloud: CLOUD_HIGH, drops: 'M16.5 35l-2.4 6.5M25 35l-2.4 6.5M33.5 35l-2.4 6.5' },
  snow: { cloud: CLOUD_HIGH, snow: disc(15.5, 37.5, 2.3) + disc(24, 41, 2.3) + disc(32.5, 37.5, 2.3) },
  storm: { cloud: CLOUD_HIGH, bolt: 'M25.5 31l-7 9h5l-2 7 8.5-10h-5.2l2.6-6Z' },
}

export function WeatherIcon({ kind, size = 48, className }: { kind: Kind; size?: number; className?: string }) {
  const a = ART[kind] ?? ART.cloudy
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className={className}>
      {a.rays && <path className="wx-r" d={a.rays} />}
      {a.sun && <path className="wx-s" d={a.sun} />}
      {a.moon && <path className="wx-m" d={a.moon} />}
      {a.cloud && <path className="wx-c" d={a.cloud} />}
      {a.mist && <path className="wx-f" d={a.mist} />}
      {a.drops && <path className="wx-d" d={a.drops} />}
      {a.snow && <path className="wx-c" d={a.snow} />}
      {a.bolt && <path className="wx-s" d={a.bolt} />}
    </svg>
  )
}
