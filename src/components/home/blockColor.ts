// A calendar's color as a solid block behind white words. The colors calendars come with
// are light (made for dots and text), so each is taken down until white reads well on it.

const cache = new Map<string, string>()
const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const lum = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)

function hslToRgb(h: number, s: number, l: number) {
  const f = (n: number) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return [f(0), f(8), f(4)]
}

export function blockColor(hex: string | undefined, dark: boolean): string {
  const key = `${hex}|${dark}`
  const had = cache.get(key)
  if (had) return had
  const n = parseInt((hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#6fa8ff').slice(1), 16)
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min, l0 = (max + min) / 2
  const h = !c ? 0 : (60 * (max === r ? ((g - b) / c) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4) + 360) % 360
  const s0 = !c ? 0 : c / (1 - Math.abs(2 * l0 - 1))
  const s = s0 < 0.08 ? s0 : Math.min(dark ? 0.58 : 0.66, Math.max(0.42, s0))
  let l = 0.56
  while (l > 0.16 && 1.05 / (lum(hslToRgb(h, s, l)) + 0.05) < 4.8) l -= 0.01
  const out = `hsl(${h.toFixed(0)} ${(s * 100).toFixed(0)}% ${(l * 100).toFixed(0)}%)`
  cache.set(key, out)
  return out
}
