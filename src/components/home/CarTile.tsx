import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Fan, House, LoaderCircle, Lock, LockOpen, Navigation, Plug, TriangleAlert, Zap } from 'lucide-react'
import { HOME } from '../../config/home'
import { useHome } from '../../lib/useHome'
import { PICS } from '../../lib/pics'
import { ChargingSheet } from '../vehicles/ChargingSheet'
import { ClimateSheet } from '../vehicles/ClimateSheet'
import { LiveCarMap } from '../vehicles/LiveCarMap'
import { clock, isCharging, lowTires, useTeslaActions } from '../vehicles/useTesla'
import { useRoadName } from '../vehicles/useRoadName'
import { useBoard } from './board'
import { Go, Quiet } from './bits'
import { CarWindowIcon } from './icons'
import type { Tesla } from '../../types'

// The Tesla on the Home page. The picture is the state: parked, plugged in, charging
// (green light running along the cable into the car), driving (the road moves), or
// Connor on his way home (the live map). Lock, climate, charging and windows are in the
// corner; the dots on the car open the frunk and trunk; the picture opens the Tesla page.

/** When charging reaches the limit, from Teslemetry's "Time to full charge", only if it's still ahead */
export function chargeDoneAt(t: Tesla): string | null {
  if (!isCharging(t) || !t.doneAt) return null
  const ms = Date.parse(t.doneAt)
  return Number.isFinite(ms) && ms > Date.now() + 30_000 ? clock(t.doneAt) : null
}

interface Status { icon: ReactNode; text: string; more?: string; color: string }
const ICON = { size: 22, strokeWidth: 2.3, 'aria-hidden': true } as const

/** The one thing to know about the parked car right now */
function parkedStatus(t: Tesla, waking: boolean, doing: string | null): Status {
  const warn = <TriangleAlert {...ICON} />
  const spin = <LoaderCircle {...ICON} className="spin" />
  if (waking) return { icon: spin, text: doing ?? 'Waking the car…', more: doing ? 'It was asleep, so this takes a moment' : 'Usually 10 to 30 seconds', color: 'var(--dim)' }
  if (doing) return { icon: spin, text: doing, color: 'var(--ink)' }
  const low = lowTires(t)
  if (low.length) return { icon: warn, text: `${low[0].name} tire low`, more: `${low[0].psi} psi${low.length > 1 ? `, and ${low.length - 1} more` : ''}`, color: 'var(--amber)' }
  const open = t.trunkOpen && t.frunkOpen ? 'Trunk and frunk open' : t.trunkOpen ? 'Trunk open' : t.frunkOpen ? 'Frunk open' : null
  const more = [t.windowsVented ? 'Windows vented' : null, t.frunkOpen ? 'The frunk closes by hand' : null].filter(Boolean).join(', ') || undefined
  if (isCharging(t)) {
    const done = chargeDoneAt(t)
    return { icon: <Zap {...ICON} />, text: done ? `${t.chargeLimitPct ?? 'Full'}${t.chargeLimitPct !== null ? '%' : ''} by ${done}` : `Charging to ${t.chargeLimitPct ?? '–'}%`, more: open ?? undefined, color: 'var(--green)' }
  }
  if (open) return { icon: warn, text: open, more, color: 'var(--amber)' }
  const inside = t.insideF !== null ? `${t.insideF}° inside` : null
  if (t.climateOn) {
    const heating = t.targetF !== null && t.insideF !== null ? t.targetF >= t.insideF : true
    return { icon: <Fan {...ICON} />, text: `${heating ? 'Heating' : 'Cooling'} to ${t.targetF ?? '–'}°`, more: inside ?? undefined, color: heating ? 'var(--heat)' : 'var(--cool)' }
  }
  if (t.windowsVented) return { icon: <CarWindowIcon size={22} strokeWidth={2.3} />, text: 'Windows vented', more: inside ?? undefined, color: 'var(--cool)' }
  if (t.plugged) return t.charging === 'no_power'
    ? { icon: warn, text: 'Plugged in, no power', color: 'var(--amber)' }
    : { icon: <Plug {...ICON} />, text: 'Plugged in', more: t.locked === false ? 'Unlocked' : undefined, color: 'var(--cool)' }
  // Names home and your own Home Assistant zones (like Work), never any other place the car is parked
  const where = t.atHome ? 'Home' : t.zone ? `At ${t.zone}` : null
  if (t.locked === false) return { icon: <LockOpen {...ICON} />, text: 'Unlocked', more: [where, inside].filter(Boolean).join(', ') || undefined, color: 'var(--amber)' }
  return { icon: <Lock {...ICON} />, text: t.locked ? 'Locked' : t.online ? 'Parked' : 'Asleep', more: [where, inside].filter(Boolean).join(', ') || undefined, color: 'var(--dim)' }
}

