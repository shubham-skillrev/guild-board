/**
 * The shared screen's moments (the arcade look, lib/meet/theme.ts): a word
 * that flashes over the stage for a beat, a blip from the laptop, Kers' face.
 *
 *   time       the clock ran out on an open activity        "TIME!", "TIMEOUT"…
 *   shipped    the presenter closed it with time to spare    "SHIPPED", "MERGED"…
 *   allGreen   nearly everyone who joined has answered       "ALL GREEN ✔", "200 OK"…
 *              (ALL_GREEN_SHARE of them, at least ALL_GREEN_MIN answers:
 *              "joined" counts everyone who ever joined, not who's still here)
 *
 * Pure: the screen keeps the last snapshot and asks what changed. Each
 * moment fires once per activity (a reopen can fire them again).
 */
export type Moment = 'time' | 'shipped' | 'allGreen'

/** Each moment's words, in engineering voice; the screen takes the next one each time, so a meeting never repeats one back to back. */
export const MOMENT_WORDS: Record<Moment, readonly string[]> = {
  time: ['TIME!', 'TIMEOUT', 'CODE FREEZE', 'DEADLINE', 'EOF'],
  shipped: ['SHIPPED', 'MERGED', 'DEPLOYED', 'LGTM', 'PUSHED', 'RELEASED'],
  allGreen: ['ALL GREEN ✔', '200 OK', 'ALL ACKED', 'QUORUM ✔'],
}

/** The nth time a moment fires (0-based): its word, round the pool. */
export function momentWord(moment: Moment, n: number): string {
  const words = MOMENT_WORDS[moment]
  return words[((n % words.length) + words.length) % words.length]
}

/** How long a moment's word stays up. */
export const MOMENT_MS = 1400

/** ALL GREEN: this share of everyone who joined has answered (some have left; nobody tracks who's still here)... */
export const ALL_GREEN_SHARE = 0.9
/** ...and at least this many answers, so two people don't make a moment. */
export const ALL_GREEN_MIN = 3

/** Whether enough of the room has answered for ALL GREEN. */
export function allGreen(answered: number, room: number): boolean {
  return room > 0 && answered >= ALL_GREEN_MIN && answered >= Math.ceil(room * ALL_GREEN_SHARE)
}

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
  if (prev.status === 'open' && cur.status === 'open' && !allGreen(prev.answered, prev.room) && allGreen(cur.answered, cur.room)) return 'allGreen'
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
