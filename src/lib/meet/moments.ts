/**
 * The shared screen's moments (the arcade look, lib/meet/theme.ts): a word
 * that flashes over the stage for a beat, a blip from the laptop, Kers' face.
 *
 *   time       the clock ran out on an open activity        "TIME!"
 *   shipped    the presenter closed it with time to spare    "SHIPPED"
 *   allGreen   everyone in the room has answered             "ALL GREEN ✔"
 *
 * Pure: the screen keeps the last snapshot and asks what changed. Each
 * moment fires once per activity (a reopen can fire them again).
 */
export type Moment = 'time' | 'shipped' | 'allGreen'

export const MOMENT_WORDS: Record<Moment, string> = {
  time: 'TIME!',
  shipped: 'SHIPPED',
  allGreen: 'ALL GREEN ✔',
}

/** How long a moment's word stays up. */
export const MOMENT_MS = 1400

/** A close this close to the clock's end counts as the clock running out, not an early close. */
const TIME_SLACK_MS = 1500

export interface MomentSnap {
  id: string
  status: 'open' | 'closed' | string
  closesAt?: string | null
  answered: number
  /** The room's size when this was taken. */
  room: number
}

/** What happened between two snapshots of the screen's activity, if anything worth a moment. */
export function momentFor(prev: MomentSnap | null, cur: MomentSnap | null, now: number): Moment | null {
  if (!prev || !cur || prev.id !== cur.id) return null
  const due = cur.closesAt ? Date.parse(cur.closesAt) : NaN
  const ranOut = Number.isFinite(due) && now >= due - TIME_SLACK_MS
  if (prev.status === 'open' && cur.status === 'closed') return ranOut ? 'time' : 'shipped'
  if (prev.status === 'open' && cur.status === 'open' && cur.room > 0 && prev.answered < prev.room && cur.answered >= cur.room) return 'allGreen'
  return null
}

/** Whether a timed, open activity's clock has just run out (fires the TIME! moment before the server's close lands). */
export function clockRanOut(cur: MomentSnap | null, now: number): boolean {
  if (!cur || cur.status !== 'open' || !cur.closesAt) return false
  const due = Date.parse(cur.closesAt)
  return Number.isFinite(due) && now >= due
}

/** New answers landed since the last snapshot (the coin blip): how many, 0 if none. */
export function answersLanded(prev: MomentSnap | null, cur: MomentSnap | null): number {
  if (!prev || !cur || prev.id !== cur.id || cur.status !== 'open') return 0
  return Math.max(0, cur.answered - prev.answered)
}
