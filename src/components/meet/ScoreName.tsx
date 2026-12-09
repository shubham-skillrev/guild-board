'use client'

import { useId, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { NAME_MAX } from '@/lib/meet/scoring'
import { OffStageSwitch } from '@/components/meet/Scoreboard'

/**
 * "Your name on the scoreboard": once per meeting, between activities. The
 * server has already picked one (adjective-animal); one tap keeps it, or
 * edit it first (filtered, unique in the meeting). "Keep me off the stage"
 * sits under it.
 */
export function ScoreName({
  name,
  offStage,
  onSave,
  onOffStage,
}: {
  name: string | null
  offStage: boolean
  /** Keep `next` (unchanged: just confirm). Resolves to an error to show, or null. */
  onSave: (next: string) => Promise<string | null>
  onOffStage: (on: boolean) => void
}) {
  const id = useId()
  const [value, setValue] = useState(name ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(await onSave(value.trim()))
    setBusy(false)
  }
  return (
    <form onSubmit={submit} aria-labelledby={`${id}-t`} className="gb-swap-in mt-5 rounded-(--radius-card) border border-border bg-paper px-4 py-4">
      <label id={`${id}-t`} htmlFor={id} className="text-[17px] font-semibold tracking-[-0.01em] text-ink">Your name on the scoreboard</label>
      <div className="mt-3 flex gap-2">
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
      {error && <p id={`${id}-e`} role="alert" className="mt-2 text-footnote text-vermillion-text">{error}</p>}
      <OffStageSwitch on={offStage} onChange={onOffStage} className="mt-2" />
    </form>
  )
}
