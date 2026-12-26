import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { Moon, Power } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { useLightActions } from '../../lib/useLightActions'
import { useLongPress } from '../../lib/useLongPress'
import { blend, hexToRgb, rgbToHex, timeRange, WARM_WHITE } from '../../lib/lightColor'
import { PICS } from '../../lib/pics'
import { LightPanel } from '../lights/LightPanel'
import type { Light, QuickLight } from '../../types'
import { Go } from './bits'

// Lights on the Home page: the four quick lights drawn on a wall, each one glowing in its
// own color and brightness. Tap a light = on or off, press and hold = its panel.

/**
 * The four lamps in the picture, left to right, and the quick light each one stands for (by name).
 * Each has a light layer. The overhead has two, one per can (window, dresser), so cans that are
 * set separately each show their own light.
 */
const LAMPS = [
  { glows: [PICS.glowStrings], name: 'Patio strings', is: /string/i },
  { glows: [PICS.glowSconces], name: 'Patio sconces', is: /sconce/i },
  { glows: [PICS.glowCanLeft, PICS.glowCanRight], name: 'Overhead', is: /overhead/i },
  { glows: [PICS.glowBedside], name: 'Bedside', is: /bedside/i },
]
interface Glow { src: string; on: boolean; pct: number; color: string }
interface Lamp { q: QuickLight; name: string; glows: Glow[]; light?: Light; on: boolean; pct: number }

/** The bulb itself is nearly white, tinted with the light's color */
const hot = (hex: string) => rgbToHex(hexToRgb(hex).map((n) => n * 0.34 + 255 * 0.66) as [number, number, number])

export function LightsTile() {
  const { data } = useHome()
  const { allOff } = useLightActions()
  const id = useId()
  const [panel, setPanel] = useState<string | null>(null)
  if (!data) return null

  const quick = data.lighting?.quick ?? []
  const cans = data.lighting?.cans
  const lamps: Lamp[] = LAMPS.flatMap((l, i) => {
    // Matched by name; a quick light with another name takes the picture in its own place
    const q = quick.find((x) => l.is.test(x.label)) ?? (quick[i] && !LAMPS.some((o) => o.is.test(quick[i].label)) ? quick[i] : undefined)
    if (!q) return []
    const light = q.lightId ? data.lights.find((x) => x.id === q.lightId) : undefined
    // The bedroom overhead counts as on when either of its two cans is on
    const pair = light && cans && light.id === cans.groupId ? [cans.windowId, cans.dresserId].flatMap((id) => data.lights.find((x) => x.id === id) ?? []) : []
    const cansOn = pair.filter((x) => x.on)
    const on = !!light && (light.on || cansOn.length > 0)
    const pct = cansOn.length ? Math.round(cansOn.reduce((t, m) => t + m.brightnessPct, 0) / cansOn.length) : light?.brightnessPct ?? 0
    const glows = l.glows.map((src, k): Glow => {
      const own = l.glows.length === pair.length && cansOn.length ? pair[k] : undefined
      return { src, on: own ? own.on : on, pct: own ? own.brightnessPct : pct, color: (on && (blend(own ? [own] : cansOn.length ? cansOn : [light!]) ?? light?.color)) || WARM_WHITE }
    })
    return [{ q, name: l.is.test(q.label) ? l.name : q.label, glows, light, on, pct }]
  })

  const glows = lamps.flatMap((l) => l.glows)

  // Each button says how many lights it would turn off. "Indoor" is everything but the timer
  // lights, patio included; neither button ever touches the landscape outlets.
  const lit = data.lights.filter((l) => l.on && !l.isGroup && !l.outlet)
  const indoor = lit.filter((l) => !l.timer).length
  const bed = data.lighting?.bedtime

  return (
    <section className="tile t-lights" aria-label="Lights">
      <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
        {glows.map((l, i) => (
          <g key={i}>
            <filter id={`${id}-${i}`} colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1"><feFlood floodColor={l.color} /><feComposite in2="SourceAlpha" operator="in" /></filter>
            <filter id={`${id}-${i}c`} colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1"><feComponentTransfer in="SourceAlpha" result="a"><feFuncA type="gamma" amplitude="1" exponent="3.2" offset="0" /></feComponentTransfer><feFlood floodColor={hot(l.color)} /><feComposite in2="a" operator="in" /></filter>
          </g>
        ))}
      </svg>
      <div className="wallbox" aria-hidden="true">
        <img className="wall ondark" src={PICS.wallDark} alt="" /><img className="wall onlight" src={PICS.wallLight} alt="" />
        {glows.map((l, i) => {
          const lit = l.on ? 0.3 + (0.7 * l.pct) / 100 : 0
          return [
            <img key={`${i}g`} className="gl" src={l.src} alt="" style={{ filter: `url(#${id}-${i})`, opacity: lit }} />,
            <img key={`${i}c`} className="gl core" src={l.src} alt="" style={{ filter: `url(#${id}-${i}c)`, opacity: lit }} />,
          ]
        })}
      </div>
      <div className="fade" />
      <div className="tt" style={{ top: 22 }}><Go to="/lights" label="Lights page">Lights</Go></div>
      {bed && bed.status === 'ready' && (
        <Link to="/lights#bedtime" className={`off-btn bed${bed.enabled ? '' : ' none'}`} aria-label={`Bedtime lamp, ${bed.enabled ? timeRange(bed.start, bed.end) : 'off'}`}><Moon size={20} strokeWidth={2.2} aria-hidden />{bed.enabled ? timeRange(bed.start, bed.end).replace(/:00/g, '') : 'Off'}</Link>
      )}
      <div className="offs">
        <OffButton n={indoor} label="Indoor" what="All indoor lights off, patio included" onTap={() => void allOff('indoor')} />
        <OffButton n={lit.length} label="All" what="All lights off" onTap={() => void allOff('all')} />
      </div>
      <div className="lamps">{lamps.map((l, i) => <LampButton key={i} l={l} onHold={setPanel} />)}</div>
      {panel && <LightPanel lightId={panel} onClose={() => setPanel(null)} />}
    </section>
  )
}

function LampButton({ l, onHold }: { l: Lamp; onHold: (id: string) => void }) {
  const { toggle } = useLightActions()
  const press = useLongPress(() => l.light && void toggle({ ...l.light, on: l.on }), () => l.light && onHold(l.light.id))
  const gone = !l.light || l.light.available === false
  const dims = l.light?.supports?.dim !== false
  return (
    <button type="button" {...press} disabled={gone} aria-pressed={l.on} title={!l.light ? l.q.reason : undefined} className={l.on ? 'lamp on lampb' : 'lamp lampb'}
      aria-label={`${l.q.label}, ${l.on ? `on, ${l.pct} percent` : 'off'}. Tap to switch, hold for color`}>
      <b>{l.name}</b><span className="pc">{!l.light ? 'Not found' : gone ? 'Unavailable' : l.on ? (dims ? `${l.pct}%` : 'On') : 'Off'}</span>
    </button>
  )
}

/** One tap and it happens; a short flash says the tap went through */
function OffButton({ n, label, what, onTap }: { n: number; label: string; what: string; onTap: () => void }) {
  const [flash, setFlash] = useState(false)
  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(false), 600)
    return () => clearTimeout(t)
  }, [flash])
  return (
    <button type="button" className={`off-btn${flash ? ' flash' : n ? '' : ' none'}`} disabled={!n && !flash} aria-label={`${what}. ${n} on now`} onClick={() => { setFlash(true); onTap() }}>
      <Power size={19} strokeWidth={2.4} aria-hidden />{label} {n}
    </button>
  )
}
