import { Undo2 } from 'lucide-react'
import { createPortal } from 'react-dom'

/** "Canceled … Undo" along the bottom for 5 seconds. `id` restarts the shrinking line. */
export function UndoBar({ id, text, onUndo }: { id: string; text: string; onUndo: () => void }) {
  return createPortal(
    <div role="status" className="fixed inset-x-3 bottom-5 z-50 mx-auto flex h-16 max-w-[560px] items-center gap-3 overflow-hidden rounded-full bg-ink pl-7 pr-2 text-[17px] text-on-ink shadow-[0_14px_44px_rgba(0,0,0,.35)]">
      <span className="min-w-0 flex-1 truncate">{text}</span>
      <button type="button" onClick={onUndo} className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-on-ink px-5 font-semibold text-ink"><Undo2 size={20} strokeWidth={2.4} aria-hidden />Undo</button>
      <span key={id} className="undo-progress absolute bottom-0 left-0 h-1 w-full bg-on-ink/50" />
    </div>,
    document.body,
  )
}
