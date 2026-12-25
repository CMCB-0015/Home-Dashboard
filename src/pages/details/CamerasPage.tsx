import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { Card } from '../../components/Card'
import { DetailLayout } from '../../components/DetailLayout'
import { CameraSheet } from '../../components/cameras/CameraSheet'
import { Snapshot } from '../../components/cameras/Snapshot'
import { GuardButtons } from '../../components/home/CameraRow'
import { useMissing } from '../../components/home/bits'
import { relativeTime } from '../../lib/format'
import { haUrl } from '../../lib/statusItems'
import { useHome } from '../../lib/useHome'

export function CamerasPage() {
  const { data } = useHome()
  const missing = useMissing('cameras')
  // ?live=camera.front_yard (from a motion chip) opens that camera's live view
  const [params, setParams] = useSearchParams()
  const [open, setOpenState] = useState<string | null>(() => params.get('live'))
  const setOpen = (id: string | null) => { setOpenState(id); if (params.has('live')) setParams({}, { replace: true }) }
  if (!data) return null
  if (missing) return <DetailLayout title="Cameras" subtitle={missing}><Card><p className="text-[17px] text-ink-dim">The pictures come back here by themselves.</p></Card></DetailLayout>
  const motion = data.alerts.filter((a) => a.category === 'cameras').sort((a, b) => b.timestamp.localeCompare(a.timestamp))
  return (
    <DetailLayout title="Cameras" subtitle="Tap a camera for live view" wide action={<div className="px A camguard"><GuardButtons /></div>}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {data.cameras.map((c) => <div id={c.id} key={c.id}><Snapshot cam={c} onOpen={() => setOpen(c.id)} /></div>)}
      </div>
      {motion.length > 0 && (
        <Card title="Lately" className="mt-4">
          <ul className="flex flex-col gap-3 text-[17px]">
            {motion.map((a) => <li key={a.id} className="flex items-baseline justify-between gap-4"><span><b className="font-semibold">{a.deviceName}</b> <span className="text-ink-dim">{a.message}</span></span><span className="shrink-0 text-ink-dim">{relativeTime(a.timestamp)}</span></li>)}
          </ul>
        </Card>
      )}
      {data.eufyBridgeUrl && (
        <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[17px] text-ink-dim">Pictures frozen, or a camera not responding?
          <a href={haUrl(data.eufyBridgeUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center gap-2 rounded-full bg-lift px-5 font-semibold text-ink active:bg-lift-strong">Restart the Eufy bridge<ExternalLink size={18} aria-hidden /></a>
        </p>
      )}
      {open && <CameraSheet cameras={data.cameras} startId={open} onClose={() => setOpen(null)} />}
    </DetailLayout>
  )
}
