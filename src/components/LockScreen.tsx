import { useState, type FormEvent } from 'react'
import { Lock } from 'lucide-react'
import { useHome } from '../lib/useHome'

export function LockScreen() {
  const { lock, unlock } = useHome()
  const [code, setCode] = useState('')
  const [status, setStatus] = useState<'idle' | 'checking' | 'wrong'>('idle')
  const setup = lock === 'setup'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!code.trim()) return
    setStatus('checking')
    const result = await unlock(code)
    if (result !== 'ok') { setStatus('wrong'); setCode('') }
  }

  return (
    <main className="flex min-h-full items-center justify-center px-5">
      <div className="w-full max-w-[420px] rounded-[34px] bg-surface p-8 text-center text-ink shadow-[0_20px_60px_rgba(0,0,0,.18)]">
        <div className="mx-auto mb-5 flex h-15 w-15 items-center justify-center rounded-full bg-lift">
          <Lock size={26} strokeWidth={2.1} aria-hidden />
        </div>
        <h1 className="font-display text-[30px] font-semibold tracking-tight">Panel</h1>
        {setup ? (
          <p className="mt-3 text-[17px] text-ink-dim">
            No passcode is set yet. In Home Assistant, open Panel’s Configuration tab, fill in <b className="font-semibold text-ink">passcode</b>,
            press Save, then Restart.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-5">
            <label htmlFor="passcode" className="text-[17px] text-ink-dim">Enter the passcode to continue</label>
            <input
              id="passcode"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              autoFocus
              value={code}
              onChange={(e) => { setCode(e.target.value); setStatus('idle') }}
              className="mt-4 h-16 w-full rounded-[24px] bg-lift px-5 text-center font-display text-[26px] font-semibold tracking-[.2em] text-ink outline-none focus:bg-lift-strong"
            />
            <p className="mt-2 h-6 text-[17px] font-medium text-critical" role="alert">{status === 'wrong' ? 'That’s not it, try again' : ''}</p>
            <button type="submit" disabled={status === 'checking'}
              className="mt-2 h-16 w-full rounded-full bg-ink text-[20px] font-semibold text-on-ink disabled:opacity-50">
              {status === 'checking' ? 'Checking…' : 'Unlock'}
            </button>
            <p className="mt-5 text-[17px] text-ink-dim">This device stays signed in for a year.</p>
          </form>
        )}
      </div>
    </main>
  )
}
