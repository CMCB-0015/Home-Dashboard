import { useRef, useState } from 'react'
import { ExternalLink, Minus, Navigation2, Plus } from 'lucide-react'
import { HOME } from '../../config/home'
import { useHome } from '../../lib/useHome'
import { relativeTime } from '../../lib/format'
import { timeLabel } from '../../lib/lightColor'
import { Card } from '../../components/Card'
import { DetailLayout } from '../../components/DetailLayout'
import { useBoardFit } from '../../components/home/board'
import { CarTile } from '../../components/home/CarTile'
import { useMissing } from '../../components/home/bits'
import { LiveCarMap, type LiveCarMapHandle } from '../../components/vehicles/LiveCarMap'
import { TireView } from '../../components/vehicles/TireView'
import { clock, tireLimits } from '../../components/vehicles/useTesla'
import type { Tesla } from '../../types'

const yesNo = (v: boolean | null, yes: string, no: string) => (v === null ? '–' : v ? yes : no)

function details(t: Tesla): [string, string][] {
  return [
    ['Where', t.driving ? (t.enRouteHome ? 'Driving home' : 'Driving') : t.atHome ? 'Home' : t.zone ? `At ${t.zone}` : 'Away from home'],
    ['Locks', yesNo(t.locked, 'Locked', 'Unlocked')],
    ['Inside', t.insideF !== null ? `${t.insideF}°` : '–'],
    ['Outside', t.outsideF !== null ? `${t.outsideF}°` : '–'],
    ['Climate', t.climateOn ? `On, ${t.targetF ?? '–'}°` : 'Off'],
    ['Windows', t.windowsVented === null || t.windowsVented === undefined ? '–' : t.windowsVented ? 'Vented' : 'Closed'],
    ['Charge limit', t.chargeLimitPct !== null ? `${t.chargeLimitPct}%` : '–'],
    ['Charge done', clock(t.doneAt) ?? '–'],
    ['Scheduled charging', t.schedule ? (t.schedule.enabled ? `Starts ${t.schedule.time ? timeLabel(t.schedule.time) : '–'}` : 'Off') : '–'],
    ['Frunk', yesNo(t.frunkOpen, 'Open', 'Closed')],
    ['Trunk', yesNo(t.trunkOpen, 'Open', 'Closed')],
    ['Connection', t.online ? 'Awake' : 'Asleep'],
  ]
}

const mapsLink = (l: { lat: number; lon: number }) => `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lon}`

/** Where the car is: a live Google map (car, home, this drive's trail, Google's route home) */
function LocationCard({ t, mapsKey, fit }: { t: Tesla; mapsKey: string | null; fit: boolean }) {
  const [follow, setFollow] = useState(true)
  const [failed, setFailed] = useState<string | null>(null)
  const ctl = useRef<LiveCarMapHandle | null>(null)
  const e = t.enRouteHome
  const where = e ? 'On the way home' : t.driving ? 'Driving' : t.atHome ? 'Parked at home' : t.zone ? `At ${t.zone}` : 'Parked'
  const speed = t.driving && t.speedMph !== null ? `, ${t.speedMph} mph` : ''
  const glass = 'bg-surface/92 text-ink shadow-[0_8px_30px_rgba(0,0,0,.25)]'
  const round = `flex h-14 w-14 items-center justify-center rounded-full ${glass}`
  return (
    <section className="card2 relative h-[460px] overflow-hidden rounded-[28px] lg:h-[560px]" aria-label="Where the car is">
      {mapsKey && !failed ? (
        <>
          <LiveCarMap t={t} mapsKey={mapsKey} mode="page" follow={follow} pad={fit ? { top: 150, right: 96, bottom: 60, left: 60 } : { top: 210, right: 92, bottom: 84, left: 50 }} onUserMove={() => setFollow(false)} onError={setFailed}
            handle={(h) => { ctl.current = h }} className="!absolute inset-0" />
          <div className="absolute right-5 top-5 flex flex-col gap-2">
            <button type="button" onClick={() => ctl.current?.zoom(1)} aria-label="Zoom in" className={round}><Plus size={24} strokeWidth={2.3} aria-hidden /></button>
            <button type="button" onClick={() => ctl.current?.zoom(-1)} aria-label="Zoom out" className={round}><Minus size={24} strokeWidth={2.3} aria-hidden /></button>
            <button type="button" onClick={() => setFollow(true)} aria-label="Follow the car" aria-pressed={follow} className={`${round} ${follow ? '!bg-ink !text-on-ink' : ''}`}><Navigation2 size={24} fill="currentColor" aria-hidden /></button>
          </div>
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center p-10 text-center text-[17px] leading-relaxed text-ink-dim">
          {failed ? `The map isn’t available: ${failed}.` : 'Add a Google Maps key (google_maps_key in Panel’s Configuration tab, the same one the weather radar uses) to see the car on a map.'}
        </div>
      )}
      <div className={`absolute left-5 top-5 flex max-w-[70%] flex-col gap-0.5 rounded-[24px] px-5 py-3.5 ${glass}`}>
        {e && e.minutes !== null && <span className="font-display text-[36px] font-semibold leading-none tracking-tight">{e.minutes <= 1 ? 'Arriving' : `${e.minutes} min`}</span>}
        <span className="text-[17px] font-semibold">{where}{speed}</span>
        {e && <span className="text-[17px] text-ink-dim">{[e.arriveAt && clock(e.arriveAt) ? `Home at ${clock(e.arriveAt)}` : null, e.miles !== null ? `${e.miles} mi to go` : null].filter(Boolean).join(', ')}</span>}
        {e?.trafficDelayMin ? <span className="text-[17px] font-semibold text-amber">{e.trafficDelayMin} min of traffic</span> : null}
        {e?.near && <span className="text-[17px] text-ink-dim">Near {e.near}</span>}
        {!t.location && <span className="text-[17px] text-ink-dim">No location from the car yet</span>}
      </div>
      {t.location && <a href={mapsLink(t.location)} target="_blank" rel="noreferrer" className={`absolute bottom-5 left-5 flex h-12 items-center gap-2 rounded-full px-5 text-[17px] font-semibold ${glass}`}><ExternalLink size={19} aria-hidden />Google Maps</a>}
    </section>
  )
}

export function VehiclesPage() {
  const { data } = useHome()
  const { fit } = useBoardFit()
  const missing = useMissing('vehicles')
  if (!data) return null
  const t = missing ? null : data.tesla
  return (
    <DetailLayout title="Tesla" wide subtitle={t ? `Updated ${relativeTime(t.updatedAt)}` : missing ?? 'Teslemetry isn’t in Home Assistant yet'}>
      {t && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[592px_minmax(0,1fr)]">
          <div className="flex flex-col gap-4">
            <div className={`px A carpage ${fit ? '' : 'phone'}`}><CarTile onPage /></div>
            <Card title="Tires" subtitle={`Cold: ${tireLimits(t).rec} psi`}><TireView t={t} /></Card>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <LocationCard t={t} mapsKey={data.mapsKey ?? null} fit={fit} />
            <Card title="Status">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 xl:grid-cols-4">
                {details(t).map(([k, v]) => <div key={k}><dt className="text-[17px] text-ink-dim">{k}</dt><dd className="text-[20px] font-semibold">{v}</dd></div>)}
              </dl>
              <p className="mt-5 text-[17px] text-ink-dim">Panel never wakes {HOME.tesla.name} just to refresh this page. A sleeping car wakes on the first command.</p>
            </Card>
          </div>
        </div>
      )}
    </DetailLayout>
  )
}
