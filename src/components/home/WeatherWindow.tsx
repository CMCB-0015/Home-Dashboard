import { useEffect, useMemo, useRef, useState } from 'react'
import { Sunrise, Sunset, X } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { isTonight, skyNow, tonightSky } from '../../lib/sky'
import { useDark } from '../../lib/theme'
import { dayStart, nextTide, tideAt, tideText, toTides, type Tide } from '../../lib/tides'
import type { Weather, WeatherHour } from '../../types'
import { WeatherIcon } from '../WeatherIcon'
import { RadarFull, RadarMini } from '../weather/RadarView'
import { useBoard } from './board'
import { Arc, Cloud, Falling, clockAt, skyLook, sunPath } from './skies'
import { localDay, useMinute } from './WeatherTile'

// The weather window: one day at a time under its own sky, hour by hour, with the week,
// the day's numbers (tap one and the hours show it instead of the temperature), the live
// rain radar and the tides. On Tides the week turns into the week's tides.

const HOUR = 3_600_000
/** Rain in inches the way the window writes it: .04, .35, 1.2 */
const amt = (n: number) => (n >= 0.995 ? n.toFixed(1) : n.toFixed(2).replace(/^0/, ''))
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
  const [tab, setTab] = useState<'radar' | 'rain' | 'tides'>(firstTab ?? 'radar')
  const [fact, setFact] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  const sea = useMemo(() => toTides(data?.tides?.events ?? []), [data?.tides])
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
  const wet = hours.some((h) => h.rainChancePct >= 10 || h.rainIn >= 0.01)

  // The tides follow the same days as the weather. Until NOAA has sent them the week keeps its weather
  const days = w.daily.slice(0, 7).map((x) => localDay(x.date).getTime())
  const tidal = tab === 'tides' && days.some((t) => tideAt(sea, t + 12 * HOUR) !== null)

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
                {h.rainIn >= 0.01
                  ? <span className="rn amt"><i className="rbar" style={{ height: `${Math.round(3 + Math.min(1, h.rainIn / 0.3) * 17)}px` }} aria-hidden />{amt(h.rainIn)}<span className="u"> in</span></span>
                  : h.rainChancePct >= 10 && <span className="rn">{h.rainChancePct}%</span>}
              </div>
            ))}
          </div>
        </div>

        {fit && tidal ? <TideWeek all={sea} now={now} days={days} day={day} onDay={setDay} /> : <div className="wweek" role="group" aria-label="The week">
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
        </div>}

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
          {tab === 'rain' ? <RainPanel w={w} now={now} /> : tab === 'radar'
            ? <RadarMini lat={w.lat ?? 33.427} lon={w.lon ?? -117.612} mapsKey={data.mapsKey ?? null} paused={full} onOpen={() => setFull(true)} />
            : <TidePanel all={sea} now={now} t0={date.getTime()} />}
          <div className="segs" role="tablist" aria-label="Radar, rain or tides">
            <button type="button" role="tab" aria-selected={tab === 'radar'} className={tab === 'radar' ? 'seg on' : 'seg'} onClick={() => setTab('radar')}>Radar</button>
            <button type="button" role="tab" aria-selected={tab === 'rain'} className={tab === 'rain' ? 'seg on' : 'seg'} onClick={() => setTab('rain')}>Rain</button>
            <button type="button" role="tab" aria-selected={tab === 'tides'} className={tab === 'tides' ? 'seg on' : 'seg'} onClick={() => setTab('tides')}>Tides</button>
          </div>
        </div>
        {!fit && tidal && <TideWeek all={sea} now={now} days={days} day={day} onDay={setDay} />}
        {!fit && <div style={{ height: 24 }} />}
      </div>
      {full && <RadarFull lat={w.lat ?? 33.427} lon={w.lon ?? -117.612} mapsKey={data.mapsKey ?? null} place={w.location} onClose={() => setFull(false)} />}
    </div>
  )
}

