import { useState } from 'react'
import { AlertOctagon, AlertTriangle, ExternalLink, Info } from 'lucide-react'
import { Card } from '../../components/Card'
import { DetailLayout } from '../../components/DetailLayout'
import { categories } from '../../lib/categories'
import { relativeTime } from '../../lib/format'
import { haUrl } from '../../lib/statusItems'
import { useHome } from '../../lib/useHome'
import type { Category, Severity } from '../../types'

const ICON: Record<Severity, { I: typeof Info; color: string }> = {
  info: { I: Info, color: 'var(--color-ink-dim)' },
  warning: { I: AlertTriangle, color: 'var(--color-amber)' },
  critical: { I: AlertOctagon, color: 'var(--color-critical)' },
}

export function AlertsPage() {
  const { data } = useHome()
  const [filter, setFilter] = useState<Category | 'all'>('all')
  if (!data) return null
  const sorted = [...data.alerts].sort((a, b) => b.timestamp.localeCompare(a.timestamp))
  const shown = filter === 'all' ? sorted : sorted.filter((a) => a.category === filter)
  const used = [...new Set(sorted.map((a) => a.category))]
  return (
    <DetailLayout title="Alerts" subtitle="What needs you, newest first">
      {used.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {(['all', ...used] as const).map((k) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`h-12 rounded-full px-5 text-[17px] font-semibold ${filter === k ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`}>{k === 'all' ? 'All' : categories[k].label}</button>
          ))}
        </div>
      )}
      <Card>
        {!shown.length && <p className="text-[20px] text-ink-dim">Nothing right now</p>}
        <ul className="flex flex-col gap-5">
          {shown.map((a) => {
            const { I, color } = ICON[a.severity]
            return (
              <li key={a.id} className="flex items-start gap-4">
                <I size={26} strokeWidth={2.1} style={{ color }} className="mt-0.5 shrink-0" aria-hidden />
                <div className="min-w-0">
                  <p className="text-[20px] font-semibold leading-snug">{a.message}</p>
                  <p className="text-[17px] text-ink-dim">{a.deviceName}, {relativeTime(a.timestamp)}</p>
                  {a.link && <a href={haUrl(a.link)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex h-12 items-center gap-2 rounded-full bg-lift px-5 text-[17px] font-semibold active:bg-lift-strong">Open in Home Assistant<ExternalLink size={18} aria-hidden /></a>}
                </div>
              </li>
            )
          })}
        </ul>
      </Card>
    </DetailLayout>
  )
}
