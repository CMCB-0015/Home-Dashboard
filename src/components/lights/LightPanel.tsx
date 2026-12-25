import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Lightbulb } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { useLightActions, useThrottle, type LightChange } from '../../lib/useLightActions'
import { blend, differ, hexToRgb, hueToRgb, kelvinToRgb, rgba, rgbToHex, rgbToHue, SWATCHES, WARM_WHITE, WHITE_TONES } from '../../lib/lightColor'
import { Sheet, Switch } from '../Sheet'
import type { Light } from '../../types'

type Target = 'both' | 'window' | 'dresser'

/**
 * Opens when you press and hold a light, or tap its name on the Lights page.
 * Changes apply live while dragging; × just closes it.
 * For the bedroom overhead cans: Both / Window / Dresser.
 */
export function LightPanel({ lightId, onClose }: { lightId: string; onClose: () => void }) {
  const { data } = useHome()
  const actions = useLightActions()
  const cans = data?.lighting?.cans ?? null
  const isCans = !!cans && [cans.groupId, cans.windowId, cans.dresserId].includes(lightId)
  const [target, setTarget] = useState<Target>(
    !isCans || lightId === cans!.groupId ? 'both' : lightId === cans!.windowId ? 'window' : 'dresser')
  const currentId = isCans ? (target === 'both' ? cans!.groupId : target === 'window' ? cans!.windowId : cans!.dresserId) : lightId
  const win = cans ? data?.lights.find((l) => l.id === cans.windowId) : undefined
  const dresser = cans ? data?.lights.find((l) => l.id === cans.dresserId) : undefined
  const found = data?.lights.find((l) => l.id === currentId)
  // "Both" reads from the two cans themselves, so it's right even if the group reports differently
  const cansOn = [win, dresser].filter((l): l is Light => !!l?.on)
  const light: Light | undefined = found && isCans && target === 'both' ? {
    ...found,
    on: found.on || cansOn.length > 0,
    brightnessPct: cansOn.length ? Math.round(cansOn.reduce((t, l) => t + l.brightnessPct, 0) / cansOn.length) : found.brightnessPct,
    color: cansOn.length ? blend(cansOn) : found.color,
    kelvin: cansOn.length && cansOn.every((l) => l.kelvin) ? cansOn[0].kelvin : cansOn.length ? null : found.kelvin,
  } : found
  const split = isCans && target === 'both' && !!win?.on && !!dresser?.on &&
    (differ(win.color, dresser.color) || Math.abs(win.brightnessPct - dresser.brightnessPct) > 5)

  const [tab, setTab] = useState<'white' | 'color'>('white')
  const tabSet = useRef(false)
  useEffect(() => {
    if (!light || tabSet.current) return
    tabSet.current = true
    setTab(light.supports?.white && (light.kelvin || !light.supports?.color) ? 'white' : light.supports?.color ? 'color' : 'white')
  }, [light])

  if (!data || !light) return null

  const linked = isCans && target === 'both'
  const apply = (c: LightChange) => void actions.set([currentId], c, { linked })
  const color = light.on ? light.color ?? WARM_WHITE : null
  const scenes = (data.lighting?.scenes ?? []).filter((s) => s.room === light.room || s.room === light.name)
  const supports = light.supports ?? { color: false, white: false, dim: true }

  const off = light.available === false
  return (
    <Sheet title={isCans ? 'Bedroom overhead' : light.name} wide={false} onClose={onClose}
      subtitle={`${split ? 'The two cans are set differently' : isCans && target !== 'both' ? `${light.name} can only` : light.room}${off ? ', not answering' : ''}`}
      icon={<span className="flex h-15 w-15 items-center justify-center rounded-full"
        style={split
          ? { background: `linear-gradient(90deg, ${rgba(win!.color ?? WARM_WHITE, 0.6)} 50%, ${rgba(dresser!.color ?? WARM_WHITE, 0.6)} 50%)`, color: 'var(--color-ink)' }
          : color ? { background: rgba(color, 0.3), color: 'var(--color-ink)', boxShadow: `0 0 34px 2px ${rgba(color, 0.75)}` } : { color: 'var(--color-ink-faint)' }}>
        <Lightbulb size={28} strokeWidth={2} aria-hidden />
      </span>}>
      <div className="flex items-center justify-between rounded-[22px] bg-lift px-5 py-3.5">
        <span className="text-[20px] font-semibold">{light.on ? 'On' : 'Off'}</span>
        <Switch on={light.on} onChange={(on) => apply({ on })} label={`${light.name} on or off`} disabled={off} />
      </div>

      {isCans && <Choice label="Which cans" value={target} onChange={setTarget} options={[{ value: 'both', label: 'Both' }, { value: 'window', label: 'Window' }, { value: 'dresser', label: 'Dresser' }]} />}

      {supports.dim && (
        <BrightnessBar value={light.on ? light.brightnessPct : 0} mixed={split} color={color ?? WARM_WHITE} onChange={(v) => apply({ brightnessPct: v })} />
      )}

      {(supports.white || supports.color) && (
        <div className="flex flex-col gap-4">
          {supports.white && supports.color && <Choice label="White or color" value={tab} onChange={setTab} options={[{ value: 'white', label: 'White' }, { value: 'color', label: 'Color' }]} />}
          {(tab === 'white' && supports.white) || !supports.color
            ? <WhiteTones light={light} onPick={(kelvin) => apply({ kelvin })} />
            : <ColorPicker light={light} onPick={(rgb) => apply({ rgb })} />}
        </div>
      )}

      {scenes.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <p className="text-[17px] font-semibold">Scenes</p>
          <div className="flex flex-wrap gap-2">
            {scenes.map((s) => <button key={s.id} type="button" onClick={() => void actions.scene(s.id)} className="h-12 rounded-full bg-lift px-5 text-[17px] font-semibold active:bg-lift-strong">{s.name}</button>)}
          </div>
        </div>
      )}
    </Sheet>
  )
}

