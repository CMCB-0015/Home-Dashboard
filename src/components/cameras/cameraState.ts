import { useEffect, useState } from 'react'
import { clockTime } from '../../lib/format'
import { useHome } from '../../lib/useHome'
import type { Camera } from '../../types'

/** Motion counts as "now" for this long: the gold ring and the status chip */
export const MOTION_NOW_MS = 3 * 60_000

/** "just now" for 3 minutes, then the time the picture is from: "7:34 PM", "Yesterday 7:34 PM", "Sat 7:34 PM" */
export function motionWhen(iso: string): string {
  const t = new Date(iso)
  if (Date.now() - t.getTime() < MOTION_NOW_MS) return 'just now'
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((day(new Date()) - day(t)) / 86_400_000)
  const time = clockTime(iso)
  if (days <= 0) return time
  if (days === 1) return `Yesterday ${time}`
  if (days < 7) return `${t.toLocaleDateString('en-US', { weekday: 'short' })} ${time}`
  return `${t.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${time}`
}

export const motionNow = (cam: Camera) => !!cam.lastMotionAt && Date.now() - new Date(cam.lastMotionAt).getTime() < MOTION_NOW_MS

/** Stargazing lasts this long; tapping the button again starts the hour over */
export const STARGAZE_MS = 60 * 60_000

/**
 * Stargazing: the Front Yard camera off for 1 hour (no motion light; the Garage stays on).
 * Since 1.29.0 the server also turns Front Door off, Garage down to 60% and the Front Yard Landscape
 * outlet off (whichever are on), and puts them back at the end (src/config/home.ts → stargazing).
 * The Lenovo turns the camera back on when the hour is up, even if no screen is open.
 */
export function useStargazing() {
  const { data, update, send } = useHome()
  const [, tick] = useState(0)
  const left = data?.stargazingUntil ? Date.parse(data.stargazingUntil) - Date.now() : 0
  const on = left > 0
  useEffect(() => { if (!on) return; const t = setInterval(() => tick((n) => n + 1), 20_000); return () => clearInterval(t) }, [on])
  return {
    on,
    left: `${Math.max(1, Math.ceil(left / 60_000))} min`,
    start: () => {
      update((s) => ({ ...s, stargazingUntil: new Date(Date.now() + STARGAZE_MS).toISOString() }))
      void send('cameras/command', { action: 'stargazing', minutes: 60 })
    },
    end: () => {
      update((s) => ({ ...s, stargazingUntil: null }))
      void send('cameras/command', { action: 'stargazing', minutes: 0 })
    },
  }
}