const FLOW = 'M403 203 C397 262 392 318 372 344 C352 366 300 378 180 398 S20 432 -130 456' // from the car's port to the wall

/** `onPage`: on the Tesla page the big map sits beside it, so the car itself stays in the picture */
export function CarTile({ onPage = false }: { onPage?: boolean }) {
  const { data } = useHome()
  const { fit, page } = useBoard()
  const { act, waking, busy } = useTeslaActions()
  const navigate = useNavigate()
  const [panel, setPanel] = useState<'climate' | 'charging' | null>(null)
  const [mapFailed, setMapFailed] = useState(false)
  const road = useRoadName(data?.tesla, data?.mapsKey ?? null)
  if (!data) return null
  const t = data.tesla
  if (!t) {
    return (
      <section className="tile t-car" aria-label="Tesla">
        <div className="stage" />
        <div className="car off"><img src={PICS.car} alt="" /></div>
        <div className="tt"><Go to="/vehicles">Tesla</Go></div>
        <Quiet title="Not connected yet" line="Its page says what to set up" />
      </section>
    )
  }

  const e = t.enRouteHome
  const moving = t.driving || !!e
  const charging = !moving && isCharging(t)
  const plugged = !moving && t.plugged && !charging
  const vented = t.windowsVented === true
  const unlocked = t.locked === false

  // Trunk, frunk and windows wait for the car to report the change instead of changing
  // the picture first, so what's shown is what the car says.
  const doing = busy('trunk') ? (t.trunkOpen ? 'Closing the trunk…' : 'Opening the trunk…')
    : busy('frunk') ? 'Opening the frunk…'
    : busy('vent') ? (vented ? 'Closing the windows…' : 'Venting the windows…')
    : null

  const tapLock = () => void act(unlocked ? 'lock' : 'unlock', {}, { locked: !unlocked })
  const tapFan = () => {
    if (t.climateOn) setPanel('climate')
    else if (!waking) void act('climate_on', {}, t.online ? { climateOn: true } : undefined)
  }
  const tapVent = () => { if (!busy('vent')) void act(vented ? 'vent_close' : 'vent', {}, undefined, { key: 'vent', done: (c) => c.windowsVented === !vented }) }
  const tapTrunk = () => {
    if (busy('trunk')) return
    const close = t.trunkOpen === true
    void act(close ? 'trunk_close' : 'trunk', {}, undefined, { key: 'trunk', done: (c) => c.trunkOpen === !close })
  }
  const tapFrunk = () => { if (!busy('frunk') && !t.frunkOpen) void act('frunk', {}, undefined, { key: 'frunk', done: (c) => c.frunkOpen === true }) }

  const buttons = (
    <div className="carbtns">
      <button type="button" className={`rb${unlocked ? ' on amber' : ''}`} disabled={t.locked === null} aria-label={unlocked ? 'Unlocked. Lock the car' : 'Locked. Unlock the car'} onClick={tapLock}>
        {unlocked ? <LockOpen size={26} strokeWidth={2.1} aria-hidden /> : <Lock size={26} strokeWidth={2.1} aria-hidden />}
      </button>
      <button type="button" className={`rb${t.climateOn ? ' on blow' : waking ? ' busy' : ''}`} aria-busy={waking} aria-label={t.climateOn ? 'Climate is on. Open its controls' : 'Start the car’s climate'} onClick={tapFan}><Fan size={26} strokeWidth={2.1} aria-hidden /></button>
      <button type="button" className={`rb${charging ? ' on green' : ''}`} aria-label="Charging" onClick={() => setPanel('charging')}><Zap size={26} strokeWidth={2.1} aria-hidden /></button>
      <button type="button" className={`rb${vented ? ' on' : busy('vent') ? ' busy' : ''}`} disabled={t.windowsVented == null} aria-pressed={vented} aria-busy={busy('vent')} aria-label={vented ? 'Windows are vented. Close them' : 'Vent the windows'} onClick={tapVent}><CarWindowIcon size={26} strokeWidth={2.1} /></button>
    </div>
  )
  const sheets = (
    <>
      {panel === 'climate' && <ClimateSheet t={t} act={act} onClose={() => setPanel(null)} />}
      {panel === 'charging' && <ChargingSheet t={t} act={act} onClose={() => setPanel(null)} />}
    </>
  )
  const openPage = () => navigate('/vehicles')
  const name = onPage ? <span className="go">{HOME.tesla.name}</span> : <Go to="/vehicles" label={`${HOME.tesla.name}, Tesla page`}>{HOME.tesla.name}</Go>

  if (moving) {
    const mapsKey = data.mapsKey ?? null
    const showMap = !!e && !!mapsKey && !mapFailed && !onPage
    const min = e?.minutes ?? null
    const near = min !== null && min <= 1
    const since = t.drive?.startedAt ? Math.max(0, Math.round((Date.now() - Date.parse(t.drive.startedAt)) / 60_000)) : null
    const far = t.drive?.miles != null ? `${t.drive.miles < 10 ? t.drive.miles : Math.round(t.drive.miles)} mi so far` : null
    const sub = e
      ? near ? 'Almost there' : [e.miles !== null ? `${e.miles} mi to go` : null, road].filter(Boolean).join(' on ').replace(/^on /, '')
      : [since !== null ? `${since} min` : null, far].filter(Boolean).join(', ')
    const at = e?.arriveAt ? clock(e.arriveAt) : null
    return (
      <section className="tile t-car trip" aria-label={e ? `Tesla, ${HOME.tesla.driver} is on the way home` : 'Tesla, driving'}>
        {showMap ? (
          <>
            {/* The Home page's map rests while the Calendar page is showing */}
            <LiveCarMap t={t} mapsKey={mapsKey!} mode="card" follow={page === 0} onError={() => setMapFailed(true)} className="carmap"
              pad={fit ? { top: 104, right: 48, bottom: 48, left: 252 } : { top: 76, right: 48, bottom: 178, left: 190 }} />
            <div className="veil" />
          </>
        ) : (
          <>
            <div className="stage" />
            <div className={t.speedMph === 0 ? 'road still' : 'road'} aria-hidden>
              <div className="rdm"><div className="lanes"><div className="ln" style={{ left: 0 }} /><div className="ln d" style={{ left: 118 }} /><div className="ln d" style={{ left: 238 }} /><div className="ln" style={{ left: 357 }} /></div></div>
              <svg viewBox="0 0 580 370" width="580" height="370" className="under"><defs><filter id="car-dsh" x="-40%" y="-60%" width="180%" height="220%"><feGaussianBlur stdDeviation="14" /></filter></defs><polygon points="250,350 530,236 317,182 40,296" className="cshadow" opacity=".62" filter="url(#car-dsh)" /></svg>
              <img className="body" src={PICS.carDriving} alt="" />
              <div className="rim" style={{ transform: 'matrix(0.41266,0.08771,-0.12994,0.61134,236.391,245.249)' }}><img src={PICS.rimFront} alt="" /></div>
              <div className="rim" style={{ transform: 'matrix(0.36298,0.07715,-0.11939,0.56167,503.794,143.625)' }}><img src={PICS.rimRear} alt="" /></div>
            </div>
          </>
        )}
        {!onPage && <button type="button" className="wxall" aria-label="Open the big live map" onClick={openPage} />}
        <div className="tt">
          <div className="namerow">{name}<span className="dim pct">{t.batteryPct ?? '–'}%</span></div>
          {e
            ? near ? <div className="g arriving">Arriving</div>
              : min !== null ? <div className="bigrow"><span className="big">{min}</span><span className="g unit">min</span></div>
              : <div className="g arriving soon">On the way</div>
            : <div className="bigrow"><span className="big">{t.speedMph ?? '–'}</span><span className="g unit">mph</span></div>}
          <div className="under1">{e ? (at ? `Home at ${at}` : 'Home') : road ?? ''}</div>
        </div>
        <div className="carfoot">
          <div className="l1" style={{ color: 'var(--go)' }}>{e ? <House size={23} strokeWidth={2.3} aria-hidden /> : <Navigation {...ICON} />}<span>{HOME.tesla.driver} is {e ? 'on the way home' : 'driving'}</span></div>
          {sub && <div className="l2 dim">{sub}</div>}
        </div>
        {buttons}
        {sheets}
      </section>
    )
  }

  const st = parkedStatus(t, waking, doing)
  const spot = (side: 'frunk' | 'trunk', open: boolean, tap: () => void) => {
    const at = busy(side) ? (side === 'trunk' && t.trunkOpen ? 'Closing…' : 'Opening…') : null
    const Name = side === 'frunk' ? 'Frunk' : 'Trunk'
    if (at || open) return <button type="button" className={`openp ${side}${at ? ' wait' : ''}`} aria-label={at ?? (side === 'trunk' ? 'Trunk open. Close it' : 'Frunk open')} onClick={tap}>{at ?? `${Name} open`}</button>
    return <button type="button" className={`spot ${side}`} aria-label={`Open the ${side}`} onClick={tap}><i /></button>
  }
  return (
    <section className={`tile t-car${charging ? ' chg' : plugged ? ' plug' : ''}`} aria-label="Tesla">
      <div className="stage" />
      <div className="wash" />
      <div className="car">
        <svg viewBox="0 0 670 445" aria-hidden="true"><defs><filter id="car-sh" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="13" /></filter></defs><polygon points="20,222 200,300 322,356 430,350 690,300 690,230 300,180" className="cshadow" opacity=".62" filter="url(#car-sh)" /></svg>
        {/* Plugged in or charging: the handle is in and the port open. Otherwise the port is closed */}
        <img src={charging || plugged ? PICS.carPlug : PICS.car} alt={`${HOME.tesla.name}, ${st.text}`} />
        {(charging || plugged) && <svg viewBox="0 0 670 445" aria-hidden="true"><path className="cable" d={FLOW} /><path className="puls b" pathLength={100} d={FLOW} /><path className="puls" pathLength={100} d={FLOW} /></svg>}
        {!onPage && <button type="button" className="carpic" aria-label="Open the Tesla page" onClick={openPage} />}
        {spot('frunk', t.frunkOpen === true, tapFrunk)}
        {spot('trunk', t.trunkOpen === true, tapTrunk)}
      </div>
      <div className="tt">
        {name}
        <div className="big" style={{ marginTop: 12, color: (t.batteryPct ?? 100) < 20 && !charging ? 'var(--red)' : undefined }}>{t.batteryPct ?? '–'}%</div>
        {t.rangeMi !== null && <div className="dim" style={{ fontSize: 20, marginTop: 8 }}>{t.rangeMi} mi</div>}
      </div>
      <div className="carstate" role="status">
        <div className="l1" style={{ color: st.color }}>{st.icon}<span>{st.text}</span></div>
        {st.more && <div className="l2 dim">{st.more}</div>}
      </div>
      {buttons}
      {sheets}
    </section>
  )
}