function Choice<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-full bg-lift p-1">
      {options.map((o) => <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={`h-12 flex-1 rounded-full text-[17px] font-semibold ${value === o.value ? 'bg-ink text-on-ink' : 'text-ink-dim'}`}>{o.label}</button>)}
    </div>
  )
}

/** Shared drag logic: 0–1 along the bar while the finger moves */
function useDrag(onMove: (fraction: number) => void, onEnd: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  const at = (e: ReactPointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))
  }
  return {
    ref,
    onPointerDown: (e: ReactPointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); onMove(at(e)) },
    onPointerMove: (e: ReactPointerEvent) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) onMove(at(e)) },
    onPointerUp: onEnd,
    onPointerCancel: onEnd,
  }
}

function BrightnessBar({ value, color, mixed, onChange }: { value: number; color: string; mixed: boolean; onChange: (v: number) => void }) {
  const [drag, setDrag] = useState<number | null>(null)
  const send = useThrottle(onChange, 200)
  const handlers = useDrag(
    (f) => { const v = Math.max(1, Math.round(f * 100)); setDrag(v); send.push(v) },
    () => { send.flush(); setTimeout(() => setDrag(null), 600) },
  )
  const shown = drag ?? value
  const step = (d: number) => { const v = Math.max(1, Math.min(100, shown + d)); setDrag(v); onChange(v); setTimeout(() => setDrag(null), 600) }
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between text-[17px] font-semibold"><span>Brightness</span><span className="text-[20px]">{mixed && drag === null ? 'Mixed' : `${shown}%`}</span></div>
      <div {...handlers} role="slider" aria-label="Brightness" aria-valuemin={1} aria-valuemax={100} aria-valuenow={shown} tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') step(5); if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') step(-5) }}
        className="relative h-[72px] cursor-pointer touch-none select-none overflow-hidden rounded-[26px] bg-lift">
        <div className="absolute inset-y-0 left-0 transition-[width] duration-75" style={{ width: `${shown}%`, background: `linear-gradient(90deg, ${rgba(color, 0.55)}, ${rgba(color, 0.95)})` }} />
        <div className="absolute inset-y-4 w-1.5 rounded-full bg-[#15212b]/70" style={{ left: `calc(${shown}% - 14px)` }} />
      </div>
    </div>
  )
}

function WhiteTones({ light, onPick }: { light: Light; onPick: (kelvin: number) => void }) {
  const min = light.minKelvin ?? 2000, max = light.maxKelvin ?? 6500
  return (
    <div className="grid grid-cols-5 gap-2">
      {WHITE_TONES.map((t) => {
        const k = Math.max(min, Math.min(max, t.kelvin))
        const hex = rgbToHex(kelvinToRgb(k))
        const active = light.on && light.kelvin != null && Math.abs(light.kelvin - k) < 200
        return (
          <button key={t.label} onClick={() => onPick(k)} aria-pressed={active}
            className={`flex flex-col items-center gap-2.5 rounded-[22px] py-3.5 text-[16px] font-semibold ${active ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`}>
            <span className="h-9 w-9 rounded-full" style={{ background: hex, boxShadow: `inset 0 0 0 1px rgba(20,33,43,.14)${active ? `, 0 0 14px ${hex}` : ''}` }} />
            {t.label}
          </button>
        )
      })}
    </div>
  )
}

function ColorPicker({ light, onPick }: { light: Light; onPick: (rgb: [number, number, number]) => void }) {
  const current = light.on && light.color && light.kelvin == null ? rgbToHue(hexToRgb(light.color)) : 30
  const [drag, setDrag] = useState<number | null>(null)
  const send = useThrottle((h: number) => onPick(hueToRgb(h)), 200)
  const handlers = useDrag(
    (f) => { const h = Math.round(f * 359); setDrag(h); send.push(h) },
    () => { send.flush(); setTimeout(() => setDrag(null), 600) },
  )
  const hue = drag ?? current
  return (
    <div className="flex flex-col gap-4">
      <div {...handlers} role="slider" aria-label="Color" aria-valuemin={0} aria-valuemax={359} aria-valuenow={hue} tabIndex={0}
        className="relative mx-1 h-14 cursor-pointer touch-none select-none rounded-full"
        style={{ background: 'linear-gradient(90deg, #ff0000, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000)' }}>
        <div className="absolute top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white shadow-[0_2px_10px_rgba(0,0,0,.4)]"
          style={{ left: `${(hue / 359) * 100}%`, background: rgbToHex(hueToRgb(hue)) }} />
      </div>
      <div className="grid grid-cols-8 gap-2.5">
        {SWATCHES.map((s) => (
          <button key={s.label} aria-label={s.label} onClick={() => onPick(hexToRgb(s.hex))}
            className="aspect-square rounded-full" style={{ background: s.hex, boxShadow: light.on && !differ(light.color, s.hex) ? '0 0 0 3px var(--color-surface), 0 0 0 6px var(--color-ink)' : undefined }} />
        ))}
      </div>
    </div>
  )
}
