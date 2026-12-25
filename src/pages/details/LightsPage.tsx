import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Plug, Power, TriangleAlert } from 'lucide-react'
import { Card } from '../../components/Card'
import { DetailLayout } from '../../components/DetailLayout'
import { useMissing } from '../../components/home/bits'
import { LightPanel } from '../../components/lights/LightPanel'
import { Switch } from '../../components/Sheet'
import { relativeTime } from '../../lib/format'
import { timeLabel, WARM_WHITE } from '../../lib/lightColor'
import { useHome } from '../../lib/useHome'
import { useLightActions, useThrottle } from '../../lib/useLightActions'
import type { BedtimeLamp, Light } from '../../types'

export function LightsPage() {
  const { data } = useHome()
  const { allOff } = useLightActions()
  const missing = useMissing('lights')
  const [panel, setPanel] = useState<string | null>(null)
  const { hash } = useLocation()
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [hash, data === null]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return null
  if (missing) return <DetailLayout title="Lights" subtitle={missing}><Card><p className="text-[17px] text-ink-dim">Your lights come back here by themselves.</p></Card></DetailLayout>

  const singles = data.lights.filter((l) => !l.isGroup)
  const rooms = [...new Set(singles.map((l) => l.room))]
  const on = singles.filter((l) => l.on).length
  const lit = singles.filter((l) => l.on && !l.outlet), indoor = lit.filter((l) => !l.timer).length
  const notes = data.lighting?.notes ?? []
  const off = 'flex h-14 items-center gap-2.5 rounded-full bg-lift px-6 text-[17px] font-semibold active:bg-lift-strong disabled:opacity-45'

  return (
    <DetailLayout title="Lights" subtitle={`${on} of ${singles.length} on. Tap a name for color and scenes`}
      action={<>
        <button type="button" className={off} disabled={!indoor} aria-label="All indoor lights off, patio included" onClick={() => void allOff('indoor')}><Power size={20} strokeWidth={2.4} aria-hidden />Indoor {indoor}</button>
        <button type="button" className={off} disabled={!lit.length} aria-label="All lights off" onClick={() => void allOff('all')}><Power size={20} strokeWidth={2.4} aria-hidden />All {lit.length}</button>
      </>}>
      <div className="flex flex-col gap-4">
        {data.lighting && <div id="bedtime" className="scroll-mt-6"><BedtimeCard bedtime={data.lighting.bedtime} /></div>}
        {notes.length > 0 && (
          <Card title="Setup check" subtitle="Names in src/config/home.ts that didn’t match a light">
            <ul className="flex flex-col gap-2 text-[17px] text-ink-dim">{notes.map((n) => <li key={n} className="flex gap-2.5"><TriangleAlert size={20} className="mt-0.5 shrink-0 text-amber" aria-hidden />{n}</li>)}</ul>
          </Card>
        )}
        <div className="gap-4 lg:columns-2">
        {rooms.map((room) => (
          <Card key={room} title={room} className="mb-4 break-inside-avoid">
            <div className="flex flex-col gap-1">
              {singles.filter((l) => l.room === room).map((l) => (l.outlet ? <OutletRow key={l.id} light={l} /> : <LightRow key={l.id} light={l} onOpen={() => setPanel(l.id)} />))}
            </div>
          </Card>
        ))}
        </div>
      </div>
      {panel && <LightPanel lightId={panel} onClose={() => setPanel(null)} />}
    </DetailLayout>
  )
}

const Dot = ({ color }: { color: string | null }) => <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-full" style={color ? { background: color, boxShadow: `0 0 10px ${color}` } : { background: 'var(--color-lift-strong)' }} />

function LightRow({ light: l, onOpen }: { light: Light; onOpen: () => void }) {
  const { set, toggle } = useLightActions()
  const [drag, setDrag] = useState<number | null>(null)
  const send = useThrottle((v: number) => void set([l.id], { brightnessPct: v }), 250)
  const color = l.on ? l.color ?? WARM_WHITE : null
  const shown = drag ?? (l.on ? l.brightnessPct : 0)
  return (
    <div className="flex min-h-[60px] flex-wrap items-center gap-x-4 gap-y-1">
      <Switch on={l.on} onChange={() => void toggle(l)} label={`${l.name} ${l.on ? 'off' : 'on'}`} disabled={l.available === false} />
      <button type="button" onClick={onOpen} className="flex h-14 min-w-0 flex-1 basis-[150px] items-center gap-3 text-left text-[17px] font-semibold">
        <Dot color={color} /><span className="truncate">{l.name}</span>{l.timer && <span className="shrink-0 font-medium text-ink-dim">timer</span>}
      </button>
      {l.supports?.dim !== false && (
        <input type="range" min={1} max={100} value={shown || 1} disabled={!l.on} aria-label={`${l.name} brightness`} className="panel-range order-last w-full basis-full disabled:opacity-30 sm:order-none sm:w-[150px] sm:basis-[150px]"
          onChange={(e) => { const v = Number(e.target.value); setDrag(v); send.push(v) }} onPointerUp={() => { send.flush(); setTimeout(() => setDrag(null), 600) }} />
      )}
      <span className="w-16 text-right text-[17px] text-ink-dim tabular-nums">{l.available === false ? 'Offline' : l.on ? `${shown}%` : 'Off'}</span>
    </div>
  )
}

