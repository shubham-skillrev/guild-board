/**
 * Questions popping up on the shared screen, for the presenter
 * (components/meet/QuestionPops.tsx): each new question from the room
 * shows as a small card in the corner, with Spotlight (pull it to the
 * centre: the room's `shownQuestion`, ./roomExtras.ts showQuestion) and
 * Dismiss. One the presenter ignores tucks into the Menu's badge after
 * POP_MS. Dismissed, tucked and spotlit ones are "handled" here, kept per
 * browser, so a refresh doesn't pop them again; they stay in the queue (Q).
 *
 * Pure, imports by path only: runs under `node --test`.
 */

import type { PublicQuestion } from './questions.ts'

/** How long an ignored question stays up before it tucks into the menu. */
export const POP_MS = 20_000
/** The most cards in the stack; the rest wait behind a "+n more" chip. */
export const POP_SHOWN = 3
/** The handled list as stored: the newest this many. */
export const HANDLED_MAX = 200

type Q = Pick<PublicQuestion, 'id' | 'answered' | 'at'>

/**
 * The questions waiting to pop: still open, not the one on screen, not
 * handled here yet. Oldest first, so the newest is last (nearest the corner).
 */
export function pendingPops<T extends Q>(questions: readonly T[], handled: readonly string[], shownId: string | null): T[] {
  const done = new Set(handled)
  return questions
    .filter(q => !q.answered && q.id !== shownId && !done.has(q.id))
    .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
}

/** What the stack draws: the newest `max`, and how many more wait behind them. */
export function popStack<T>(pending: readonly T[], max = POP_SHOWN): { shown: T[]; more: number } {
  const shown = pending.slice(-max)
  return { shown, more: pending.length - shown.length }
}

/** The newest waiting (what S spotlights and X dismisses), or null. */
export function newestPop<T>(pending: readonly T[]): T | null {
  return pending.length ? pending[pending.length - 1] : null
}

/**
 * Which pending questions have been up for `ms` since this screen first saw
 * them (`firstSeen`, ms by id), so they tuck. One never seen isn't due.
 */
export function duePops(pending: readonly Pick<Q, 'id'>[], firstSeen: Readonly<Record<string, number>>, now: number, ms = POP_MS): string[] {
  return pending.filter(q => firstSeen[q.id] !== undefined && now - firstSeen[q.id] >= ms).map(q => q.id)
}

/** The handled list with `ids` added: unique, newest last, at most `max`. */
export function addHandled(list: readonly string[], ids: readonly string[], max = HANDLED_MAX): string[] {
  const add = ids.filter(Boolean)
  if (!add.length) return [...list]
  const out = [...list.filter(id => !add.includes(id)), ...new Set(add)]
  return out.slice(-max)
}

/** A handled list read back from storage: strings only, never anything else. */
export function readHandled(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(-HANDLED_MAX) : []
}
