import { useEffect, useState } from 'react'
import { Droplet, Radar } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { skyNow } from '../../lib/sky'
import { useDark } from '../../lib/theme'
import { WeatherIcon } from '../WeatherIcon'
import { useBoard } from './board'
import { Quiet } from './bits'
import { Arc, Cloud, Falling, clockAt, skyLook, sunPath } from './skies'

/** The time, re-read every minute (the sun moves, days turn over) */
export function useMinute() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    const wake = () => { if (!document.hidden) setNow(Date.now()) }
    document.addEventListener('visibilitychange', wake)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', wake) }
  }, [])
  return now
}

/** "2026-12-24" as that local day */
export const localDay = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d) }
/** Under this the chance of rain isn't worth a second look */
export const RAIN_MIN = 20

// The weather on the Home page: now, today's high and low, the sun or moon on its path, and
// the next six days. Tapping anywhere opens the weather window; a day opens it on that day.
export function WeatherTile() {
  const { data } = useHome()
  const { open } = useBoard()
  const dark = useDark()
  const now = useMinute()
  const w = data?.weather
  if (!data) return null
  if (!w) return <section className="tile t-wx deep" aria-label="Weather"><div className="sky over" /><Quiet title="No weather right now" line="It comes back by itself" /></section>

  const sky = skyNow(w, now), path = sunPath(w, now)
  const look = skyLook(sky.icon, !path.day, dark)
  const show = (day: number, tab?: 'radar') => () => open({ kind: 'weather', day, tab })
  const today = w.daily[0]
  const rain = today?.rainChancePct ?? 0
  return (
    <section className={`tile t-wx ${look.tone}`} aria-label="Weather">
      <div className={`sky ${look.sky}`}><div className="star" /></div>
      <div className="skybox">
        <Arc w={471} h={412} cx={327} base={214} rx={83} ry={102} r={54} stroke={5} path={path} drab={!!look.fall} showOrb={!look.fall} />
        {look.clouds === 'few' && <Cloud which={1} left={262} top={156} width={128} slow={70} />}
        {look.clouds === 'many' && (
          <div className="gray">
            {look.fall && <Falling kind={look.fall} w={112} h={86} />}
            <Cloud which={2} left={352} top={148} width={96} slow={90} />
            <Cloud which={1} left={246} top={128} width={162} slow={70} />
          </div>
        )}
        <div className="rise" style={{ left: 244, top: 221 }}><span>{clockAt(path.from)}</span></div>
        <div className="rise" style={{ left: 410, top: 221 }}><span>{clockAt(path.to)}</span></div>
      </div>
      <button type="button" className="wxall" aria-label={`Weather. ${w.current.tempF} degrees, ${sky.condition}. High ${w.today.highF}, low ${w.today.lowF}. Open the weather window`} onClick={show(0)} />
      <div className="wxnow">
        <div className="big">{w.current.tempF}°</div>
        <div className="l1">{sky.condition}</div>
        <div className="l1 hl"><span className="hi">High {w.today.highF}°</span><span className="lo">Low {w.today.lowF}°</span></div>
        {rain >= RAIN_MIN && <div className="l1 rn"><Droplet size={19} strokeWidth={2.3} aria-hidden /><span>{rain}% today</span></div>}
      </div>
      <button type="button" className="rb radarb" aria-label="Radar" onClick={show(0, 'radar')}><Radar size={26} strokeWidth={2} aria-hidden /></button>
      <div className={look.tone === 'deep' ? 'fc fcn' : 'fc'}>
        {w.daily.slice(1, 7).map((d, i) => {
          const day = localDay(d.date)
          return (
            <button key={d.date} type="button" className="fd" onClick={show(i + 1)}
              aria-label={`${day.toLocaleDateString('en-US', { weekday: 'long' })}. ${d.condition ?? ''}, high ${d.highF}, low ${d.lowF}${d.rainChancePct >= RAIN_MIN ? `, ${d.rainChancePct} percent chance of rain` : ''}`}>
              <span>{day.toLocaleDateString('en-US', { weekday: 'short' })}</span>
              <WeatherIcon kind={d.icon} size={44} />
              <span className="hl"><span className="hi">{d.highF}</span> <span className="lo">{d.lowF}</span></span>
              {d.rainChancePct >= RAIN_MIN && <span className="rn">{d.rainChancePct}%</span>}
            </button>
          )
        })}
      </div>
    </section>
  )
}
