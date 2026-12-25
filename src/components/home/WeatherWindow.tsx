import { useEffect, useMemo, useRef, useState } from 'react'
import { Sunrise, Sunset, X } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { isTonight, skyNow, tonightSky } from '../../lib/sky'
import { useDark } from '../../lib/theme'
import { dayStart, nextTide, tideAt, tideText, toTides } from '../../lib/tides'
import type { Tides, Weather, WeatherHour } from '../../types'
import { WeatherIcon } from '../WeatherIcon'
import { RadarFull, RadarMini } from '../weather/RadarView'
import { useBoard } from './board'
import { Arc, Cloud, Falling, clockAt, skyLook, sunPath } from './skies'
import { localDay, useMinute } from './WeatherTile'

// The weather window: one day at a time under its own sky, hour by hour, with the week,
// the day's numbers (tap one and the hours show it instead of the temperature), the live
// rain radar and the tides.

const HOUR = 3_600_000
const hourLabel = (t: number) => { const h = new Date(t).getHours(); return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}` }
const inches = (n?: number) => (n && n >= 0.05 ? `${n.toFixed(1)} in` : '')
const uvWord = (n: number) => (n < 3 ? 'low' : n < 6 ? 'moderate' : n < 8 ? 'high' : 'very high')
const airWord = (n: number) => (n <= 50 ? 'good' : n <= 100 ? 'moderate' : n <= 150 ? 'sensitive' : 'unhealthy')

interface Fact { name: string; value: string; unit?: string; hour: (h: WeatherHour) => string | null }

function factsOf(w: Weather, day: number): Fact[] {
  const n = (v: number | undefined, unit = '') => (v === undefined ? null : `${Math.round(v)}${unit}`)
  const hum = (h: WeatherHour) => n(h.humidityPct, '%'), dew = (h: WeatherHour) => n(h.dewF, '°')
  const wind = (h: WeatherHour) => n(h.windMph, ' mph'), gust = (h: WeatherHour) => n(h.gustMph, ' mph'), uv = (h: WeatherHour) => n(h.uvIndex)
  if (day === 0) {
    const c = w.current
    return [
      { name: 'Humidity', value: `${c.humidityPct}%`, hour: hum },
      { name: 'Dew point', value: `${c.dewPointF}°`, hour: dew },
      c.aqi !== null ? { name: 'Air', value: `${c.aqi}`, unit: airWord(c.aqi), hour: (h) => n(h.aqi) }
        : { name: 'Rain', value: `${c.rainChancePct}%`, unit: inches(w.daily[0]?.rainIn), hour: (h) => `${h.rainChancePct}%` },
      { name: 'Wind', value: `${c.windMph}`, unit: `mph ${c.windDir}`, hour: wind },
      ...(c.gustMph ?? w.daily[0]?.gustMph) !== undefined ? [{ name: 'Gusts', value: `${c.gustMph ?? w.daily[0].gustMph}`, unit: 'mph', hour: gust }] : [],
      ...c.uvIndex !== undefined ? [{ name: 'UV', value: `${c.uvIndex}`, unit: uvWord(c.uvIndex), hour: uv }] : [],
    ]
  }
  const d = w.daily[day]
  const avg = d.humidityAvg ?? (d.humidityMin !== undefined && d.humidityMax !== undefined ? Math.round((d.humidityMin + d.humidityMax) / 2) : undefined)
  return [
    ...avg !== undefined ? [{ name: 'Humidity', value: `${avg}%`, hour: hum }] : [],
    ...d.dewPointF !== undefined ? [{ name: 'Dew point', value: `${d.dewPointF}°`, hour: dew }] : [],
    { name: 'Rain', value: inches(d.rainIn).replace(' in', '') || 'None', unit: inches(d.rainIn) ? 'in' : '', hour: (h) => `${h.rainChancePct}%` },
    ...d.windMph !== undefined ? [{ name: 'Wind', value: `${d.windMph}`, unit: `mph ${d.windDir ?? ''}`, hour: wind }] : [],
    ...d.gustMph !== undefined ? [{ name: 'Gusts', value: `${d.gustMph}`, unit: 'mph', hour: gust }] : [],
    ...d.uvIndex !== undefined ? [{ name: 'UV', value: `${d.uvIndex}`, unit: uvWord(d.uvIndex), hour: uv }] : [],
  ]
}

export function WeatherWindow({ day: first, tab: firstTab, onClose }: { day: number; tab?: 'radar' | 'tides'; onClose: () => void }) {
  const { data } = useHome()
  const { fit } = useBoard()
  const dark = useDark()
  const now = useMinute()
  const [picked, setDay] = useState(first)
  const [tab, setTab] = useState(firstTab ?? 'radar')
  const [fact, setFact] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => { strip.current?.scrollTo({ left: 0 }) }, [picked])

  const w = data?.weather
  if (!data || !w?.daily.length) return null
  const day = Math.min(picked, w.daily.length - 1), d = w.daily[day], isNow = day === 0
  const sky = skyNow(w, now), path = sunPath(w, now), night = isNow && !path.day
  const look = skyLook(isNow ? sky.icon : d.icon, night, dark)
  const tonight = isTonight(w, now) ? tonightSky(w) : null
  const date = localDay(d.date)

  // The hours: from now on for today, 6 AM to 11 PM for another day
  const all = w.hours ?? []
  const start = isNow ? now - HOUR : date.getTime() + 6 * HOUR
  const hours = all.filter((h) => { const t = Date.parse(h.time); return t > start - (isNow ? 0 : 1) && t < start + (isNow ? 25 : 18) * HOUR })
  const facts = factsOf(w, day)
  const chosen = facts.find((x) => x.name === fact) ?? null
  const wet = hours.some((h) => h.rainChancePct >= 10)

  const lo = Math.min(...w.daily.map((x) => x.lowF)), hi = Math.max(...w.daily.map((x) => x.highF)), span = Math.max(1, hi - lo)
  const rise = d.sunrise ? Date.parse(d.sunrise) : null, set = d.sunset ? Date.parse(d.sunset) : null
  const ends = isNow ? { day: path.day, from: path.from, to: path.to } : rise && set ? { day: true, from: rise, to: set } : null
  const A = ends?.day === false ? Sunset : Sunrise, B = ends?.day === false ? Sunrise : Sunset

  return (
    <div className="scrim" onClick={onClose}>
      <div className="ww" role="dialog" aria-modal aria-label="Weather" onClick={(e) => e.stopPropagation()}>
        <div className={`wtop ${look.tone}`}>
          <div className={`sky ${look.sky}`}><div className="star" /></div>
          <div className="wskybox">
            <Arc w={1200} h={430} cx={800} base={232} rx={222} ry={166} r={78} stroke={6} drab={!!look.fall && isNow} showOrb={isNow ? !look.fall : look.clouds !== 'many'}
              path={isNow ? path : { day: true, from: 0, to: 1, f: isNow ? path.f : 0.5 }} />
            {look.clouds === 'few' && <><Cloud which={1} left={700} top={128} width={246} slow={70} /><Cloud which={2} left={1010} top={118} width={128} slow={90} /></>}
            {look.clouds === 'many' && (
              <div className="gray">
                {look.fall && <Falling kind={look.fall} w={270} h={176} />}
                <Cloud which={2} left={846} top={74} width={190} slow={90} /><Cloud which={1} left={636} top={58} width={320} slow={70} />
              </div>
            )}
            {ends && (
              <>
                <div className="rise" style={{ left: 578, top: 243 }}><A size={22} strokeWidth={2.2} aria-hidden /><span>{ends.day ? 'Sunrise' : 'Sunset'} {clockAt(ends.from)}</span></div>
                <div className="rise" style={{ left: 1022, top: 243 }}><B size={22} strokeWidth={2.2} aria-hidden /><span>{ends.day ? 'Sunset' : 'Sunrise'} {clockAt(ends.to)}</span></div>
              </>
            )}
          </div>
          <div className="wnow">
            <div className="wtitle"><span className="g">{isNow ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</span>
              {isNow && <span className="upd">Updated {clockAt(Date.parse(w.updatedAt))}{w.source && w.source !== 'Open-Meteo' ? `, ${w.source}` : ''}</span>}</div>
            <div className="g wbig">{isNow ? w.current.tempF : d.highF}°</div>
            <div className="wword">{isNow ? sky.condition : d.condition}</div>
            <div className="wline"><span>{isNow ? `Feels like ${w.current.feelsLikeF}°` : d.rainChancePct >= 10 ? `${d.rainChancePct}% chance of rain` : 'No rain expected'}</span><span className="hi">High {d.highF}°</span><span className="lo">Low {d.lowF}°</span></div>
          </div>
          <button type="button" className="rb glass wclose" aria-label="Close" onClick={onClose}><X size={26} strokeWidth={2.3} aria-hidden /></button>
          <div ref={strip} className={`hrs glass${wet ? '' : ' dry'}`} aria-label={chosen ? `${chosen.name} by the hour` : 'Temperature by the hour'}>
            {hours.map((h, i) => (
              <div key={h.time} className="hh">
                <span>{isNow && i === 0 ? 'Now' : hourLabel(Date.parse(h.time))}</span>
                <WeatherIcon kind={isNow && i === 0 ? sky.icon : h.icon} size={38} />
                <span className="v">{chosen ? (isNow && i === 0 ? `${chosen.value}${chosen.unit?.startsWith('mph') ? ' mph' : ''}` : chosen.hour(h) ?? '–') : `${isNow && i === 0 ? w.current.tempF : h.tempF}°`}</span>
                {h.rainChancePct >= 10 && <span className="rn">{h.rainChancePct}%</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="wweek" role="group" aria-label="The week">
          {w.daily.slice(0, 7).map((x, i) => {
            const dt = localDay(x.date)
            return (
              <button key={x.date} type="button" className={i === day ? 'wday on' : 'wday'} aria-pressed={i === day} onClick={() => setDay(i)}
                aria-label={`${i ? dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : 'Today'}, high ${x.highF}, low ${x.lowF}`}>
                <span className="n">{i ? dt.toLocaleDateString('en-US', { weekday: 'long' }) : tonight ? 'Tonight' : 'Today'}</span>
                <WeatherIcon kind={i === 0 && tonight ? tonight.icon : x.icon} size={42} />
                <span className="r">{x.rainChancePct >= 10 ? `${x.rainChancePct}%` : ''}{x.rainChancePct >= 10 && inches(x.rainIn) && <span className="wideonly">, {inches(x.rainIn)}</span>}</span>
                <span className="lo2">{x.lowF}°</span>
                <span className="rng"><i style={{ left: `${((x.lowF - lo) / span) * 100}%`, width: `${Math.max(6, ((x.highF - x.lowF) / span) * 100)}%` }} /></span>
                <span className="hi2">{x.highF}°</span>
              </button>
            )
          })}
        </div>

        <div className="wfacts">
          {facts.map((x) => {
            const can = hours.some((h) => x.hour(h) !== null), on = chosen?.name === x.name
            return (
              <button key={x.name} type="button" className={on ? 'fact on' : 'fact'} aria-pressed={on} disabled={!can} onClick={() => setFact(on ? null : x.name)} aria-label={`${x.name} ${x.value} ${x.unit ?? ''}. Show it hour by hour`}>
                <span className="q">{x.name}</span><span className="v"><b>{x.value}</b>{x.unit && <span className="q">{x.unit}</span>}</span>
              </button>
            )
          })}
        </div>

        <div className="panel2">
          {tab === 'radar'
            ? <RadarMini lat={w.lat ?? 33.427} lon={w.lon ?? -117.612} mapsKey={data.mapsKey ?? null} paused={full} onOpen={() => setFull(true)} />
            : <TidePanel tides={data.tides} now={now} day={day} />}
          <div className="segs" role="tablist" aria-label="Radar or tides">
            <button type="button" role="tab" aria-selected={tab === 'radar'} className={tab === 'radar' ? 'seg on' : 'seg'} onClick={() => setTab('radar')}>Radar</button>
            <button type="button" role="tab" aria-selected={tab === 'tides'} className={tab === 'tides' ? 'seg on' : 'seg'} onClick={() => setTab('tides')}>Tides</button>
          </div>
        </div>
        {!fit && <div style={{ height: 24 }} />}
      </div>
      {full && <RadarFull lat={w.lat ?? 33.427} lon={w.lon ?? -117.612} mapsKey={data.mapsKey ?? null} place={w.location} onClose={() => setFull(false)} />}
    </div>
  )
}

/** The day's tide from 6 AM to 11 PM, with its highs and lows and where it is now (NOAA) */
function TidePanel({ tides, now, day }: { tides: Tides | null | undefined; now: number; day: number }) {
  const all = useMemo(() => (tides ? toTides(tides.events) : []), [tides])
  const W = 482, H = 224, t0 = dayStart(now, day) + 6 * HOUR, t1 = t0 + 17 * HOUR
  const X = (t: number) => ((t - t0) / (t1 - t0)) * W
  // The same scale all week, so days compare at a glance
  const week = all.filter((e) => e.t > now - 24 * HOUR && e.t < now + 8 * 24 * HOUR).map((e) => e.ft)
  const lo = Math.min(0, ...week), hi = Math.max(5.5, ...week), Y = (ft: number) => 206 - ((ft - lo) / (hi - lo)) * 70
  const pts: string[] = []
  for (let i = 0; i <= 80; i++) { const x = (i * W) / 80, h = tideAt(all, t0 + (x / W) * (t1 - t0)); if (h !== null) pts.push(`${x.toFixed(1)} ${Y(h).toFixed(1)}`) }
  if (pts.length < 40) return <div className="tide"><div className="tidenote"><b>No tides for this day</b><span className="dim">They come from NOAA and show up by themselves</span></div></div>
  const h = tideAt(all, now), next = nextTide(all, now), isNow = day === 0 && now >= t0 && now <= t1 && h !== null
  let lastEnd = -99
  const marks = all.filter((e) => e.t > t0 && e.t < t1).flatMap((e) => {
    const x = X(e.t), at = x < 70 ? 20 : x > W - 70 ? W - 20 : x, left = at === 20 ? 20 : at === W - 20 ? W - 120 : at - 50
    if (left < lastEnd + 8) return []
    lastEnd = left + 100
    return [{ e, at, side: at === 20 ? 'left' : at === W - 20 ? 'right' : 'center' }] as const
  })
  return (
    <div className="tide" role="img" aria-label={`Tides. ${all.filter((e) => e.t > t0 && e.t < t1).map((e) => `${e.high ? 'High' : 'Low'} ${tideText(e)} at ${clockAt(e.t)}`).join(', ')}`}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} preserveAspectRatio="none" aria-hidden="true">
        <path d={`M${pts.join('L')}L${W} ${H}L0 ${H}Z`} fill="var(--irr)" fillOpacity=".34" /><path d={`M${pts.join('L')}`} fill="none" stroke="var(--irr)" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {isNow && <div className="tidenow" style={{ left: `${(X(now) / W) * 100}%`, top: `${(Y(h) / H) * 100}%` }} />}
      {marks.map(({ e, at, side }) => (
        <div key={e.t} className={`tidemark ${side}`} style={{ left: `${(at / W) * 100}%` }}><div>{clockAt(e.t)}</div><div className="dim" style={!e.high && e.ft < 0 ? { color: 'var(--amber)' } : undefined}>{e.high ? 'High' : 'Low'} {tideText(e)}</div></div>
      ))}
      {day === 0 && h !== null && <div className="tideword">Now {h.toFixed(1)} ft, {next?.high ? 'rising' : 'falling'}</div>}
    </div>
  )
}