/** One scale for the whole week, so days compare at a glance: 0 at the lowest water, 1 at the highest */
function weekScale(all: Tide[], now: number) {
  const ft = all.filter((e) => e.t > now - 24 * HOUR && e.t < now + 8 * 24 * HOUR).map((e) => e.ft)
  const lo = Math.min(0, ...ft), hi = Math.max(5.5, ...ft)
  return (h: number) => (h - lo) / (hi - lo)
}

/** The tide's line between two moments in a W wide picture, and the beach it uncovers below the 0 ft mark */
function tideCurve(all: Tide[], t0: number, t1: number, W: number, Y: (ft: number) => number, steps: number) {
  const line: string[] = [], bare: string[] = []
  for (let i = 0; i <= steps; i++) {
    const h = tideAt(all, t0 + (i / steps) * (t1 - t0)), x = ((i / steps) * W).toFixed(1)
    if (h !== null) { line.push(`${x} ${Y(h).toFixed(1)}`); bare.push(`${x} ${Y(Math.min(h, 0)).toFixed(1)}`) }
  }
  return line.length > steps / 2 ? { line: `M${line.join('L')}`, bare: `M0 ${Y(0).toFixed(1)}L${bare.join('L')}L${W} ${Y(0).toFixed(1)}Z` } : null
}

/** The next seven days of tides: each day's curve with its highest high and lowest low. Tap a day to open it (NOAA) */
function TideWeek({ all, now, days, day, onDay }: { all: Tide[]; now: number; days: number[]; day: number; onDay: (d: number) => void }) {
  const W = 200, H = 44, scale = weekScale(all, now), Y = (ft: number) => 40 - scale(ft) * 36
  return (
    <div className="wweek tides" role="group" aria-label="The week’s tides">
      {days.map((t0, i) => {
        const t1 = dayStart(t0, 1), today = now >= t0 && now < t1, own = all.filter((e) => e.t >= t0 && e.t < t1)
        const high = own.filter((e) => e.high).sort((a, b) => b.ft - a.ft)[0], low = own.filter((e) => !e.high).sort((a, b) => a.ft - b.ft)[0]
        const curve = tideCurve(all, t0, t1, W, Y, 48), h = today ? tideAt(all, now) : null
        const name = today ? 'Today' : new Date(t0).toLocaleDateString('en-US', { weekday: 'long' })
        return (
          <button key={t0} type="button" className={i === day ? 'wday on' : 'wday'} aria-pressed={i === day} onClick={() => onDay(i)}
            aria-label={`${name}: ${[high, low].flatMap((e) => (e ? `${e.high ? 'high' : 'low'} ${tideText(e)} at ${clockAt(e.t)}` : [])).join(', ') || 'no tides yet'}`}>
            <span className="n">{name}</span>
            <span className="tw">
              {curve && (
                <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
                  <path d={`${curve.line}L${W} ${H}L0 ${H}Z`} fill="var(--irr)" fillOpacity=".26" /><path d={curve.bare} fill="var(--amber)" fillOpacity=".75" />
                  <path d={curve.line} fill="none" stroke="var(--irr)" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                </svg>
              )}
              {h !== null && <i style={{ left: `${((now - t0) / (t1 - t0)) * 100}%`, top: `${(Y(h) / H) * 100}%` }} />}
            </span>
            {[high, low].map((e, k) => (
              <span key={k} className="tv">{e ? <><b className={!e.high && e.ft < 0 ? 'minus' : undefined}>{e.high ? 'High' : 'Low'} {tideText(e).replace(' ft', '')}<span className="wideonly"> ft</span></b><span>{clockAt(e.t)}</span></> : <b>–</b>}</span>
            ))}
          </button>
        )
      })}
    </div>
  )
}

