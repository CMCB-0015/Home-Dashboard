import { useEffect, useState } from 'react'
import { BatteryLow, MoonStar, Telescope, Video, VideoOff, X } from 'lucide-react'
import { useHome } from '../../lib/useHome'
import { CameraSheet } from '../cameras/CameraSheet'
import { MOTION_NOW_MS, motionWhen, useStargazing } from '../cameras/cameraState'
import type { Camera, GuardMode } from '../../types'

// The cameras on the Home page: the latest pictures with nothing written on them. A gold ring
// means someone is there right now. Only a problem says something: off, offline, low battery.

const isNow = (c: Camera) => !!c.lastMotionAt && Date.now() - Date.parse(c.lastMotionAt) < MOTION_NOW_MS

/** Home or Away for the whole system, and Stargazing with its × */
export function GuardButtons() {
  const { data, update, send } = useHome()
  const stars = useStargazing()
  if (!data) return null
  const set = (mode: GuardMode) => { update((s) => ({ ...s, guardMode: mode })); void send('cameras/command', { action: 'guard-mode', mode }) }
  return (
    <div className="guard">
      <div className="segs" role="group" aria-label="HomeBase security mode">
        {(['home', 'away'] as const).map((m) => <button key={m} type="button" className={data.guardMode === m ? 'seg on' : 'seg'} aria-pressed={data.guardMode === m} onClick={() => set(m)}>{m === 'home' ? 'Home' : 'Away'}</button>)}
      </div>
      <div className="stars">
        <button type="button" className={stars.on ? 'pill on' : 'pill'} aria-pressed={stars.on} onClick={stars.start}
          aria-label={stars.on ? `Stargazing, ${stars.left} left. Start the hour over` : 'Stargazing: Front Yard camera and front lights off for an hour'}><Telescope size={22} strokeWidth={2.1} aria-hidden />{stars.on ? `${stars.left} left` : 'Stargazing'}</button>
        {stars.on && <button type="button" className="end" aria-label="End stargazing now" onClick={stars.end}><X size={22} strokeWidth={2.4} aria-hidden /></button>}
      </div>
    </div>
  )
}

export function CameraRow() {
  const { data } = useHome()
  const [open, setOpen] = useState<string | null>(null)
  const [, tick] = useState(0)
  // The gold ring goes out by itself a few minutes after the last motion
  const moving = !!data?.cameras.some(isNow)
  useEffect(() => { if (!moving) return; const t = setInterval(() => tick((n) => n + 1), 10_000); return () => clearInterval(t) }, [moving])
  if (!data) return null
  return (
    <>
      <div className="cams">
        {data.cameras.slice(0, 2).map((c, i) => {
          const dead = c.off || c.status === 'offline'
          const seen = c.lastMotionAt ? `${c.lastEvent ?? 'Motion'}, ${motionWhen(c.lastMotionAt)}` : 'no motion yet'
          return (
            <button key={c.id} type="button" className={`cam c${i}${dead ? ' dead' : isNow(c) ? ' move' : ''}`} disabled={c.off} onClick={() => setOpen(c.id)}
              aria-label={c.off ? `${c.name} camera is off` : `${c.name} camera, ${c.status === 'offline' ? 'offline' : seen}. Open live view`}>
              {c.snapshotUrl ? <img src={c.snapshotUrl} alt="" /> : <span className="none"><Video size={34} aria-hidden /></span>}
              {dead && <span className="st">{c.off ? <MoonStar size={26} aria-hidden /> : <VideoOff size={26} aria-hidden />}{c.off ? 'Off' : 'Offline'}</span>}
              {!dead && c.battery !== null && c.battery <= 20 && <span className="low"><BatteryLow size={18} aria-hidden />{c.battery}%</span>}
            </button>
          )
        })}
        {!data.cameras.length && <div className="cam c0" style={{ width: 368 }}><span className="none">Cameras aren’t connected yet</span></div>}
        <GuardButtons />
      </div>
      {open && <CameraSheet cameras={data.cameras} startId={open} onClose={() => setOpen(null)} />}
    </>
  )
}
