import type { Tesla } from '../../types'
import { AMBER, TIRE_NAMES, agoLong, tireLimits, type TireKey } from './useTesla'

const TOP_IMG = '/images/tesla-top.png'

// Where each wheel sits on the top-down picture (front at the top), in % of its height
const AXLE = { front: 21, rear: 80 }
const SPOTS: Record<TireKey, { side: 'left' | 'right'; y: number }> = {
  fl: { side: 'left', y: AXLE.front },
  fr: { side: 'right', y: AXLE.front },
  rl: { side: 'left', y: AXLE.rear },
  rr: { side: 'right', y: AXLE.rear },
}

/**
 * The tires on the Tesla page, like the Tesla app's Controls screen: the car
 * from above, each wheel's pressure and when it reported. Tires only report
 * while the car is awake, so a sleeping car shows its last readings. A tire
 * tireLowBy psi or more under the recommended turns amber.
 */
export function TireView({ t }: { t: Tesla }) {
  const { rec, lowAt } = tireLimits(t)
  const tires = t.tires
  return (
    <div className="relative mx-auto h-[300px] max-w-[460px] sm:h-[380px]">
      <img src={TOP_IMG} alt={`${t.name} seen from above`}
        className="absolute left-1/2 top-0 block h-full w-auto -translate-x-1/2 select-none" draggable={false} />
      {(Object.keys(SPOTS) as TireKey[]).map((k) => {
        const r = tires?.[k] ?? null
        const low = !!r && r.psi <= lowAt
        const { side, y } = SPOTS[k]
        return (
          <div key={k} className="absolute flex w-[36%] max-w-[170px] -translate-y-1/2 flex-col items-center gap-0.5 text-center"
            style={{ [side]: 0, top: `${y}%` }} aria-label={`${TIRE_NAMES[k]} tire`}>
            <span className="font-display text-[24px] font-semibold leading-tight" style={{ color: low ? AMBER : undefined }}>
              {r ? `${r.psi} psi` : '– psi'}
            </span>
            <span className="max-w-[92px] text-[15px] leading-snug sm:max-w-none sm:text-[17px]" style={{ color: low ? AMBER : 'var(--color-ink-dim)' }}>
              {!r ? 'Not reported' : low ? `${rec - r.psi} psi low` : agoLong(r.at)}
            </span>
          </div>
        )
      })}
      {!tires && (
        <p className="absolute inset-x-0 bottom-0 text-center text-[17px] text-ink-dim">
          Turn on the four Tire pressure entities in Home Assistant to see them here
        </p>
      )}
    </div>
  )
}
