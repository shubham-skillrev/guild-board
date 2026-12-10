/**
 * Live reactions (docs/08-meeting-mode-v2.md, Batch 4 extras, migration 051):
 * phones in /meet send 🔥 😂 👏; the server rate-limits each person, keeps a
 * count per person (meeting_reactions) and the room's totals ride the
 * existing `meeting:{cycle_id}` broadcast (RoomState.reactions). The shared
 * screen floats up the difference between two totals it has seen.
 *
 * Never stored in meeting_responses (the Boss Round uses its slots).
 * Pure, no imports: runs under `node --test`.
 */

export const REACTIONS = ['fire', 'laugh', 'clap'] as const
export type Reaction = (typeof REACTIONS)[number]
export const REACTION_EMOJI: Record<Reaction, string> = { fire: '🔥', laugh: '😂', clap: '👏' }
export const REACTION_LABEL: Record<Reaction, string> = { fire: 'Fire', laugh: 'Laugh', clap: 'Clap' }

/** One reaction per person this often; a faster tap is dropped quietly. */
export const REACT_GAP_MS = 1500
/** And at most this many per person per meeting. */
export const REACT_MAX = 60
/** The most floats one update may start per reaction (a burst after a missed broadcast stays calm). */
export const FLOAT_CAP = 6
/** The arcade look: at most this many sprites in the lane at once (more only lift the combo count). */
export const LANE_CAP = 12

export type ReactionTotals = Record<Reaction, number>

export function isReaction(v: unknown): v is Reaction {
  return typeof v === 'string' && (REACTIONS as readonly string[]).includes(v)
}

export function noReactions(): ReactionTotals {
  return { fire: 0, laugh: 0, clap: 0 }
}

const count = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0))

/** Whether one more reaction from a person who sent `n` so far, the last at `last` (ms, 0 = never), goes through. */
export function reactionAllowed(n: number, last: number, now: number): boolean {
  return n < REACT_MAX && (!last || now - last >= REACT_GAP_MS)
}

/** How many a meeting_reactions row holds in all. */
export function reactionCount(row: Partial<Record<Reaction, unknown>> | null | undefined): number {
  return row ? REACTIONS.reduce((n, r) => n + count(row[r]), 0) : 0
}

/** The room's totals from every person's row. */
export function sumReactions(rows: Partial<Record<Reaction, unknown>>[]): ReactionTotals {
  const out = noReactions()
  for (const row of rows) for (const r of REACTIONS) out[r] += count(row[r])
  return out
}

/**
 * What to float after the totals moved from `prev` to `next`: each new
 * reaction once, at most FLOAT_CAP of a kind per update. Nothing on the first
 * sight (`prev` null: a page load isn't a burst) or when a total went down
 * (a rehearsal wiped).
 */
export function reactionBursts(prev: ReactionTotals | null | undefined, next: ReactionTotals | null | undefined, cap = FLOAT_CAP): Reaction[] {
  if (!prev || !next) return []
  const out: Reaction[] = []
  for (const r of REACTIONS) {
    const d = count(next[r]) - count(prev[r])
    for (let i = 0; i < Math.min(Math.max(0, d), cap); i++) out.push(r)
  }
  return out
}

/**
 * How many new reactions arrived between two totals, uncapped (the arcade
 * lane's combo count). 0 on first sight or when a total went down, like
 * reactionBursts; a kind that went down adds nothing.
 */
export function reactionDelta(prev: ReactionTotals | null | undefined, next: ReactionTotals | null | undefined): number {
  if (!prev || !next) return 0
  return REACTIONS.reduce((n, r) => n + Math.max(0, count(next[r]) - count(prev[r])), 0)
}

// ─── The shared screen's stream (components/meet/RoomExtras.tsx ReactionStream) ───

/** How long one reaction floats up from the stage's foot to mid-screen, fading out on the way. */
export const STREAM_MS = 1900
/** A burst's starts are spread over this much, so they rise as a loose column, not a row. */
export const STREAM_SPREAD_MS = 500
/** Every reaction is out of the DOM by this long after it arrived, whatever its animation did. */
export const STREAM_TTL_MS = 2500
/** Under reduced motion: what came in fades in and out in place for this long, then goes. */
export const FLASH_MS = 1000

export type StreamItem = {
  id: number
  r: Reaction
  /** Where it starts across the lane, 0 (left) to 1 (right). */
  x: number
  /** ms after `born` it starts rising. */
  delay: number
  /** Which way it sways first: 1 or -1. */
  sway: 1 | -1
  born: number
}

/**
 * The new items for a burst: as many as the lane has room for (LANE_CAP on
 * screen in all; the rest only count in the combo), each its own x, start
 * and sway. `rand` is Math.random, injectable for tests.
 */
export function planStream(burst: readonly Reaction[], onScreen: number, now: number, firstId: number, rand: () => number = Math.random): StreamItem[] {
  const room = Math.max(0, LANE_CAP - Math.max(0, onScreen))
  return burst.slice(0, room).map((r, i) => ({
    id: firstId + i,
    r,
    x: Math.min(1, Math.max(0, rand())),
    // The first goes at once; the rest within the spread.
    delay: i === 0 ? 0 : Math.round(Math.min(1, Math.max(0, rand())) * STREAM_SPREAD_MS),
    sway: rand() < 0.5 ? -1 : 1,
    born: now,
  }))
}

/** What is still on screen at `now`: anything older than STREAM_TTL_MS goes, finished or not. */
export function streamLive<T extends { born: number }>(items: readonly T[], now: number, ttl = STREAM_TTL_MS): T[] {
  const live = items.filter(s => now - s.born < ttl)
  return live.length === items.length ? (items as T[]) : live
}

export type RiseFrame = { x: number; y: number; o: number }

/**
 * One float's path, `n` frames from the foot (y 0) to `rise` px up (y
 * negative) at a near-steady pace, a little quicker off the floor; a gentle sway of
 * `sway` px each way; fully shown until 55%, then faded out by the top.
 * Every x and y a whole multiple of `px` (the arcade's sprite pixel; 1 for
 * smooth), and the fade in `fadeSteps` levels (0: smooth).
 */
export function riseFrames(rise: number, sway: number, px = 1, n = 24, fadeSteps = 0): RiseFrame[] {
  const snap = (v: number) => (Math.round(v / px) * px) || 0
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    // A little quicker off the floor than at the top: a steady float, so a burst stays a column, not a clump.
    const eased = t * (1.3 - 0.3 * t)
    const left = t <= 0.55 ? 1 : (1 - t) / 0.45
    const o = i === 0 ? 0 : fadeSteps > 0 ? Math.ceil(left * fadeSteps - 1e-9) / fadeSteps : left
    return { x: snap(Math.sin(t * Math.PI * 2) * sway), y: -snap(rise * eased) || 0, o: Math.max(0, Math.min(1, o)) }
  })
}
