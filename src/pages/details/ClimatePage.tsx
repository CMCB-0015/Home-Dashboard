import { Check, Flame, Leaf, Power, Snowflake, Thermometer } from 'lucide-react'
import { Card } from '../../components/Card'
import { DetailLayout } from '../../components/DetailLayout'
import { useMissing } from '../../components/home/bits'
import { ClimateTile, sinceText, useThermostat } from '../../components/home/ClimateTile'
import { MODE_LABEL } from '../../lib/climate'
import { dewFeel, dewPointF } from '../../lib/dew'
import { useHome } from '../../lib/useHome'
import type { ThermostatMode } from '../../types'

const ORDER: ThermostatMode[] = ['heat', 'cool', 'heat_cool', 'eco', 'off']
const LOOK: Record<ThermostatMode, { icon: typeof Flame; color: string; what: string }> = {
  heat: { icon: Flame, color: 'var(--color-temp-high)', what: 'Keeps it from getting colder' },
  cool: { icon: Snowflake, color: 'var(--color-temp-low)', what: 'Keeps it from getting warmer' },
  heat_cool: { icon: Thermometer, color: 'var(--color-climate)', what: 'Keeps it between two temperatures' },
  eco: { icon: Leaf, color: 'var(--color-good)', what: 'Your Nest’s saving temperatures' },
  off: { icon: Power, color: 'var(--color-ink-dim)', what: '' },
}

export function ClimatePage() {
  const { data } = useHome()
  const missing = useMissing('climate')
  const t = data?.thermostats[0]
  const th = useThermostat(t)
  if (!data) return null
  if (missing || !t) return <DetailLayout title="Climate" subtitle={missing ?? 'Not connected yet'}><Card><p className="text-[17px] text-ink-dim">Add the Nest in Home Assistant and it shows up here.</p></Card></DetailLayout>
  const out = data.weather?.current, dew = dewPointF(t.currentTempF, t.humidityPct)
  const facts: [string, string, string?][] = [
    ['Inside', `${t.currentTempF}°`], ['Humidity', `${t.humidityPct}%`],
    ['Dew point', dew !== null ? `${dew}°` : '–', dew !== null ? dewFeel(dew) : undefined],
    ['Outside', out ? `${Math.round(out.tempF)}°` : '–', out ? `${out.humidityPct}% humidity` : undefined],
  ]
  const modes = ORDER.filter((m) => !t.modes?.length || t.modes.includes(m))
  return (
    <DetailLayout title="Climate" subtitle="Schedules stay in the Nest app">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[420px_minmax(0,1fr)]">
        <div className="px A carpage"><ClimateTile onPage /></div>
        <div className="flex flex-col gap-4">
          <div role="radiogroup" aria-label="Mode" className="flex flex-col gap-2.5">
            {modes.map((m) => {
              const { icon: Icon, color, what } = LOOK[m], on = m === t.mode
              return (
                <button key={m} type="button" role="radio" aria-checked={on} onClick={() => th.pickMode(m)}
                  className={`flex min-h-[72px] items-center gap-4 rounded-[24px] px-5 text-left ${on ? 'bg-ink text-on-ink' : 'card2 active:opacity-85'}`}>
                  <Icon size={28} strokeWidth={2.1} aria-hidden style={on ? undefined : { color }} />
                  <span><span className="block text-[20px] font-semibold">{MODE_LABEL[m]}</span>{(what || on) && <span className={`block text-[17px] ${on ? 'opacity-80' : 'text-ink-dim'}`}>{on && t.modeSince ? sinceText(t.modeSince) : what}</span>}</span>
                  {on && <Check size={26} strokeWidth={2.6} className="ml-auto" aria-hidden />}
                </button>
              )
            })}
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {facts.map(([k, v, note]) => <div key={k} className="card2 rounded-[24px] px-5 py-4"><p className="text-[17px] text-ink-dim">{k}</p><p className="font-display text-[30px] font-semibold leading-tight">{v}</p>{note && <p className="text-[17px] text-ink-dim">{note}</p>}</div>)}
          </div>
          <p className="px-1 text-[17px] text-ink-dim">When the Nest is using its remote sensor, that’s the reading shown here.</p>
        </div>
      </div>
    </DetailLayout>
  )
}
