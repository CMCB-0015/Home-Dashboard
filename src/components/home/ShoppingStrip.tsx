import { useState } from 'react'
import { List, ShoppingCart, WifiOff, X } from 'lucide-react'
import { useLongPress } from '../../lib/useLongPress'
import { Sheet } from '../Sheet'
import { useShopping } from '../shopping/useShopping'
import type { ShoppingItem } from '../../types'
import { useBoard } from './board'

const QUICK = ['2', '3', '4', '1 lb', '2 lbs', 'Organic']

/** Press and hold an item: how much, a note, or take it off the list */
function ItemSheet({ item, list, onSave, onRemove, onClose }: { item: ShoppingItem; list: string; onSave: (spec: string) => void; onRemove: () => void; onClose: () => void }) {
  const [spec, setSpec] = useState(item.spec)
  const close = () => { onSave(spec); onClose() }
  return (
    <Sheet title={item.text} subtitle={`On your ${list} list`} wide={false} onClose={close} icon={<ShoppingCart size={28} aria-hidden />} color="var(--color-list)">
      <div className="flex items-center rounded-[22px] bg-lift pr-2 focus-within:outline-2 focus-within:outline-ink">
        <input value={spec} onChange={(e) => setSpec(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') close() }} placeholder="Amount or note" aria-label="Amount or note" enterKeyHint="done"
          className="h-[60px] min-w-0 flex-1 bg-transparent px-5 text-[20px] outline-none placeholder:text-ink-dim" />
        {spec && <button type="button" aria-label="Clear it" onClick={() => setSpec('')} className="flex h-11 w-11 items-center justify-center rounded-full text-ink-dim"><X size={22} aria-hidden /></button>}
      </div>
      <div className="flex flex-wrap gap-2">
        {QUICK.map((q) => <button key={q} type="button" aria-pressed={spec === q} onClick={() => setSpec(q)} className={`h-12 rounded-full px-5 text-[17px] font-semibold ${spec === q ? 'bg-ink text-on-ink' : 'bg-lift active:bg-lift-strong'}`}>{q}</button>)}
      </div>
      <div className="flex gap-2.5">
        <button type="button" onClick={onRemove} className="h-[60px] flex-1 rounded-full bg-lift text-[17px] font-semibold text-critical active:bg-lift-strong">Remove</button>
        <button type="button" onClick={close} className="h-[60px] flex-1 rounded-full bg-ink text-[17px] font-semibold text-on-ink">Done</button>
      </div>
    </Sheet>
  )
}

function Item({ item, state, onTap, onHold }: { item: ShoppingItem; state?: 'checked' | 'fading'; onTap: () => void; onHold: () => void }) {
  const press = useLongPress(onTap, onHold), got = !!state || item.done
  return (
    <button type="button" {...press} className={`item${got ? ' got' : ''}${state === 'fading' ? ' bye' : ''}`} aria-pressed={got} aria-label={`${item.text}${item.spec ? `, ${item.spec}` : ''}. Tap when you have it, hold for details`}>
      {item.text}{item.spec && <span className="q">{item.spec}</span>}
    </button>
  )
}

// The shopping list along the bottom of the Calendar page. Tap = got it (again while it fades
// = undo), hold = details, the pale ones at the end are recent items to add again.
export function ShoppingStrip() {
  const { open } = useBoard()
  const s = useShopping()
  const [text, setText] = useState('')
  const [hold, setHold] = useState<string | null>(null)
  const item = hold ? s.find(hold) : null
  const showLists = () => open({ kind: 'lists' })
  if (!s.list) return <section className="tile t-shop" aria-label="Shopping list"><div className="shopleft"><b className="g">Shopping list</b><span className="dim">Shows your Bring! lists once Bring! is added in Home Assistant</span></div></section>
  const many = s.lists.length > 1
  return (
    <section className="tile t-shop" aria-label="Shopping list">
      <div className="shopleft">
        <div className="shophead">
          <button type="button" className="go" disabled={!many} aria-label={`${s.list.name}, ${s.left} to get.${many ? ' Open your lists' : ''}`} onClick={showLists}><span className="lname">{s.list.name}</span><span className="dim">{s.down ? '' : s.left ? `${s.left} to get` : 'All done'}</span></button>
          {many && <button type="button" className="pill" onClick={showLists}><List size={21} strokeWidth={2.3} aria-hidden />Lists</button>}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); s.add(text); setText('') }}>
          <input className="addb" value={text} onChange={(e) => setText(e.target.value)} disabled={s.down} placeholder={`Add to ${s.list.name}`} aria-label={`Add to ${s.list.name}`} enterKeyHint="done" autoComplete="off" />
        </form>
      </div>
      {s.down ? <div className="shopdown"><WifiOff size={26} aria-hidden /><span><b>Bring! isn’t answering right now</b><span className="dim">The Bring! app still works. The list comes back here by itself.</span></span></div> : (
        <div className="shopitems">
          {s.rows.map((it) => <Item key={it.id} item={it} state={s.leaving[it.id]} onTap={() => s.check(it)} onHold={() => !it.id.startsWith('local-') && setHold(it.id)} />)}
          {!s.rows.length && <span className="empty dim">Nothing to get</span>}
          {s.recent.map((it) => <button key={it.id} type="button" className="item ghost" aria-label={`Add ${it.text} again`} onClick={() => s.readd(it)}>+ {it.text}</button>)}
        </div>
      )}
      {item && <ItemSheet key={item.id} item={item} list={s.list.name} onSave={(v) => s.saveSpec(item, v)} onRemove={() => { setHold(null); s.remove(item) }} onClose={() => setHold(null)} />}
    </section>
  )
}
