import { useEffect, useState, type RefObject } from 'react'

/**
 * ' more' and ' less': which end of a scrolling box still has something past its edge, so that
 * end fades out (look.css). `n`: how many things are in it. `down`: it scrolls up and down.
 */
export function useMore(ref: RefObject<HTMLElement | null>, n: number, down = false): string {
  const [cls, setCls] = useState('')
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const look = () => {
      const at = down ? el.scrollTop : el.scrollLeft, shown = down ? el.clientHeight : el.clientWidth, all = down ? el.scrollHeight : el.scrollWidth
      setCls(`${at + shown < all - 4 ? ' more' : ''}${at > 4 ? ' less' : ''}`)
    }
    look()
    const ro = new ResizeObserver(look)
    ro.observe(el)
    for (const c of el.children) ro.observe(c)
    el.addEventListener('scroll', look, { passive: true })
    return () => { ro.disconnect(); el.removeEventListener('scroll', look) }
  }, [ref, n, down])
  return cls
}
