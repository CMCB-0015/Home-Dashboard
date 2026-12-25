import { X } from 'lucide-react'
import { pickList, useLists } from '../shopping/useShopping'

const SHOW = 8

/** All your Bring! lists side by side. Tap one to put it on the Calendar page. */
export function ListsWindow({ onClose }: { onClose: () => void }) {
  const { lists, list, items } = useLists()
  return (
    <div className="scrim" onClick={onClose}>
      <div className="lwin" style={{ '--n': Math.min(4, Math.max(1, lists.length)) }} role="dialog" aria-modal aria-label="Your lists" onClick={(e) => e.stopPropagation()}>
        <div className="lhead"><div className="g">Your lists</div><button type="button" className="rb" aria-label="Close" onClick={onClose}><X size={26} strokeWidth={2.3} aria-hidden /></button></div>
        <div className="lgrid">
          {lists.map((l) => {
            const todo = (items[l.id] ?? []).filter((i) => !i.done), on = l.id === list?.id, n = todo.length || (items[l.id]?.length ? 0 : l.open)
            const names = todo.slice(0, todo.length > SHOW ? SHOW - 1 : SHOW)
            return (
              <button key={l.id} type="button" className={on ? 'lc on' : 'lc'} aria-pressed={on} onClick={() => { pickList(l.id); onClose() }} aria-label={`${l.name}, ${n} to get. Show this list`}>
                <span className="nm">{l.name}</span><span className="q">{!l.available ? 'Not answering' : n ? `${n} to get` : 'All done'}</span>
                {names.map((i) => <span key={i.id} className="li">{i.text}</span>)}
                {todo.length > SHOW && <span className="q more">+{todo.length - SHOW + 1} more</span>}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
