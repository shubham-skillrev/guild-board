/**
 * "The room wakes up": the presenter screen's answer meter. One sleepy
 * blob per person in the room; each one that has answered is awake. Counts
 * only: a seat is a slot in a crowd drawing, never a person, and the order
 * they wake in is shuffled so nobody can line a blob up with a face.
 *
 * Pure: runs under `node --test`.
 */

/** At most this many blobs on the screen; past it, one blob stands for several people. */
export const MAX_SEATS = 40

export interface Seats {
  /** Blobs drawn. */
  seats: number
  /** How many of them are awake. */
  awake: number
  /** People per blob (1 until the room outgrows MAX_SEATS). */
  per: number
}

export function roomSeats(answered: number, total: number, max = MAX_SEATS): Seats {
  const room = Math.max(0, total, answered)
  if (room === 0) return { seats: 0, awake: 0, per: 1 }
  const per = Math.ceil(room / max)
  const seats = Math.ceil(room / per)
  // Any answer wakes at least one blob; only a full room wakes them all.
  let awake = Math.round((answered / room) * seats)
  if (answered > 0) awake = Math.max(1, awake)
  if (answered < room) awake = Math.min(seats - 1, awake)
  return { seats, awake: Math.max(0, Math.min(seats, awake)), per }
}

/**
 * The order the blobs wake in: a fixed shuffle of 0..n-1 from a seed (the
 * activity id), so the same blob stays awake as more join in, and the crowd
 * lights up here and there rather than left to right.
 */
export function wakeOrder(n: number, seed: string): number[] {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    h ^= h >>> 16
    return (h >>> 0) / 4294967296
  }
  const order = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

/**
 * The line under the meter while it's open: read by the whole room, so it
 * nudges the stragglers without naming anyone.
 */
export function meterLine(answered: number, total: number): string {
  if (total <= 0) return answered ? 'Answers are coming in.' : 'Nobody’s in the room yet.'
  if (answered === 0) return 'Waiting for the first brave tap.'
  if (answered >= total) return 'Full house. Everyone’s in.'
  const f = answered / total
  if (f < 0.25) return 'The early birds are in.'
  if (f < 0.5) return 'Warming up. Phones out, everyone.'
  if (f < 0.75) return 'Over half the room. Keep them coming.'
  return 'Nearly there. Waiting on the last few.'
}

/** Kers' milestones while an activity is open: the moments he pipes up. */
export type Milestone = 'first' | 'half' | 'all'

export function milestoneOf(answered: number, total: number): Milestone | null {
  if (answered <= 0) return null
  if (total > 1 && answered >= total) return 'all'
  if (total >= 4 && answered >= Math.ceil(total / 2)) return 'half'
  return 'first'
}

export const MILESTONE_LINES: Record<Milestone, string[]> = {
  first: ['First one in. Show-off.', 'We have a first answer.', 'Someone’s keen.'],
  half: ['Half the room. Respectable.', 'Halfway. The rest of you, I can see you.', 'Half in. Phones, please.'],
  all: ['Everyone answered. Who are you people?', 'Full house. I’m touched.', 'All in. Close it before they change their minds.'],
}
