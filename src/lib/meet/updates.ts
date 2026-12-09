/**
 * The presenter screen's updates: the few room events worth a glance while
 * talking (a new question, the first answer in, everyone answered, the room
 * reacting). The screen shows one at a time as a quiet pill near the top
 * right; questions then wait as a count on the menu.
 *
 * Text only, never a question's words: the presenter screen is shared, and a
 * question reaches the room only when the presenter shows it.
 *
 * Pure, no imports: runs under `node --test`.
 */

/** What the screen compares between two reads of the room. */
export interface RoomSnapshot {
  /** Ids of the questions still waiting. */
  open: string[]
  /** The slide's activity while it's open: its id and how many answered. */
  activity: { id: string; answered: number } | null
  participants: number
}

export type RoomUpdate =
  | { kind: 'question'; count: number }
  | { kind: 'first'; activityId: string }
  | { kind: 'all'; activityId: string }
  | { kind: 'reactions' }

/** How long one update shows before the next (or before it settles). */
export const UPDATE_MS = 4_500
/** A reaction burst: this many reactions inside BURST_WINDOW_MS... */
export const BURST_MIN = 6
export const BURST_WINDOW_MS = 10_000
/** ...and then not again for this long. */
export const BURST_COOLDOWN_MS = 60_000

/**
 * What happened between two reads. Nothing on the first read (`prev` null:
 * a page load isn't news). Answers count only for the same open activity;
 * when the first answer is also the last, it's "everyone".
 */
export function roomUpdates(prev: RoomSnapshot | null, next: RoomSnapshot): RoomUpdate[] {
  if (!prev) return []
  const out: RoomUpdate[] = []
  const before = new Set(prev.open)
  const fresh = next.open.filter(id => !before.has(id)).length
  if (fresh > 0) out.push({ kind: 'question', count: fresh })
  const a = next.activity
  const b = prev.activity
  if (a && b && a.id === b.id && a.answered > b.answered) {
    const room = next.participants
    const all = room > 0 && a.answered >= room
    const wasAll = prev.participants > 0 && b.answered >= prev.participants
    if (all && !wasAll) out.push({ kind: 'all', activityId: a.id })
    else if (b.answered === 0) out.push({ kind: 'first', activityId: a.id })
  }
  return out
}

/**
 * Add an update to the waiting line: questions fold into one ("3 new
 * questions"), an answer update replaces an older one for the same
 * activity, and a second reactions update is dropped.
 */
export function queueUpdate(queue: RoomUpdate[], u: RoomUpdate): RoomUpdate[] {
  if (u.kind === 'question') {
    const i = queue.findIndex(q => q.kind === 'question')
    if (i >= 0) return queue.map((q, j) => (j === i && q.kind === 'question' ? { kind: 'question', count: q.count + u.count } : q))
    return [...queue, u]
  }
  if (u.kind === 'reactions') return queue.some(q => q.kind === 'reactions') ? queue : [...queue, u]
  const rest = queue.filter(q => !((q.kind === 'first' || q.kind === 'all') && q.activityId === u.activityId))
  return [...rest, u]
}

/** The pill's words. */
export function updateText(u: RoomUpdate): string {
  switch (u.kind) {
    case 'question':
      return u.count === 1 ? 'New question' : `${u.count} new questions`
    case 'first':
      return 'First answer is in'
    case 'all':
      return 'Everyone has answered'
    case 'reactions':
      return 'The room is reacting'
  }
}

/**
 * Whether the reactions make a burst at `now`: `samples` are the room's
 * running reaction total as seen over time (oldest first). A burst is
 * BURST_MIN or more inside BURST_WINDOW_MS, and none since `lastBurst`
 * within the cooldown.
 */
export function reactionBurst(samples: { at: number; total: number }[], now: number, lastBurst = 0): boolean {
  if (lastBurst && now - lastBurst < BURST_COOLDOWN_MS) return false
  const inWindow = samples.filter(s => now - s.at <= BURST_WINDOW_MS)
  if (inWindow.length < 1) return false
  // The total just before the window opened (or its first sample inside it).
  const older = samples.filter(s => now - s.at > BURST_WINDOW_MS)
  const base = older.length ? older[older.length - 1].total : inWindow[0].total
  const top = inWindow[inWindow.length - 1].total
  return top - base >= BURST_MIN
}
