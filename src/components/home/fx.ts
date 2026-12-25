// The two moving effects on the Home page, drawn on small canvases:
// warm or cool air drifting around the climate dial, and the lawn sprinkler.
// Every frame is worked out from the clock alone, so nothing builds up and a
// skipped frame never shows. About 30 frames a second while something is on;
// fewer if the tablet is busy, none at all when nothing is on or nobody's looking.

type C2D = CanvasRenderingContext2D

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const noise = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}
// one soft round glow, drawn once per color and then only copied
const PUFFS: Record<string, HTMLCanvasElement> = {}
const puff = (rgb: string) => {
  if (PUFFS[rgb]) return PUFFS[rgb]
  const p = document.createElement('canvas')
  p.width = p.height = 128
  const c = p.getContext('2d')!,
    g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, 'rgba(' + rgb + ',' + (0.5 + 0.5 * Math.cos((Math.PI * i) / 8)).toFixed(3) + ')')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  return (PUFFS[rgb] = p)
}

const SOFT: Record<string, HTMLCanvasElement> = {}
const soft = (name: string, w: number, h: number, draw: (g: C2D) => void, c: C2D, alpha: number) => {
  const k = (SOFT[name] = SOFT[name] || document.createElement('canvas'))
  if (k.width !== w >> 1) {
    k.width = w >> 1
    k.height = h >> 1
  }
  const g = k.getContext('2d')!
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.globalAlpha = 1
  g.clearRect(0, 0, k.width, k.height)
  g.setTransform(k.width / w, 0, 0, k.height / h, 0, 0)
  draw(g)
  c.globalAlpha = alpha
  c.drawImage(k, 0, 0, w, h)
  c.globalAlpha = 1
}

// ── Air around the dial: the path real air takes around a round object.
//    Warm air rises from below, cool air falls from above. Soft color drifts along it; thin airwaves ride with it and fade.
const sideOf = (x: number, h: number) => {
  const a = 134
  let lo = Math.sqrt(Math.max(0, a * a - x * x)),
    hi = lo + h + a
  for (let i = 0; i < 26; i++) {
    const y = (lo + hi) / 2
    if (y * (1 - (a * a) / (x * x + y * y)) < h) lo = y
    else hi = y
  }
  return hi
}
const AIR = [10, 30, 52].map((h) => {
  const pts: number[][] = []
  for (let x = -216; x <= 216; x += 12) pts.push([x, sideOf(x, h)])
  return pts
})
const airAt = (row: number, x: number) => {
  const i = Math.max(0, Math.min(35, (x + 216) / 12)),
    k = Math.floor(i),
    f = i - k,
    P = AIR[row]
  return P[k][1] + (P[Math.min(36, k + 1)][1] - P[k][1]) * f
}
export function drawAir(c: C2D, t: number, power: number, heat: boolean, dark: boolean) {
  const k = c.canvas.width / 349 // soft color and wisps look the same from a small picture, and it's far less to paint
  c.setTransform(k, 0, 0, k, 0, 0)
  c.clearRect(0, 0, 349, 413)
  if (power < 0.01) return
  const cx = 174.5,
    cy = 196.5,
    dir = heat ? -1 : 1
  const glow = heat ? (dark ? '255,92,46' : '255,98,60') : dark ? '64,146,255' : '60,142,250',
    core = heat ? (dark ? '255,186,154' : '236,84,46') : dark ? '196,227,255' : '40,122,232'
  // soft color hugging the dial, with slow gusts moving through it
  const dot = puff(glow)
  soft(
    'air',
    349,
    412,
    (g) => {
      for (const s of [-1, 1])
        for (let i = 0; i < 26; i++) {
          const x = -196 + i * 15,
            gust = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * (x / 310 - t / 4.2 + (s > 0 ? 0.16 : 0))), 1.5),
            a = smooth(-214, -110, x) * (1 - smooth(10, 150, x))
          if (a < 0.01) continue
          const r = 46 + 0.06 * (x + 196) + 8 * gust,
            y = airAt(1, x) + 4 * Math.sin(x / 40 - t * 1.1)
          g.globalAlpha = (dark ? 0.165 : 0.13) * a * (0.22 + 0.78 * gust)
          g.drawImage(dot, cx + s * y - r, cy + dir * x - r, 2 * r, 2 * r)
        }
    },
    c,
    power,
  )
  c.globalAlpha = 1
  c.lineCap = 'round'
  c.lineJoin = 'round'
  // airwaves: short wisps that travel, swell and fade
  AIR.forEach((pts, row) => {
    for (const s of [-1, 1]) {
      const ph = row * 0.37 + (s > 0 ? 0.19 : 0),
        P = pts.map(([x, y]) => [cx + s * (y + (1.5 + 3.6 * smooth(-216, 216, x)) * Math.sin(2 * Math.PI * (x / 150 - t * 0.34 + ph))), cy + dir * x])
      const g = c.createLinearGradient(0, cy - dir * 216, 0, cy + dir * 216)
      for (let i = 0; i <= 24; i++) {
        const x = -216 + 18 * i,
          edge = smooth(-158, -84, x) * (1 - smooth(40, 126, x)),
          w = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * (x / 330 - t / 3.4 + ph)), 3.2)
        g.addColorStop(i / 24, 'rgba(' + core + ',' + ((dark ? 0.8 : 0.66) * power * edge * w).toFixed(3) + ')')
      }
      c.strokeStyle = g
      c.lineWidth = [2.3, 1.9, 1.5][row]
      c.beginPath()
      c.moveTo(P[0][0], P[0][1])
      for (let i = 1; i < P.length - 1; i++) c.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2)
      c.stroke()
    }
  })
}

