import { useState } from 'react'
import { ExternalLink, Link2 } from 'lucide-react'
import { Sheet } from '../Sheet'
import type { CalendarWrite } from '../../types'

/**
 * One-time step so Panel can add, edit and delete events: open Google's
 * sign-in, allow Calendar, then paste back the address Google ends on.
 * (Reading events keeps coming from Home Assistant.)
 */
export function LinkGoogleSheet({ status, onLinked, onClose }: { status: CalendarWrite; onLinked: () => void; onClose: () => void }) {
  const [opened, setOpened] = useState(false)
  const [pasted, setPasted] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function call(path: string, body?: unknown) {
    const res = await fetch(`/api/gcal/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error ?? 'That didn’t work')
    return json
  }

  async function open() {
    setError(null)
    // Open the tab first (tablets block tabs opened after a wait), then point it at Google
    const tab = window.open('', '_blank')
    try {
      const { url } = await call('link-start')
      if (tab) tab.location.href = url
      else window.location.assign(url)
      setOpened(true)
    } catch (e) {
      tab?.close()
      setError(e instanceof Error ? e.message : 'Couldn’t start the Google sign-in')
    }
  }

  async function finish() {
    setBusy(true); setError(null)
    try { await call('link-finish', { pasted }); onLinked() } catch (e) { setError(e instanceof Error ? e.message : 'That didn’t work') } finally { setBusy(false) }
  }

  const step = 'grid grid-cols-[36px_minmax(0,1fr)] items-start gap-4 text-[17px] leading-relaxed'
  const num = 'flex h-9 w-9 items-center justify-center rounded-full bg-lift-strong font-semibold'
  const go = 'flex h-14 w-fit items-center gap-2.5 rounded-full bg-ink px-6 text-[17px] font-semibold text-on-ink disabled:opacity-40'

  return (
    <Sheet title="Link Google Calendar" subtitle="Once, so Panel can add, edit and delete events" wide={false} top onClose={onClose}>
      {status.problem && <p className="rounded-[22px] bg-amber-dim px-5 py-3.5 text-[17px] font-semibold">{status.problem}</p>}

      {!status.configured ? (
        <div className="flex flex-col gap-4 rounded-[26px] bg-lift p-5 text-[17px] leading-relaxed">
          <p className="font-semibold">First, a Google sign-in key for Panel (once):</p>
          <div className={step}><span className={num}>1</span><span>In Google Cloud Console, open the <b>Home Assistant Dashboard</b> project → APIs &amp; Services → Credentials.</span></div>
          <div className={step}><span className={num}>2</span><span>Create credentials → OAuth client ID → type <b>Desktop app</b>, name it “Panel”.</span></div>
          <div className={step}><span className={num}>3</span><span>In Home Assistant: Settings → Apps → Panel → Configuration, paste the <b>Client ID</b> and <b>Client secret</b> into google_client_id and google_client_secret, Save, then restart Panel.</span></div>
        </div>
      ) : (
        <>
          <div className={step}>
            <span className={num}>1</span>
            <span className="flex flex-col gap-3">
              <span>Open Google’s sign-in, pick your account and allow Calendar.</span>
              <button type="button" onClick={open} className={go}><ExternalLink size={20} aria-hidden />{opened ? 'Open it again' : 'Open Google sign-in'}</button>
            </span>
          </div>
          <div className={step}>
            <span className={num}>2</span>
            <span className="flex flex-col gap-3">
              <span>Google finishes on a page that <b>won’t load</b> (it starts with 127.0.0.1). That’s expected. Copy that page’s whole address and paste it here.</span>
              <input value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="http://127.0.0.1:8099/google-linked?…" aria-label="Address from Google"
                className="h-15 w-full rounded-[22px] bg-lift px-5 text-[17px] text-ink outline-none placeholder:text-ink-dim focus:outline-3 focus:outline-ink" />
              <button type="button" onClick={finish} disabled={busy || !pasted.trim()} className={go}><Link2 size={20} aria-hidden />{busy ? 'Linking…' : 'Link'}</button>
            </span>
          </div>
        </>
      )}
      {error && <p role="alert" className="rounded-[22px] bg-amber-dim px-5 py-3.5 text-[17px] font-semibold">{error}</p>}
    </Sheet>
  )
}
