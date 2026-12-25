import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useHome } from '../../lib/useHome'
import type { CalendarEvent } from '../../types'
import { addSaving, dropSaving, editsNow, forgetLater, hide, setPendingDelete, unhide, useCalendarEdits, type PendingDelete } from './calendarEdits'
import { EventEditor, RepeatChoice, draftFrom, newDraft, previewEvent, toRequest, type Draft } from './EventEditor'
import { EventSheet } from './EventSheet'
import { LinkGoogleSheet } from './LinkGoogleSheet'
import { UndoBar } from '../UndoBar'

type EditorState = { mode: 'add' | 'edit'; draft: Draft; event?: CalendarEvent; error?: string | null }
type Choice = { action: 'delete' | 'save'; event: CalendarEvent; draft?: Draft }

async function post(path: string, body: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (res.ok) return { ok: true }
    const j = await res.json().catch(() => ({}))
    return { ok: false, error: res.status === 401 ? 'Signed out. Unlock the dashboard and try again' : j.error ?? 'That didn’t go through' }
  } catch {
    return { ok: false, error: 'Couldn’t reach the dashboard server, so it isn’t saved yet' }
  }
}

const keyOf = (e: CalendarEvent) => ({ calendarId: e.calendarId, uid: e.uid ?? null, recurrenceId: e.recurrenceId ?? null })

/**
 * Everything you can do to an event: look at it, add one, change it or delete it (with
 * Undo). Changes go to Google through Panel's own link (a one-time setup the first time).
 * `layer` holds the pop-ups; put it anywhere on the page.
 */
export function useEventActions(): { open: (e: CalendarEvent) => void; add: (day: Date) => void; layer: ReactNode } {
  const { data, send } = useHome()
  const [event, setEvent] = useState<CalendarEvent | null>(null)
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [link, setLink] = useState<{ then: () => void } | null>(null)
  const deleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const edits = useCalendarEdits()

  const calendars = data?.calendars ?? []
  const cw = data?.calendarWrite
  // Calendars Panel can add to and change (until linked, everything but holidays and birthdays)
  const writable = cw?.linked ? calendars.filter((c) => c.writable) : calendars.filter((c) => !/holiday|birthday/i.test(c.name))
  const canChange = (e: CalendarEvent) => !!e.calendarId && !e.saving && writable.some((c) => c.id === e.calendarId)
  /** Link Google first if it isn't yet, then carry on */
  const linked = (then: () => void) => { if (cw && !cw.linked) setLink({ then }); else then() }

  // ── Delete with Undo ──
  const commit = useCallback(async (p: PendingDelete) => {
    if (deleteTimer.current) { clearTimeout(deleteTimer.current); deleteTimer.current = null }
    setPendingDelete(null)
    const ok = await send('calendar/delete', { key: keyOf(p.event), scope: p.scope })
    if (ok) forgetLater(p.event); else unhide(p.event)
  }, [send])
  const beginDelete = (e: CalendarEvent, scope: 'one' | 'following') => {
    const before = editsNow().pendingDelete
    if (before) void commit(before)
    hide(e, scope)
    const p: PendingDelete = { event: e, scope, sendAt: Date.now() + 5000 }
    setPendingDelete(p)
    deleteTimer.current = setTimeout(() => void commit(p), 5000)
  }
  const undo = () => {
    const p = editsNow().pendingDelete
    if (!p) return
    if (deleteTimer.current) { clearTimeout(deleteTimer.current); deleteTimer.current = null }
    setPendingDelete(null)
    unhide(p.event)
  }
  // Leaving the page sends a waiting delete right away
  useEffect(() => () => { const p = editsNow().pendingDelete; if (p) void commit(p) }, [commit])

  // ── Save ──
  async function doSave(state: EditorState, d: Draft, scope: 'one' | 'all') {
    setEditor(null)
    const cal = calendars.find((c) => c.id === d.calendarId)
    const temp = `saving-${Date.now()}`
    const ev = state.event
    addSaving(previewEvent(d, cal, temp, ev), ev?.id)
    const r = state.mode === 'add'
      ? await post('calendar/create', { calendarId: d.calendarId, ...toRequest(d) })
      : await post('calendar/update', { key: keyOf(ev!), scope, moveTo: d.calendarId !== ev!.calendarId ? d.calendarId : undefined, ...toRequest(d) })
    if (r.ok) {
      // The server's list has it now; give the live update a moment to arrive
      setTimeout(() => dropSaving(temp, ev?.id), 1500)
    } else {
      dropSaving(temp, ev?.id)
      setEditor({ ...state, draft: d, error: r.error })
    }
  }
  const save = (d: Draft) => {
    if (!editor) return
    if (editor.mode === 'edit' && editor.event?.repeating) setChoice({ action: 'save', event: editor.event, draft: d })
    else void doSave(editor, d, 'one')
  }

  const add = (day: Date) => linked(() => setEditor({ mode: 'add', draft: newDraft(day, writable) }))
  const startEdit = (e: CalendarEvent) => linked(() => { setEvent(null); setEditor({ mode: 'edit', draft: draftFrom(e), event: e }) })
  const startDelete = (e: CalendarEvent) => linked(() => {
    setEvent(null)
    if (e.repeating) setChoice({ action: 'delete', event: e })
    else beginDelete(e, 'one')
  })

  const gone = edits.pendingDelete
  const layer = (
    <>
      {gone && <UndoBar id={String(gone.sendAt)} text={`Deleted ${gone.event.title}${gone.event.repeating ? (gone.scope === 'following' ? ', this and following' : ', only this one') : ''}`} onUndo={undo} />}
      {event && <EventSheet e={event} onClose={() => setEvent(null)} onEdit={canChange(event) ? () => startEdit(event) : undefined} onDelete={canChange(event) ? () => startDelete(event) : undefined} />}
      {editor && (
        <EventEditor key={`${editor.mode}-${editor.event?.id ?? 'new'}-${editor.error ?? ''}`} mode={editor.mode} initial={editor.draft} error={editor.error}
          // A repeating event stays on its own calendar (Google can't move one occurrence)
          calendars={editor.event?.repeating ? writable.filter((c) => c.id === editor.event!.calendarId) : writable}
          repeating={editor.event?.repeating} onSave={save} onClose={() => setEditor(null)} />
      )}
      {choice && (
        <RepeatChoice action={choice.action} event={choice.event} onCancel={() => setChoice(null)}
          onPick={(scope) => {
            const c = choice
            setChoice(null)
            if (c.action === 'delete') beginDelete(c.event, scope === 'following' ? 'following' : 'one')
            else if (editor && c.draft) void doSave(editor, c.draft, scope === 'all' ? 'all' : 'one')
          }} />
      )}
      {link && cw && <LinkGoogleSheet status={cw} onClose={() => setLink(null)} onLinked={() => { const t = link.then; setLink(null); t() }} />}
    </>
  )
  return { open: setEvent, add, layer }
}
