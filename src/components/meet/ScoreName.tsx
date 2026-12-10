'use client'

import { useId, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { NAME_MAX } from '@/lib/meet/scoring'
import { OffStageSwitch } from '@/components/meet/Scoreboard'

/**
 * "Your name on the scoreboard", between activities. The server has already
 * picked one (adjective-animal); one tap keeps it, or edit it first
 * (filtered, unique in the meeting). "Keep me off the stage" sits under it.
 * Once `confirmed` (kept or renamed on this device), it folds to one line,
 * "Playing as jolly-otter · change", that opens the card again.
 */
export function ScoreName({
  name,
  offStage,
  confirmed = false,
  onSave,
  onOffStage,
}: {
  name: string | null
  offStage: boolean
  confirmed?: boolean
  /** Keep `next` (unchanged: just confirm). Resolves to an error to show, or null. */
  onSave: (next: string) => Promise<string | null>
  onOffStage: (on: boolean) => void
}) {
  const id = useId()
  const [value, setValue] = useState(name ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const err = await onSave(value.trim())
    setError(err)
    setBusy(false)
    if (!err) setOpen(false)
  }
  if (confirmed && !open && name) {
    return (
      <p className="gb-swap-in mt-6 flex min-h-11 items-center gap-x-2 text-[16px] text-ink-muted">
        <span className="min-w-0 truncate">Playing as <span className="font-medium text-ink">{name}</span>{offStage && ' · off stage'}</span>
        <span aria-hidden>·</span>
        <button type="button" onClick={() => setOpen(true)} className="hit-area relative shrink-0 whitespace-nowrap text-ink underline underline-offset-2" aria-label={`Change your scoreboard name, ${name}`}>change</button>
      </p>
    )
  }
  return (
    <form onSubmit={submit} aria-labelledby={`${id}-t`} className="gb-swap-in mt-6 rounded-(--radius-card) border border-border bg-paper px-4 pb-2 pt-3">
      <label id={`${id}-t`} htmlFor={id} className="text-[16px] font-semibold tracking-[-0.01em] text-ink">Your scoreboard name</label>
      <div className="mt-2 flex gap-2">
        <Input
          id={id}
          value={value}
          onChange={e => { setValue(e.target.value); setError(null) }}
          maxLength={NAME_MAX}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? `${id}-e` : undefined}
          className="h-11 min-w-0 flex-1 text-[16px]"
        />
        <Button type="submit" disabled={busy || value.trim().length < 2} className="h-11">{busy ? 'Saving…' : 'That’s me'}</Button>
      </div>
      {error && <p id={`${id}-e`} role="alert" className="mt-2 text-[16px] text-vermillion-text">{error}</p>}
      <OffStageSwitch on={offStage} onChange={onOffStage} className="mt-1" />
    </form>
  )
}