/** A VeSync outlet running lights (1.29.0): on/off and live watts; the Off buttons never touch it */
function OutletRow({ light: l }: { light: Light }) {
  const { toggle } = useLightActions()
  return (
    <div className="flex min-h-[60px] items-center gap-4">
      <Switch on={l.on} onChange={() => void toggle(l)} label={`${l.name} ${l.on ? 'off' : 'on'}`} disabled={l.available === false} />
      <span className="flex min-w-0 flex-1 items-center gap-3 text-[17px] font-semibold"><Dot color={l.on ? l.color ?? WARM_WHITE : null} /><span className="truncate">{l.name}</span><Plug size={18} className="shrink-0 text-ink-dim" aria-label="A smart outlet. The Off buttons leave it on" /></span>
      <span className="shrink-0 text-right text-[17px] text-ink-dim tabular-nums">{l.available === false ? 'Offline' : !l.on ? 'Off' : typeof l.watts === 'number' ? `${l.watts < 10 ? l.watts : Math.round(l.watts)} W` : 'On'}</span>
    </div>
  )
}

const TIMES = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`)

function BedtimeCard({ bedtime: b }: { bedtime: BedtimeLamp }) {
  const { update, send } = useHome()
  const [busy, setBusy] = useState(false)
  const change = (patch: Partial<BedtimeLamp>, body: Record<string, unknown>) => {
    update((s) => (s.lighting ? { ...s, lighting: { ...s.lighting, bedtime: { ...s.lighting.bedtime, ...patch } } } : s))
    void send('lights/bedtime', body)
  }
  const setUp = async () => { setBusy(true); await send('lights/bedtime', { action: 'setup' }); setBusy(false) }
  const ready = b.status === 'ready'
  return (
    <Card title="Bedside lamp after TV" subtitle={ready ? (b.lastRun ? `Last ran ${relativeTime(b.lastRun)}` : 'Hasn’t run yet') : undefined}
      headerRight={ready ? <Switch on={b.enabled} label="Bedside lamp after TV on or off" onChange={(on) => change({ enabled: on }, { action: on ? 'enable' : 'disable' })} /> : undefined}>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <p className="max-w-[62ch] flex-1 basis-[320px] text-[17px] leading-relaxed text-ink-dim">When the living room TV turns off between these times, the bedside lamp turns on at full brightness, soft white, so the bedroom is lit when you get there.</p>
        {ready ? (
          <div className={`flex items-center gap-3 text-[17px] ${b.enabled ? '' : 'opacity-50'}`}>
            <TimeSelect label="From" value={b.start} onChange={(start) => change({ start }, { action: 'window', start })} /><span className="text-ink-dim">to</span>
            <TimeSelect label="Until" value={b.end} onChange={(end) => change({ end }, { action: 'window', end })} />
          </div>
        ) : b.status === 'not-set-up' ? (
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => void setUp()} disabled={busy} className="h-14 rounded-full bg-ink px-6 text-[17px] font-semibold text-on-ink disabled:opacity-50">{busy ? 'Setting up…' : 'Set it up in Home Assistant'}</button>
            <span className="text-[17px] text-ink-dim">Adds the automation and two time settings, starting at 8 to 10 PM</span>
          </div>
        ) : <p className="flex items-center gap-2.5 text-[17px] text-ink-dim"><TriangleAlert size={20} className="text-amber" aria-hidden />{b.message}</p>}
      </div>
    </Card>
  )
}

function TimeSelect({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-14 rounded-full border-0 bg-lift px-5 text-[17px] font-semibold text-ink">
      {!TIMES.includes(value) && <option value={value}>{timeLabel(value)}</option>}
      {TIMES.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
    </select>
  )
}
