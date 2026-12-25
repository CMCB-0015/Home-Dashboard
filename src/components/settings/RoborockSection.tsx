import { useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { VacIcon } from '../home/icons'
import { Switch } from '../Sheet'
import { Section } from './SettingsMenu'
import { MODE_LABEL, RunTimes, mins, runName, unusual, useTimingList } from './RunTimes'

// Settings → Roborock (1.28.0): the dock's dust bin, and the run times the
// "Done ~" estimates are learned from.
//
// Auto-empty on/off goes to the robot as its own command (Home Assistant has no
// entity for it), so the switch shows what Panel last set. Empty mode is the
// dock's own Home Assistant select. Empty now = the robot's empty command.

const label = (o: string) => o.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

export function RoborockSection() {
  const { data, send } = useHome()
  const v = data?.vacuum ?? null
  const dust = v?.dust
  const [open, setOpen] = useState(false)
  const [runsOpen, setRunsOpen] = useState(false)
  const [pending, setPending] = useState<{ auto?: boolean; mode?: string }>({})
  const [emptying, setEmptying] = useState(false)
  const { list, error, reload } = useTimingList()

  // The pop-up may have removed runs: refresh the averages when it closes
  useEffect(() => { if (!runsOpen) void reload() }, [runsOpen, reload])

  const auto = pending.auto ?? dust?.autoEmpty ?? true
  const mode = pending.mode ?? dust?.emptyMode ?? null
  const modes = dust?.emptyModeOptions ?? []
  const docked = v?.state === 'docked'

  const setAuto = async (on: boolean) => {
    setPending((p) => ({ ...p, auto: on }))
    await send('vacuum/command', { action: 'auto-empty', on })
    setPending((p) => ({ ...p, auto: undefined }))
  }
  const setMode = async (m: string) => {
    setPending((p) => ({ ...p, mode: m }))
    await send('vacuum/command', { action: 'empty-mode', mode: m })
    setTimeout(() => setPending((p) => ({ ...p, mode: undefined })), 2500) // until HA reports the new option
  }
  const emptyNow = async () => {
    setEmptying(true)
    await send('vacuum/command', { action: 'empty-now' })
    setTimeout(() => setEmptying(false), 15_000)
  }

  const runs = list?.runs ?? []
  const summary = !v ? 'Vacuum not in Home Assistant'
    : `Auto-empty ${auto ? 'on' : 'off'}${auto && mode ? `, ${label(mode)}` : ''}, ${runs.length} run type${runs.length === 1 ? '' : 's'} timed`

  return (
    <Section icon={<VacIcon size={25} />} title="Roborock" summary={summary} open={open} onToggle={() => setOpen((o) => !o)}>
      {/* Dust bin */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-[17px] font-semibold">Auto-empty dust bin</div>
          <div className="mt-0.5 text-[17px] text-ink-dim">
            {dust?.autoEmpty == null ? 'Not set from Panel yet (the robot’s default is on)' : 'Shows what Panel last set. The robot can’t report it'}
          </div>
        </div>
        <Switch on={auto} label="Auto-empty dust bin" disabled={!v} onChange={(on) => void setAuto(on)} />
      </div>

      {modes.length > 0 && (
        <div style={{ opacity: auto ? 1 : 0.4 }}>
          <div className="mb-2.5 text-[17px] font-semibold">Empty mode</div>
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${modes.length}, minmax(0, 1fr))` }}>
            {modes.map((m) => (
              <button key={m} onClick={() => setMode(m)} disabled={!auto} aria-pressed={mode === m}
                className={`h-12 rounded-full text-[17px] font-semibold ${mode === m ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`}>
                {label(m)}
              </button>
            ))}
          </div>
        </div>
      )}

      <button onClick={emptyNow} disabled={!docked || emptying}
        className="h-14 rounded-full bg-lift text-[17px] font-semibold active:bg-lift-strong disabled:opacity-45">
        {emptying ? 'Emptying…' : docked ? 'Empty dust bin now' : 'Empty dust bin now, robot must be docked'}
      </button>

      {/* Run time averages */}
      <div className="flex items-baseline justify-between">
        <span className="text-[17px] font-semibold">Run times</span>
        <span className="text-[17px] text-ink-dim">average of the last 5</span>
      </div>
      <div className="flex flex-col">
        {error && <span className="text-[17px] text-ink-dim">{error}</span>}
        {list && !runs.length && <span className="text-[17px] text-ink-dim">Nothing learned yet. Times appear after a finished run.</span>}
        {runs.map((g) => {
          const xs = g.samples.map((x) => x.s)
          const odd = xs.some((_, i) => unusual(xs, i))
          return (
            <div key={g.mode + g.key} className="flex justify-between gap-3 py-1.5 text-[17px]">
              <span className="min-w-0 truncate">{runName('runs', g.mode, g.key)}<span className="text-ink-dim">, {MODE_LABEL[g.mode]}</span></span>
              <span className="flex-none">
                <b className="font-semibold">{mins(g.avg)}</b>
                <span className="text-ink-dim">, {xs.length} run{xs.length === 1 ? '' : 's'}</span>
                {odd && <span className="text-amber">, unusual run</span>}
              </span>
            </div>
          )
        })}
      </div>
      <button onClick={() => setRunsOpen(true)}
        className="flex items-center justify-center gap-2 h-14 rounded-full bg-lift text-[17px] font-semibold active:bg-lift-strong">
        See and edit run times<ChevronRight size={20} aria-hidden />
      </button>
      {runsOpen && <RunTimes onClose={() => setRunsOpen(false)} />}
    </Section>
  )
}
