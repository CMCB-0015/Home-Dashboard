import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useHome } from '../../lib/useHome'
import type { HomeState, ShoppingItem, ShoppingListInfo } from '../../types'

// The shopping lists: Bring!, through Home Assistant. Every Bring! list shows up by its Bring!
// name. The one on the Calendar page is picked in the Lists window and remembered per screen.

const LIST_KEY = 'panel-shopping-list'
const FADE_MS = 1400
const GONE_MS = 1900
const RECENT_MAX = 8

let picked: string | null = (() => { try { return localStorage.getItem(LIST_KEY) } catch { return null } })()
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export function pickList(id: string) {
  picked = id
  try { localStorage.setItem(LIST_KEY, id) } catch { /* private mode */ }
  for (const l of listeners) l()
}

export function useLists(): { lists: ShoppingListInfo[]; list: ShoppingListInfo | null; items: Record<string, ShoppingItem[]> } {
  const { data } = useHome()
  const id = useSyncExternalStore(subscribe, () => picked)
  const lists = data?.shopping?.lists ?? []
  return { lists, list: lists.find((l) => l.id === id) ?? lists[0] ?? null, items: data?.shopping?.items ?? {} }
}

/** What can be done to the picked list. Checked items stay a moment, fading, so a wrong tap can be undone. */
export function useShopping() {
  const { update, send } = useHome()
  const { lists, list, items } = useLists()
  const [leaving, setLeaving] = useState<Record<string, 'checked' | 'fading'>>({})
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>[]>())
  const lastOrder = useRef<string[]>([])
  useEffect(() => () => { for (const ts of timers.current.values()) ts.forEach(clearTimeout) }, [])

  const all = list ? items[list.id] ?? [] : []
  // Items keep their place while you work the list; new ones go at the end
  const pos = new Map(lastOrder.current.map((id, k) => [id, k]))
  const rows = all.filter((i) => !i.done || leaving[i.id]).map((i, k) => ({ i, k })).sort((a, b) => (pos.get(a.i.id) ?? 1e6 + a.k) - (pos.get(b.i.id) ?? 1e6 + b.k)).map((x) => x.i)
  lastOrder.current = rows.map((i) => i.id)

  const patch = (fn: (items: ShoppingItem[]) => ShoppingItem[]) => {
    if (!list) return
    update((s: HomeState) => (s.shopping ? { ...s, shopping: { ...s.shopping, items: { ...s.shopping.items, [list.id]: fn(s.shopping.items[list.id] ?? []) } } } : s))
  }
  const cmd = (body: Record<string, unknown>) => (list ? send('shopping/command', { list: list.id, ...body }) : Promise.resolve(false))
  const settle = (id: string) => { timers.current.get(id)?.forEach(clearTimeout); timers.current.delete(id); setLeaving((l) => { const n = { ...l }; delete n[id]; return n }) }

  return {
    lists, list, rows, leaving,
    down: !!list && !list.available,
    left: all.filter((i) => !i.done).length,
    recent: all.filter((i) => i.done && !leaving[i.id]).slice(0, RECENT_MAX),
    find: (id: string) => all.find((i) => i.id === id) ?? null,
    add: (raw: string) => {
      const value = raw.trim()
      if (!value || !list) return
      const same = all.find((i) => i.text.toLowerCase() === value.toLowerCase())
      if (same && !same.done) return
      if (same) patch((xs) => xs.map((i) => (i.id === same.id ? { ...i, done: false } : i)))
      else patch((xs) => [...xs, { id: `local-${Date.now()}`, text: value, spec: '', done: false }])
      void cmd({ action: 'add', text: value })
    },
    /** Check it off; again while it's fading = put it back */
    check: (it: ShoppingItem) => {
      if (leaving[it.id]) {
        settle(it.id)
        patch((xs) => xs.map((i) => (i.id === it.id ? { ...i, done: false } : i)))
        void cmd({ action: 'check', id: it.id, done: false })
        return
      }
      if (it.id.startsWith('local-')) return // still being added
      setLeaving((l) => ({ ...l, [it.id]: 'checked' }))
      patch((xs) => xs.map((i) => (i.id === it.id ? { ...i, done: true } : i)))
      void cmd({ action: 'check', id: it.id, done: true })
      timers.current.set(it.id, [
        setTimeout(() => setLeaving((l) => (l[it.id] ? { ...l, [it.id]: 'fading' } : l)), FADE_MS),
        setTimeout(() => settle(it.id), GONE_MS),
      ])
    },
    readd: (it: ShoppingItem) => { patch((xs) => xs.map((i) => (i.id === it.id ? { ...i, done: false } : i))); void cmd({ action: 'check', id: it.id, done: false }) },
    saveSpec: (it: ShoppingItem, spec: string) => {
      const v = spec.trim()
      if (v === it.spec) return
      patch((xs) => xs.map((i) => (i.id === it.id ? { ...i, spec: v } : i)))
      void cmd({ action: 'spec', id: it.id, spec: v })
    },
    remove: (it: ShoppingItem) => { patch((xs) => xs.filter((i) => i.id !== it.id)); void cmd({ action: 'remove', id: it.id }) },
  }
}
