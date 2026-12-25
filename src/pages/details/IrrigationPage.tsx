import { useState } from 'react'
import { ChevronRight, Clock, CloudRain, Droplets, Pause, Play, Square, TriangleAlert } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { Card } from '../../components/Card'
import { DetailLayout } from '../../components/DetailLayout'
import { useMissing } from '../../components/home/bits'
import { IrrigationTile } from '../../components/home/IrrigationTile'
import { DEFAULT_MINUTES, QuickRunPicker, QuickRunSheet } from '../../components/irrigation/QuickRunPicker'
import { ScheduledRunSheet, useCancelWithUndo } from '../../components/irrigation/ScheduledRuns'
import { totalMinutes, whenLabel } from '../../components/irrigation/scheduled'
import { useIrrigationActions } from '../../components/irrigation/useIrrigationActions'
import { relativeTime, untilTime } from '../../lib/format'
import { useHome } from '../../lib/useHome'
import type { IrrigationZone } from '../../types'

const pill = 'flex h-12 items-center gap-2 rounded-full bg-lift px-5 text-[17px] font-semibold active:bg-lift-strong'

export function IrrigationPage() {
  const { data } = useHome()
  const missing = useMissing('irrigation')
  const { stop, resume, pause, startZones, scheduleRun } = useIrrigationActions()
  const [pick, setPick] = useState<IrrigationZone | null>(null)
  // A scheduled quick run's details open from ?scheduled=<id> (status chip, Home page)
  const [params, setParams] = useSearchParams()
  const openId = params.get('scheduled')
  const closeDetails = () => setParams((p) => { p.delete('scheduled'); return p }, { replace: true })
  const undo = useCancelWithUndo()
  if (!data) return null
  if (missing) return <DetailLayout title="Irrigation" subtitle={missing}><Card><p className="text-[17px] text-ink-dim">Add your Rachio API key in Panel’s Configuration tab, and your zones show up here.</p></Card></DetailLayout>
  const scheduled = (data.irrigation?.scheduled ?? []).filter((r) => r.id !== undo.hiddenId)
  const open = openId ? scheduled.find((r) => r.id === openId) : undefined
  const unmatched = (data.irrigation?.quickRuns ?? []).filter((r) => !r.available)
  const zones = data.irrigationZones.map((z) => ({ id: z.id, name: z.name.trim() }))

  return (
    <DetailLayout title="Irrigation" subtitle="Schedules stay in the Rachio app. Run or stop anything from here">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[471px_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <div className="px A carpage"><IrrigationTile onPage /></div>
          {unmatched.length > 0 && (
            <Card title="Buttons that don’t match Rachio">
              <ul className="flex flex-col gap-2 text-[17px] text-ink-dim">{unmatched.map((r) => <li key={r.id} className="flex gap-2.5"><TriangleAlert size={20} className="mt-0.5 shrink-0 text-amber" aria-hidden />{r.label}: {r.reason}</li>)}</ul>
            </Card>
          )}
          {scheduled.map((r) => {
            const warn = r.state !== 'pending'
            return (
              <button key={r.id} type="button" onClick={() => setParams((p) => { p.set('scheduled', r.id); return p })} className="card2 flex min-h-[84px] items-center gap-4 rounded-[28px] px-6 py-4 text-left active:opacity-85">
                {warn ? <TriangleAlert size={26} className="shrink-0 text-amber" aria-hidden /> : <Clock size={26} className="shrink-0 text-irrigation" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <span className="block text-[20px] font-semibold">{r.state === 'missed' ? 'Missed ' : r.state === 'waiting' ? 'Waiting, ' : 'Quick run '}{whenLabel(Date.parse(r.at))}</span>
                  <span className="block truncate text-[17px] text-ink-dim">{r.reason && warn ? `${r.reason}. ` : ''}{r.schedule ?? r.zones.map((z) => z.name.trim()).join(', ')}, {totalMinutes(r.zones)} min</span>
                </span>
                <ChevronRight size={24} className="shrink-0 text-ink-faint" aria-hidden />
              </button>
            )
          })}
        </div>

        <Card title="Zones">
          <ul className="flex flex-col gap-1">
            {data.irrigationZones.map((z) => (
              <li key={z.id} className="flex min-h-[76px] flex-wrap items-center gap-x-4 gap-y-2">
                <Droplets size={26} strokeWidth={2.1} className={`shrink-0 ${z.isWatering ? 'text-irrigation' : 'text-ink-faint'}`} aria-hidden />
                <div className="min-w-0 flex-1 basis-[130px]">
                  <p className="truncate text-[20px] font-semibold">{z.name.trim()}</p>
                  <p className="flex items-center gap-2 text-[17px] leading-snug text-ink-dim">
                    {z.isWatering ? <span className="font-semibold text-irrigation">Watering{z.minutesLeft ? `, ${z.minutesLeft} min left` : ''}</span>
                      : z.isPaused ? <span className="font-semibold">Paused</span>
                      : z.rainDelay ? <><CloudRain size={19} className="text-rain" aria-hidden />Rain delay</>
                      : `Next ${untilTime(z.nextRunAt)}, last ${relativeTime(z.lastRunAt)}`}
                  </p>
                </div>
                {z.isWatering || z.isPaused ? (
                  <span className="flex gap-2">
                    {z.isPaused ? <button type="button" className={pill} onClick={() => resume(z)}><Play size={18} fill="currentColor" aria-hidden />Resume</button>
                      : <button type="button" className={pill} onClick={() => pause(z)}><Pause size={18} fill="currentColor" aria-hidden />Pause</button>}
                    <button type="button" className={pill} onClick={() => stop(z)}><Square size={17} fill="currentColor" aria-hidden />Stop</button>
                  </span>
                ) : <button type="button" className={pill} onClick={() => setPick(z)}><Play size={18} fill="currentColor" aria-hidden />Run</button>}
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {pick && (
        <QuickRunSheet title={pick.name.trim()} onClose={() => setPick(null)}>
          <QuickRunPicker zones={zones} first={{ zoneId: pick.id, minutes: DEFAULT_MINUTES }} summary={data.irrigation}
            onStart={(rows) => { setPick(null); void startZones(rows) }}
            onSchedule={(rows, at) => { setPick(null); void scheduleRun(rows, at) }} />
        </QuickRunSheet>
      )}
      {open && <ScheduledRunSheet key={open.id} run={open} summary={data.irrigation} zones={zones} onCancel={undo.cancel} onClose={closeDetails} />}
      {undo.bar}
    </DetailLayout>
  )
}