// ── The sprinkler: one turning head, seven streams. Every drop's place is worked out from its age,
//    so the streams arc over, thin out, break into drops and mist, and land on the grass.
export function drawSpray(c: C2D, t: number, power: number, dark: boolean) {
  const px = c.canvas.width / 471
  c.setTransform(px, 0, 0, px, 0, 0)
  c.clearRect(0, 0, 471, 341)
  if (power < 0.02) return
  const F = 407,
    CX = 246,
    HZ = 156,
    EYE = 0.8,
    XH = 1.39,
    ZH = 3.7,
    HN = 0.262,
    N = 7,
    RATE = 170,
    turn = 0.62,
    press = 0.35 + 0.65 * power
  const put = (X: number, H: number, Z: number) => {
    const k = F / Z
    return [CX + X * k, HZ + (EYE - H) * k, k / 110]
  }
  const fly = (k: number, te: number, da: number, de: number, dv: number) => {
    const tall = k % 2,
      az = (k * 2 * Math.PI) / N + turn * te + da,
      el = (tall ? 0.9 : 0.64) + de,
      v = (tall ? 3.75 : 4.35) * dv * press,
      vh = v * Math.sin(el),
      vr = v * Math.cos(el),
      ca = Math.cos(az),
      sa = Math.sin(az)
    return (a: number): [number, number, number] => {
      const d = (1 - Math.exp(-0.75 * a)) / 0.75
      return [XH + vr * ca * d, HN + vh * d - 4.9 * a * a, ZH + vr * sa * d]
    }
  }
  const water = dark ? '205,244,255' : '255,255,255',
    lines: Record<string, number[][]> = {},
    fog: number[][] = [],
    dots: number[][] = [],
    last = Math.floor(t * RATE)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  for (let k = 0; k < N; k++)
    for (let j = 0; j < 146; j++) {
      const n = last - j,
        te = n / RATE,
        age = t - te
      if (age < 0) continue
      const r1 = noise(n * 3.1 + k * 17.7),
        r2 = noise(n * 5.7 + k * 9.3),
        r3 = noise(n * 1.9 + k * 41.1),
        loose = 0.35 + 1.5 * Math.min(1, age / 0.6)
      const at = fly(k, te, (r1 - 0.5) * 0.085 * loose, (r2 - 0.5) * 0.07 * loose, 0.93 + 0.12 * r3),
        p = at(age)
      if (p[2] < 1.7) continue
      if (p[1] <= 0.03) {
        let lo = 0,
          hi = age
        for (let i = 0; i < 9; i++) {
          const m = (lo + hi) / 2
          if (at(m)[1] > 0.03) lo = m
          else hi = m
        }
        const since = age - hi
        if (since < 0.15 && r2 > 0.8) {
          const q = at(hi),
            A = put(q[0], 0.03, q[2])
          if (A[2] > 0.78)
            for (const s of [-1, 1])
              dots.push([
                A[0] + s * (1 + 30 * since) * A[2] * (0.2 + 1.3 * noise(n * 7.7 + s)),
                A[1] + (r3 - 0.5) * 5 * A[2] - (52 * since - 330 * since * since) * A[2] * (0.3 + 1.1 * r1),
                1 - since / 0.15,
                A[2] * (0.55 + 0.5 * r3),
              ])
        }
        continue
      }
      const A = put(...p),
        B = put(...at(Math.max(0, age - 0.002 - 0.012 * r2 * r2 * r2))),
        far = Math.max(0.45, Math.min(1, 1.35 - (p[2] - ZH) * 0.28))
      const f = Math.min(1, age * 16) * (1 - 0.5 * smooth(0.3, 0.86, age)) * (0.45 + 0.55 * r3) * far,
        key = Math.min(4, Math.floor(f * 5)) + '-' + (r3 > 0.86 ? 2 : r3 > 0.48 ? 1 : 0) + (A[2] > 1.25 ? 1 : 0)
      ;(lines[key] = lines[key] || []).push(A, B)
      if (age > 0.22 && r1 > 0.8) fog.push([A[0], A[1], (8 + 17 * r2) * A[2]])
    }
  c.globalCompositeOperation = dark ? 'lighter' : 'source-over'
  const haze = puff(dark ? '120,214,236' : '255,255,255')
  c.globalAlpha = power * (dark ? 0.055 : 0.1)
  for (const [x, y, r] of fog) c.drawImage(haze, x - r, y - r, 2 * r, 2 * r)
  c.globalAlpha = 1
  // each stream as one thin, clear ribbon that fades as it breaks into drops
  const ends: number[][][] = []
  for (let k = 0; k < N; k++) {
    const row = [put(...fly(k, t, 0, 0, 0.99)(0))]
    for (let i = 1; i <= 19; i++) {
      const a = i * 0.03,
        q = fly(k, t - a, 0, 0, 0.99)(a)
      if (q[1] < 0.03 || q[2] < 1.7) break
      row.push(put(...q))
    }
    ends.push(row)
  }
  for (let i = 1; i <= 19; i++) {
    const f = Math.pow(1 - i / 20, 1.5)
    let any = 0,
      wide = 0
    c.beginPath()
    for (const row of ends)
      if (row[i]) {
        c.moveTo(row[i - 1][0], row[i - 1][1])
        c.lineTo(row[i][0], row[i][1])
        any++
        wide += row[i][2]
      }
    if (!any) break
    wide /= any
    if (!dark) {
      c.strokeStyle = 'rgba(66,142,180,' + (0.3 * power * f).toFixed(3) + ')'
      c.lineWidth = 2.7 * wide
      c.stroke()
    }
    c.strokeStyle = 'rgba(' + water + ',' + ((dark ? 0.46 : 0.7) * power * f).toFixed(3) + ')'
    c.lineWidth = (1.45 + 0.5 * (1 - f)) * wide
    c.stroke()
  }
  for (const key in lines) {
    const f = +key[0],
      w = [0.8, 1.15, 1.6][+key[2]] * (key[3] === '1' ? 1.35 : 1),
      L = lines[key],
      path = () => {
        c.beginPath()
        for (let i = 0; i < L.length; i += 2) {
          c.moveTo(L[i][0], L[i][1])
          c.lineTo(L[i + 1][0], L[i + 1][1])
        }
        c.stroke()
      }
    if (!dark) {
      c.strokeStyle = 'rgba(70,146,184,' + (0.07 + f * 0.065) * power + ')'
      c.lineWidth = w + 1.0
      path()
    }
    c.strokeStyle = 'rgba(' + water + ',' + (0.16 + f * 0.17) * power + ')'
    c.lineWidth = w
    path()
  }
  // tiny splashes where it lands
  for (const [x, y, a, k] of dots) {
    c.fillStyle = 'rgba(' + water + ',' + (0.5 * a * power).toFixed(3) + ')'
    c.beginPath()
    c.arc(x, y, Math.min(1.05, 0.95 * k), 0, 7)
    c.fill()
  }
  const n0 = put(XH, HN, ZH)
  c.globalAlpha = 0.75 * power
  c.drawImage(puff(water), n0[0] - 15, n0[1] - 15, 30, 30)
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
}