/** The day's tide from midnight to midnight, with its highs and lows and where it is now (NOAA) */
function TidePanel({ all, now, t0 }: { all: Tide[]; now: number; t0: number }) {
  const W = 482, H = 224, t1 = dayStart(t0, 1), LABEL = 104
  const X = (t: number) => ((t - t0) / (t1 - t0)) * W, scale = weekScale(all, now), Y = (ft: number) => 206 - scale(ft) * 66
  const curve = tideCurve(all, t0, t1, W, Y, 96)
  if (!curve) return <div className="tide"><div className="tidenote"><b>No tides for this day</b><span className="dim">They come from NOAA and show up by themselves</span></div></div>
  const h = now >= t0 && now < t1 ? tideAt(all, now) : null, next = nextTide(all, now)
  // A day has three or four; a fifth, right at midnight, belongs to the day beside it
  const own = all.filter((e) => e.t >= t0 && e.t < t1)
  while (own.length > 4) own.splice(own[0].t - t0 < t1 - own[own.length - 1].t ? 0 : own.length - 1, 1)
  // Each label sits over its own high or low, nudged sideways where two would touch
  const at = own.map((e) => Math.min(W - 12 - LABEL / 2, Math.max(12 + LABEL / 2, X(e.t))))
  for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + LABEL + 6)
  for (let i = at.length - 1; i >= 0; i--) at[i] = Math.min(at[i], i === at.length - 1 ? W - 12 - LABEL / 2 : at[i + 1] - LABEL - 6)
  return (
    <div className="tide" role="img" aria-label={`Tides. ${own.map((e) => `${e.high ? 'High' : 'Low'} ${tideText(e)} at ${clockAt(e.t)}`).join(', ')}`}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} preserveAspectRatio="none" aria-hidden="true">
        <path d={`${curve.line}L${W} ${H}L0 ${H}Z`} fill="var(--irr)" fillOpacity=".34" /><path d={curve.bare} fill="var(--amber)" fillOpacity=".7" />
        <path d={curve.line} fill="none" stroke="var(--irr)" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {h !== null && <div className="tidenow" style={{ left: `${(X(now) / W) * 100}%`, top: `${(Y(h) / H) * 100}%` }} />}
      {own.map((e, i) => (
        <div key={e.t} className={h !== null && e.t < now ? 'tidemark past' : 'tidemark'} style={{ left: `${(at[i] / W) * 100}%` }}><div className={!e.high && e.ft < 0 ? 'minus' : undefined}><span className="wideonly">{e.high ? 'High' : 'Low'} </span>{tideText(e)}</div><div className="dim">{clockAt(e.t)}</div></div>
      ))}
      <div className="tideword">{h !== null ? `Now ${h > -0.05 ? Math.abs(h).toFixed(1) : `−${(-h).toFixed(1)}`} ft, ${next?.high ? 'rising' : 'falling'}` : new Date(t0).toLocaleDateString('en-US', { weekday: 'long' })}</div>
    </div>
  )
}

/** The Rain tab (2.3.0): the last 24 hours (Open-Meteo's estimate), a Now line, then the next 24
 * hours of forecast, with both totals. Press and hold anywhere on it to read an hour; the reading
 * goes away on release. */
