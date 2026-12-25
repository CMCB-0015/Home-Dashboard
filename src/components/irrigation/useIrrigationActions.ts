import { useHome } from '../../lib/useHome'
import { PAUSE_MINUTES } from '../../config/irrigation'
import type { IrrigationRun, IrrigationZone, QuickRun } from '../../types'

/** Everything the dashboard can ask Rachio to do. The screen changes right away; Rachio's own answer follows. */
export function useIrrigationActions() {
  const { update, send } = useHome()
  const setZone = (id: string, change: Partial<IrrigationZone>) =>
    update((s) => ({ ...s, irrigationZones: s.irrigationZones.map((z) => (z.id === id ? { ...z, ...change } : z)) }))
  return {
    quick: (run: QuickRun) => {
      if (run.zoneIds?.[0]) setZone(run.zoneIds[0], { isWatering: true, isPaused: false, minutesLeft: run.minutes ?? (parseInt(run.detail) || null) })
      send('rachio/command', { action: 'quick', quickId: run.id }, { refresh: true })
    },
    /** Skip one planned run on one day */
    skipRun: (date: string, run: IrrigationRun) => {
      update((s) => ({
        ...s, irrigation: {
          ...s.irrigation,
          week: s.irrigation.week?.map((d) => (d.date === date ? { ...d, runs: d.runs.map((x) => (x.id === run.id ? { ...x, skipped: true, canSkip: false } : x)) } : d)),
        },
      }))
      send('rachio/command', { action: 'skip-run', scheduleId: run.scheduleId, date }, { refresh: true })
    },
    stop: (zone: IrrigationZone) => {
      setZone(zone.id, { isWatering: false, isPaused: false, minutesLeft: null, resumesAt: null })
      send('rachio/command', { action: 'stop', zoneId: zone.id }, { refresh: true })
    },
    pause: (zone: IrrigationZone) => {
      setZone(zone.id, { isWatering: false, isPaused: true, resumesAt: new Date(Date.now() + PAUSE_MINUTES * 60_000).toISOString() })
      send('rachio/command', { action: 'pause', zoneId: zone.id }, { refresh: true })
    },
    /** Quick run: one or more zones, each for its own minutes, one after another */
    startZones: (rows: { zoneId: string; minutes: number }[]) => {
      if (!rows.length) return
      update((st) => ({ ...st, irrigationZones: st.irrigationZones.map((z) => (z.id === rows[0].zoneId ? { ...z, isWatering: true, isPaused: false, minutesLeft: rows[0].minutes } : z)) }))
      return send('rachio/command', { action: 'start-zones', zones: rows }, { refresh: true })
    },
    /** Quick runs set to start later (kept by Panel, not Rachio) */
    scheduleRun: (rows: { zoneId: string; minutes: number }[], at: number) => send('rachio/scheduled', { action: 'add', zones: rows, at: new Date(at).toISOString() }),
    /** A whole Rachio schedule (schedule chip) at a time */
    scheduleSchedule: (quickId: string, at: number) => send('rachio/scheduled', { action: 'add', quickId, at: new Date(at).toISOString() }),
    updateScheduled: (id: string, rows: { zoneId: string; minutes: number }[], at: number) => send('rachio/scheduled', { action: 'update', id, zones: rows, at: new Date(at).toISOString() }),
    cancelScheduled: (id: string) => send('rachio/scheduled', { action: 'cancel', id }),
    dismissScheduled: (id: string) => send('rachio/scheduled', { action: 'dismiss', id }),
    runScheduledNow: (id: string, rows?: { zoneId: string; minutes: number }[]) => send('rachio/scheduled', { action: 'run-now', id, ...(rows ? { zones: rows } : {}) }, { refresh: true }),
    /** Skip to the next zone of the running schedule (stop + start the rest) */
    nextZone: () => send('rachio/command', { action: 'next-zone' }, { refresh: true }),
    resume: (zone: IrrigationZone) => {
      setZone(zone.id, { isWatering: true, isPaused: false, resumesAt: null })
      send('rachio/command', { action: 'resume', zoneId: zone.id }, { refresh: true })
    },
    skipTomorrow: () => {
      update((s) => ({ ...s, irrigation: { ...s.irrigation, skipTomorrow: { available: false, skipped: true, label: "Tomorrow's runs skipped" } } }))
      send('rachio/command', { action: 'skip-tomorrow' }, { refresh: true })
    },
  }
}
