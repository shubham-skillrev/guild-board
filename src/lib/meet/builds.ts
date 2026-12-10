/**
 * Builds: a content slide's pieces arrive one press at a time on the shared
 * screen. The title, the section and the ▸ cue are there at once (step 0);
 * then each card (a board post, a Radar item), each debate side and each
 * note-card question, in reading order, one per → (PageDown, Space, the
 * clicker, the remote's Next). Once all are in, the next press moves on.
 * ← takes one piece back; going back into the slide before shows it fully
 * built (the Keynote way); a jump starts at step 0. Every other slide kind
 * (title, activity, results, standings, podium, meme, one big line) has no
 * pieces: it appears whole. Phones always show everything.
 *
 * The step lives on the server with the slide (the agenda's first slide
 * carries `build`, as it carries `look`), so the laptop and the phone remote
 * agree and a refresh resumes it. Pure, imports by path only: runs under
 * `node --test`.
 */

import { isRealCard, segmentCards, slideKind, type Segment, type SlideBuild } from '../meeting.ts'

export type BuildPiece = { kind: 'card' | 'side' | 'note'; index: number }

/** The most pieces a step may name (cards are capped at 6; this leaves room). */
export const MAX_STEP = 30

/**
 * A slide's pieces, in the order they arrive. Empty for any slide that isn't
 * a content slide, and for one with a single piece (it appears whole: one
 * press to show one thing is a wasted press). `hasPost` (the screen's posts)
 * leaves out a post card whose post is gone, as SegmentCards does, so no
 * press reveals nothing.
 */
export function buildSteps(seg: Pick<Segment, 'slide' | 'cards' | 'topicIds'> | null | undefined, opts: { hasActivity?: boolean; hasPost?: (id: string) => boolean } = {}): BuildPiece[] {
  if (!seg || slideKind(seg, !!opts.hasActivity) !== 'content') return []
  const cards = segmentCards(seg)
  const real = cards.filter(isRealCard).filter(c => c.kind !== 'post' || !opts.hasPost || opts.hasPost(c.postId))
  const sides = cards.filter(c => c.kind === 'side')
  const notes = cards.filter(c => c.kind === 'note')
  const pieces = [
    ...real.map((_, index) => ({ kind: 'card' as const, index })),
    ...sides.map((_, index) => ({ kind: 'side' as const, index })),
    ...notes.map((_, index) => ({ kind: 'note' as const, index })),
  ]
  return pieces.length > 1 ? pieces : []
}

/**
 * Whether the ▸ cue is up at `step`. On a slide of questions only (no cards)
 * the cue would point at an empty stage, so it waits for the first question
 * (its space stays reserved). Otherwise it's there from step 0.
 */
export function cueShown(pieces: BuildPiece[], step: number | undefined): boolean {
  if (step === undefined || !pieces.length || pieces.some(p => p.kind === 'card')) return true
  return clampStep(step, pieces.length) > 0
}

/** How many of each group are shown at `step` (undefined: everything, as on a phone or in the editor). */
export function revealed(pieces: BuildPiece[], step: number | undefined): { cards: number; sides: number; notes: number } {
  const n = step === undefined ? pieces.length : clampStep(step, pieces.length)
  const shown = pieces.slice(0, n)
  return {
    cards: shown.filter(p => p.kind === 'card').length,
    sides: shown.filter(p => p.kind === 'side').length,
    notes: shown.filter(p => p.kind === 'note').length,
  }
}

export function clampStep(step: number, total: number): number {
  return Number.isFinite(step) ? Math.max(0, Math.min(total, Math.floor(step))) : 0
}

/** Where the deck is: the slide and how many of its pieces are shown. */
export interface Place {
  idx: number
  step: number
}

/** → : the next piece, else the next slide at step 0. The last slide, fully built, stays. */
export function stepNext(at: Place, slides: number, total: (idx: number) => number): Place {
  if (at.step < total(at.idx)) return { idx: at.idx, step: at.step + 1 }
  if (at.idx < slides - 1) return { idx: at.idx + 1, step: 0 }
  return at
}

/** ← : one piece back, else the slide before, fully built. The first slide at step 0 stays. */
export function stepBack(at: Place, total: (idx: number) => number): Place {
  if (at.step > 0) return { idx: at.idx, step: Math.min(at.step, total(at.idx)) - 1 }
  if (at.idx > 0) return { idx: at.idx - 1, step: total(at.idx - 1) }
  return at
}

/** The stored build (on the agenda's first slide), if it's a valid one. */
export function buildOf(agenda: readonly { build?: unknown }[] | null | undefined): SlideBuild | null {
  return cleanBuild(agenda?.[0]?.build)
}

export function cleanBuild(raw: unknown): SlideBuild | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const segment = typeof r.segment === 'string' ? r.segment.trim().slice(0, 40) : ''
  const step = Number(r.step)
  if (!segment || !Number.isInteger(step) || step < 0 || step > MAX_STEP) return null
  return { segment, step }
}

/** The stored step for `segment`: its own when the build is about it, else 0 (a slide arrives at step 0). */
export function storedStep(agenda: readonly { build?: unknown }[] | null | undefined, segment: string | null | undefined): number {
  const b = buildOf(agenda)
  return b && segment && b.segment === segment ? b.step : 0
}

/** The agenda with `build` on its first slide only. */
export function withBuild<T extends { build?: SlideBuild }>(agenda: readonly T[], build: SlideBuild): T[] {
  return agenda.map((s, i) => {
    const { build: _drop, ...rest } = s
    void _drop
    return (i === 0 ? { ...rest, build } : rest) as T
  })
}