function RainPanel({ w, now }: { w: Weather; now: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ W: 482, H: 224 })
  const [held, setHeld] = useState<number | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ W: el.clientWidth || 482, H: el.clientHeight || 224 }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const { W, H } = size
  const B1 = H - 38, B0 = Math.max(112, B1 - 86)
  const thisHour = Math.floor(now / HOUR) * HOUR
  const past = (w.rainPast ?? []).map((x) => ({ t: Date.parse(x.time), v: x.inches, pop: null as number | null, past: true }))
    .filter((x) => x.t < thisHour && x.t >= thisHour - 24 * HOUR)
  const next = (w.hours ?? []).map((h) => ({ t: Date.parse(h.time), v: h.rainIn, pop: h.rainChancePct as number | null, past: false }))
    .filter((x) => x.t >= thisHour && x.t < thisHour + 24 * HOUR)
  const all = [...past, ...next]
  if (!all.length) return <div className="rainp"><div className="rnote">No rain hours to show yet</div></div>
  const top = Math.max(0.1, ...all.map((x) => x.v)), bw = W / all.length
  const sumPast = past.reduce((a, x) => a + x.v, 0), sumNext = next.reduce((a, x) => a + x.v, 0)
  const xNow = past.length * bw
  const yOf = (v: number) => B1 - Math.max(3, (v / top) * (B1 - B0))
  const chance = next.map((x, i) => `${(xNow + (i + 0.5) * bw).toFixed(1)} ${(B1 - ((x.pop ?? 0) / 100) * (B1 - B0)).toFixed(1)}`)
  const ticks = all.map((x, i) => ({ i, h: new Date(x.t).getHours() }))
    .filter((x) => x.h % 6 === 0 && Math.abs((x.i + 0.5) * bw - xNow) > 34 && (x.i + 0.5) * bw > 26 && (x.i + 0.5) * bw < W - 26)
  const h12 = (h: number) => (h === 0 ? '12 AM' : h === 12 ? '12 PM' : `${h % 12} ${h < 12 ? 'AM' : 'PM'}`)

  // Press and hold: the finger's hour, followed as it slides, gone on release
  const pick = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect()
    if (!r) return
    setHeld(Math.max(0, Math.min(all.length - 1, Math.floor(((e.clientX - r.left) / r.width) * all.length))))
  }
  const let_go = () => setHeld(null)
  const x = held === null ? null : all[held]
  const dayOf = (t: number) => { const d = new Date(t).toDateString(); return d === new Date(now).toDateString() ? '' : t < now ? 'Yesterday ' : 'Tomorrow ' }

  return (
    <div ref={box} className={`rainp${held !== null ? ' holding' : ''}`}
      onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); pick(e) }}
      onPointerMove={(e) => { if (held !== null) pick(e) }}
      onPointerUp={let_go} onPointerCancel={let_go} onLostPointerCapture={let_go} onContextMenu={(e) => e.preventDefault()}
      role="img" aria-label={`Rain. ${past.length ? `About ${amt(sumPast)} inches in the last 24 hours, ` : ''}${amt(sumNext)} expected in the next 24`}>
      <div className="rtot l"><span className="q">Last 24 h</span><b>{past.length ? `${amt(sumPast)} in` : '—'}</b>{past.length > 0 && <span className="q est">est.</span>}</div>
      <div className="rtot r"><span className="q">Next 24 h</span><b>{amt(sumNext)} in</b></div>
      {x && (
        <div className="rread" aria-live="polite">
          <span className="q">{dayOf(x.t)}{hourLabel(x.t)}</span>
          <b>{x.v >= 0.01 ? `${amt(x.v)} in` : 'None'}</b>
          <span className="q">{x.past ? 'estimate' : x.pop !== null && x.pop > 0 ? `${x.pop}% chance` : 'forecast'}</span>
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
        {held !== null && <rect x={held * bw} width={bw} y={B0 - 6} height={B1 - B0 + 6} rx="3" fill="var(--ink)" fillOpacity=".09" />}
        {next.length > 0 && <path d={`M${xNow.toFixed(1)} ${B1} L${chance.join(' L')} L${(xNow + next.length * bw).toFixed(1)} ${B1} Z`} fill="var(--rain)" fillOpacity=".10" />}
        {next.length > 0 && <path d={`M${chance.join(' L')}`} fill="none" stroke="var(--rain)" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="3 4" />}
        {all.map((x, i) => x.v > 0 && (
          <rect key={x.t} x={i * bw + Math.min(1.5, bw * 0.15)} width={Math.max(1, bw - Math.min(3, bw * 0.3))} y={yOf(x.v)} height={B1 - yOf(x.v)} rx={Math.min(2.5, bw / 4)}
            fill="var(--rain)" fillOpacity={held === i ? 1 : x.past ? 0.95 : 0.5} />
        ))}
        {past.length > 0 && <line x1={xNow} x2={xNow} y1={B0 - 6} y2={B1 + 4} stroke="var(--ink)" strokeOpacity=".7" strokeWidth="2" />}
        <line x1="0" x2={W} y1={B1 + 0.5} y2={B1 + 0.5} stroke="var(--ink)" strokeOpacity=".15" />
      </svg>
      {past.length > 0 && <span className="rtick now" style={{ left: xNow, top: B1 + 9 }}>Now</span>}
      {ticks.map((t) => <span key={t.i} className="rtick" style={{ left: (t.i + 0.5) * bw, top: B1 + 9 }}>{h12(t.h)}</span>)}
    </div>
  )
}
