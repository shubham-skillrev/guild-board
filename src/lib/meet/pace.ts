/**
 * The pace signal (migration 053): a phone in /meet can say "Too fast" or
 * "Lost me", quietly. Unscored, anonymous, and for the speaker only: the
 * presenter's phone remote shows a small gauge; the shared screen and the
 * other phones never see it.
 *
 *   stored     one signal per person, their latest (meeting_reactions.pace,
 *              pace_at), so tapping again never counts twice
 *   limited    one tap per person per PACE_GAP_MS (the server drops a
 *              faster one quietly, like a reaction)
 *   decaying   a signal counts for PACE_WINDOW_MS, fading as it ages
 *
 * Pure, no imports: runs under `node --test`.
 */

export const PACES = ['fast', 'lost'] as const
export type Pace = (typeof PACES)[number]
export const PACE_LABEL: Record<Pace, string> = { fast: 'Too fast', lost: 'Lost me' }

/** One tap per person this often. */
export const PACE_GAP_MS = 5_000
/** A signal counts this long, fading out. */
export const PACE_WINDOW_MS = 60_000
/** What the presenter's remote reads (a little over the window, so a late poll still fades smoothly). */
export const PACE_READ_MS = PACE_WINDOW_MS + 30_000

/** A signal as the presenter's remote gets it: which, and when. Never who. */
export interface PaceSignal {
  pace: Pace
  at: string
}

export function isPace(v: unknown): v is Pace {
  return typeof v === 'string' && (PACES as readonly string[]).includes(v)
}

/** Whether a person whose last signal went at `last` (ms, 0 = never) may send another now. */
export function paceAllowed(last: number, now: number): boolean {
  return !last || now - last >= PACE_GAP_MS
}

/** meeting_reactions rows as signals: only a known pace with a real time. */
export function paceSignals(rows: { pace?: unknown; pace_at?: unknown }[] | null | undefined): PaceSignal[] {
  const out: PaceSignal[] = []
  for (const r of rows ?? []) {
    if (!isPace(r.pace) || typeof r.pace_at !== 'string' || Number.isNaN(new Date(r.pace_at).getTime())) continue
    out.push({ pace: r.pace, at: r.pace_at })
  }
  return out
}

export interface PaceReading {
  /** How many people said it inside the window. */
  people: number
  /** Their weight, each fading from 1 to 0 over the window. */
  weight: number
}

export type PaceGauge = Record<Pace, PaceReading>

/**
 * The gauge at `now`: per pace, who said it inside the last PACE_WINDOW_MS
 * and how fresh. A signal from the future (a clock off by a little) counts
 * as fresh.
 */
export function paceGauge(signals: PaceSignal[] | null | undefined, now: number, windowMs = PACE_WINDOW_MS): PaceGauge {
  const out: PaceGauge = { fast: { people: 0, weight: 0 }, lost: { people: 0, weight: 0 } }
  for (const s of signals ?? []) {
    if (!isPace(s.pace)) continue
    const age = Math.max(0, now - new Date(s.at).getTime())
    if (!(age < windowMs)) continue
    out[s.pace].people++
    out[s.pace].weight += 1 - age / windowMs
  }
  return out
}

/** How full a pace's bar is: its weight over the room (at least a fifth of it, so one voice in a big room still shows). */
export function paceLevel(r: PaceReading, room: number): number {
  if (r.people <= 0) return 0
  return Math.min(1, Math.max(0.2, r.weight / Math.max(1, room)))
}

/** The remote's line for one pace: "3 say too fast", "1 is lost". */
export function paceLine(pace: Pace, people: number): string {
  if (pace === 'fast') return `${people} ${people === 1 ? 'says' : 'say'} too fast`
  return `${people} ${people === 1 ? 'is' : 'are'} lost`
}

/** The solo preview's gauge: a few made-up signals, fading like real ones. */
export function samplePace(now: number): PaceSignal[] {
  const ago = (s: number) => new Date(now - s * 1000).toISOString()
  return [
    { pace: 'fast', at: ago(8) },
    { pace: 'fast', at: ago(21) },
    { pace: 'fast', at: ago(40) },
    { pace: 'lost', at: ago(15) },
  ]
}
