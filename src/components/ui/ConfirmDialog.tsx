'use client'

import { useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'

/**
 * Confirmation for something that cannot be undone. The person types the
 * thing's name (say, "November 2026") before the button unlocks, which turns
 * a reflexive click into a deliberate act.
 */
export function ConfirmDialog({
  title,
  body,
  confirmText,
  actionLabel,
  pending,
  onConfirm,
  onClose,
}: {
  title: string
  body: string
  /** What must be typed to unlock the action. */
  confirmText: string
  actionLabel: string
  pending?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  const [typed, setTyped] = useState('')
  const matches = typed.trim().toLowerCase() === confirmText.trim().toLowerCase()

  return (
    <Modal title={title} onClose={onClose} className="max-w-md">
      <form
        className="p-5 space-y-4"
        onSubmit={e => { e.preventDefault(); if (matches && !pending) onConfirm() }}
      >
        <p className="text-footnote text-ink-soft leading-relaxed">{body}</p>
        <label className="block">
          <span className="block text-footnote text-ink mb-1.5">
            Type <span className="font-semibold">{confirmText}</span> to confirm
          </span>
          <input
            autoFocus
            value={typed}
            onChange={e => setTyped(e.target.value)}
            className="w-full h-10 px-3 bg-sumi border border-control-border rounded-(--radius-control) text-footnote text-ink"
          />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            variant="secondary"
            // The deep (light) / pale (dark) text shade as the fill, with the
            // surface colour as its text: 9.4:1 light, 8.6:1 dark.
            className="bg-vermillion-text text-paper hover:bg-vermillion-text hover:text-paper"
            disabled={!matches || pending}
          >
            {pending ? 'Working…' : actionLabel}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
