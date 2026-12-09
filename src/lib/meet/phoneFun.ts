/**
 * The phone's side of the fun: lines that react to what this person did.
 * Everything here is about the person holding the phone, shown only to
 * them; the room only ever sees counts.
 *
 * Pure: runs under `node --test`.
 */

/** After a lock-in: how many this person has answered today, said with some cheek. */
export function tallyLine(n: number): string {
  if (n <= 1) return 'Your first one. Welcome in.'
  if (n === 2) return 'Two for two.'
  if (n === 3) return 'Three in. Hat trick.'
  if (n < 6) return `${n} answers. Front-row energy.`
  return `${n} answers. You’re carrying this meeting.`
}

/** The line beside the mini room under a lock-in. */
export function withOthersLine(answered: number, total: number): string {
  const others = Math.max(0, answered - 1)
  if (others === 0) return 'You’re first. Bold.'
  if (total > 0 && answered >= total) return `You and all ${others} others. Full house.`
  return `You + ${others} ${others === 1 ? 'other' : 'others'} so far.`
}

/** The last stretch of the countdown, before this person has answered. */
export const HURRY_MS = 10_000
export function hurryLine(leftMs: number): string | null {
  if (leftMs <= 0 || leftMs > HURRY_MS) return null
  const s = Math.ceil(leftMs / 1000)
  return s <= 3 ? `${s}… tap anything!` : `${s} seconds left. Tap something!`
}

export type Verdict = { tone: 'right' | 'wrong' | 'none'; line: string }

/** A quiz once it closes, for this person: right, wrong, or sat it out. `pct` is the room's % right. */
export function quizVerdictFor(right: boolean | null, pct: number, answered: number): Verdict {
  if (right === null) return { tone: 'none', line: answered ? `You sat this one out. ${pct}% got it.` : 'You sat this one out. So did everyone.' }
  if (right) {
    if (answered <= 1) return { tone: 'right', line: 'Nailed it. And you were the only one playing.' }
    if (pct <= 40) return { tone: 'right', line: `Nailed it. Only ${pct}% did.` }
    if (pct >= 90) return { tone: 'right', line: 'Nailed it. So did nearly everyone, to be fair.' }
    return { tone: 'right', line: `Nailed it, with ${pct}% of the room.` }
  }
  const wrong = 100 - pct
  if (pct === 0) return { tone: 'wrong', line: 'Nope. Nobody got it, so you’re in good company.' }
  if (wrong >= 50) return { tone: 'wrong', line: `Nope. You and ${wrong}% of the room.` }
  return { tone: 'wrong', line: `Nope. ${pct}% saw it coming. Next one’s yours.` }
}

/** A poll once it closes, for this person: with the crowd, or not. */
export function pollVerdictFor(mine: number | null, counts: number[]): Verdict | null {
  const total = counts.reduce((n, c) => n + c, 0)
  if (mine === null || !total || counts[mine] === undefined) return null
  const pct = Math.round((counts[mine] / total) * 100)
  const top = Math.max(...counts)
  if (counts[mine] === top && counts.filter(c => c === top).length === 1) return { tone: 'right', line: `With the crowd: ${pct}% picked it too.` }
  if (counts[mine] === top) return { tone: 'right', line: `A dead heat, and you’re in it (${pct}%).` }
  if (counts[mine] === 1) return { tone: 'wrong', line: 'A minority of one. Defend it.' }
  if (pct <= 20) return { tone: 'wrong', line: `Minority report: just ${pct}% with you.` }
  return { tone: 'none', line: `${pct}% picked the same.` }
}

/** The day's key for the private tally (local time). */
export function tallyKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `gb-meet-answered-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Add an activity to the day's answered ids; returns the new list (no duplicates, capped). */
export function addAnswered(list: unknown, id: string): string[] {
  const ids = Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  return ids.includes(id) ? ids : [...ids, id].slice(-100)
}