// ── One shared loop ──────────────────────────────────────────────────────
export interface Effect {
  canvas: HTMLCanvasElement
  /** Should it be showing right now? */
  on: () => boolean
  /** How quickly it swells and fades (per second) */
  rise: number
  fall: number
  draw: (c: C2D, t: number, power: number) => void
}
interface Running extends Effect {
  power: number
  last: number
}
const running = new Set<Running>()
let raf = 0,
  prev = 0,
  gap = 16,
  cost = 5

/** The screensaver covers the page: everything under it rests (IdleOverlay.tsx) */
let resting = false
export function rest(on: boolean) {
  resting = on
  document.documentElement.classList.toggle('resting', on)
  if (!on) wake()
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function frame(ts: number) {
  raf = 0
  // A screen that is struggling gets fewer effect frames, so taps stay quick
  gap = gap * 0.9 + Math.min(200, ts - (prev || ts - 16)) * 0.1
  prev = ts
  const still = calm(),
    every = still ? 0 : gap > 27 ? Math.min(160, gap * 2.5) : Math.max(29, cost * 4),
    active = [...running].filter((e) => e.power > 0 || e.on())
  // With two effects on they take turns, so they never add up to one long frame
  for (const e of still ? active : active.sort((a, b) => a.last - b.last).slice(0, 1)) {
    if (ts - e.last < every) continue
    const want = e.on() ? 1 : 0,
      dt = Math.min(0.1, (ts - (e.last || ts)) / 1000),
      t0 = performance.now()
    e.last = ts
    e.power += still ? want - e.power : (want - e.power) * Math.min(1, dt * (want ? e.rise : e.fall))
    if (!want && e.power < 0.015) {
      e.power = 0
      e.canvas.getContext('2d')!.reset?.()
    } else e.draw(e.canvas.getContext('2d')!, still ? 7.4 : ts / 1000, e.power)
    cost = cost * 0.9 + (performance.now() - t0) * 0.1
  }
  if (active.length && !still && !resting) raf = requestAnimationFrame(frame)
}

/** Something may have started: look again (cheap to call) */
export function wake() {
  if (raf || resting || !running.size) return
  if (![...running].some((e) => e.on() || e.power > 0)) return
  prev = 0
  for (const e of running) e.last = 0
  raf = requestAnimationFrame(frame)
}

export function runEffect(e: Effect): () => void {
  const r: Running = { ...e, power: 0, last: 0 }
  running.add(r)
  wake()
  return () => {
    running.delete(r)
  }
}
