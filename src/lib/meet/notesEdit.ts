/**
 * Editing one slide's notes (its prep: "Say first" and up to three points)
 * from the presenter's phone remote. The same fields and limits as the slide
 * editor; saved as the admin's own, so Kers never redrafts over it. Notes are
 * never shown to the room, so this is allowed while the meeting runs.
 *
 * Pure, imports by path only: runs under `node --test`.
 */

import { cleanPrep, LIMITS, type Prep } from '../meeting.ts'

/** The two fields as the form holds them. */
export interface NotesDraft {
  say: string
  points: string
}

export function notesDraft(prep: Pick<Prep, 'opener' | 'points'> | null | undefined): NotesDraft {
  return { say: prep?.opener ?? '', points: (prep?.points ?? []).join('\n') }
}

/** The form as a prep: one point per line, blank lines dropped, at most three, each cut to its limit. */
export function prepFromDraft(draft: NotesDraft, at: string | null): Prep {
  const points = draft.points
    .split('\n')
    .map(p => p.trim())
    .filter(Boolean)
    .slice(0, LIMITS.points)
  // cleanPrep keeps an emptied admin prep (so Kers doesn't refill it); it never returns null for `by: 'admin'`.
  const clean = cleanPrep({ opener: draft.say, points, by: 'admin', at })
  return clean ?? { opener: '', points: [], by: 'admin', at }
}

/** `agenda` with segment `id`'s prep replaced (the rest of it untouched), or null when there's no such segment. */
export function withPrep<T extends { id: string; prep?: unknown }>(agenda: T[], id: string, prep: T['prep']): T[] | null {
  if (!agenda.some(s => s.id === id)) return null
  return agenda.map(s => (s.id === id ? { ...s, prep } : s))
}
