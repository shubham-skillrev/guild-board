/**
 * Rehearsal (/meet/present?rehearse=1): the presenter screen on the real
 * agenda and prep, the day before, with nothing live and nothing written.
 * Activities the presenter "opens" fill with sample answers here, over
 * about 25 s, so the poll's reveal, the cloud and the Boss Round can be
 * practised. Pure: no runtime imports, so it runs under `node --test`.
 */

import type { PublicActivity } from './activity.ts'
import { expired } from './timer.ts'
import { bugConfig, codeLines, guessConfig, isQuiz, predictConfig, publicConfig, quizGrader, tappable } from './bossStages.ts'

/** How many people the rehearsal pretends are in the room. */
export const REHEARSE_ROOM = 20
const FILL_MS = 25_000

/** Sample words: what a room might say, clearly not anyone's real answer. */
const SAMPLE_WORDS: [string, number][] = [
  ['coffee', 6], ['terminal', 5], ['vs code', 4], ['git', 3], ['vim', 3], ['notes', 2], ['tmux', 2],
  ['flaky tests', 2], ['meetings', 2], ['docker', 1], ['keyboard', 1], ['raycast', 1], ['figma', 1], ['ci', 1],
]

/** Split `total` by `shares`, whole numbers that add up (largest remainder). */
export function split(total: number, shares: number[]): number[] {
  const sum = shares.reduce((a, b) => a + b, 0) || 1
  const raw = shares.map(s => (s / sum) * total)
  const out = raw.map(Math.floor)
  let left = total - out.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0])
  for (const [, i] of order) {
    if (left-- <= 0) break
    out[i]++
  }
  return out
}

/** An activity's state in rehearsal, kept in the presenter's browser only. */
export interface RehearsedLocal {
  status: PublicActivity['status']
  openedAt: string | null
  /** Its countdown (lib/meet/timer.ts), as the server would store it. */
  closesAt?: string | null
}

/**
 * An activity in rehearsal: as stored (ready) until the presenter opens it,
 * then sample answers that grow for ~25 s from `openedAt`. Its countdown
 * runs as live: once `closesAt` passes it's closed, as the server would
 * close it. Never names anyone.
 */
export function rehearseActivity(
  a: PublicActivity,
  local: RehearsedLocal | undefined,
  now: number,
  room = REHEARSE_ROOM,
): PublicActivity {
  const closesAt = local?.closesAt ?? null
  const status = local?.status === 'open' && expired(closesAt, now) ? 'closed' : local?.status ?? 'ready'
  const openedAt = local?.openedAt ?? null
  // A Boss stage's right answer shows only once it has closed, as live (bossStages.ts publicConfig).
  const config = isQuiz(a.kind) ? publicConfig(a.kind, a.config, status, a.id) : a.config
  const base: PublicActivity = { ...a, config, status, openedAt, closedAt: status === 'closed' ? new Date(now).toISOString() : null, closesAt, answered: 0, total: 0, counts: null, words: null, tally: null }
  if (status === 'ready' || !openedAt) {
    if (a.kind === 'poll') base.counts = a.options.map(() => 0)
    return base
  }
  const progress = status === 'closed' ? 1 : Math.max(0, Math.min(1, (now - new Date(openedAt).getTime()) / FILL_MS))
  const answered = Math.round(room * 0.85 * progress)
  switch (a.kind) {
    case 'poll': {
      const shares = a.options.map((_, i) => [0.18, 0.4, 0.28, 0.14][i % 4])
      base.counts = split(answered, shares)
      base.answered = base.total = answered
      break
    }
    case 'cloud': {
      const words = SAMPLE_WORDS.map(([word, n]) => ({ word, n: Math.round(n * progress * (room / 20)) }))
        .filter(w => w.n > 0)
        .sort((x, y) => y.n - x.n || x.word.localeCompare(y.word))
      base.words = words
      base.total = words.reduce((s, w) => s + w.n, 0)
      base.answered = Math.min(answered, Math.ceil(base.total / 2))
      break
    }
    case 'order':
    case 'predict':
    case 'fill': {
      // Answers come in; the score and (predict) the split show once it closes, as live.
      base.answered = base.total = answered
      if (status === 'closed') {
        const correct = Math.round(answered * 0.6)
        base.tally = { correct, answered, pct: answered ? Math.floor((correct / answered) * 100) : 0 }
        if (a.kind === 'predict') {
          const right = predictConfig(a.config).answer ?? 0
          const wrong = a.options.map((_, i) => i).filter(i => i !== right)
          const rest = split(answered - correct, wrong.map((_, j) => [0.5, 0.3, 0.2][j % 3]))
          base.counts = a.options.map((_, i) => (i === right ? correct : rest[wrong.indexOf(i)] ?? 0))
        }
      }
      break
    }
    case 'bug': {
      base.answered = base.total = answered
      if (status === 'closed') {
        const { code, answer } = bugConfig(a.config)
        const lines = codeLines(code)
        const right = answer ?? 1
        const correct = Math.round(answered * 0.55)
        // The rest on the other lines a phone can tap (code, not a comment), the line after the bug most.
        const wrong = lines.map((l, i) => i + 1).filter(n => n !== right && tappable(lines, n))
        const rest = split(answered - correct, wrong.map(n => (n === right + 1 ? 3 : n === right - 1 ? 2 : 1)))
        base.counts = lines.map((_, i) => (i + 1 === right ? correct : rest[wrong.indexOf(i + 1)] ?? 0))
        base.tally = { correct, answered, pct: answered ? Math.floor((correct / answered) * 100) : 0 }
      }
      break
    }
    case 'guess': {
      base.answered = base.total = answered
      if (status === 'closed') {
        const { answer, min, max } = guessConfig(a.config)
        base.guesses = sampleGuesses(answered, answer ?? (min + max) / 2, min, max)
        const right = quizGrader('predict', { ...a.config, mode: 'guess' })
        const correct = base.guesses.filter(v => right({ value: v })).length
        base.tally = { correct, answered, pct: answered ? Math.floor((correct / answered) * 100) : 0 }
      }
      break
    }
    case 'boss': {
      const trying = Math.round(room * 0.8 * progress)
      const passed = Math.round(trying * 0.6 * progress)
      const started = Math.round(room * 0.5 * Math.min(1, progress * 3))
      base.tally = { passed, trying, pct: trying ? Math.floor((passed / trying) * 100) : 0, coding: Math.max(0, Math.max(started, trying) - passed), cheers: Math.round(14 * progress) }
      base.answered = base.total = trying
      break
    }
  }
  return base
}

/**
 * A room's guesses, made up and fixed (no randomness: the rehearsal looks the
 * same each time): spread around the answer, a few far off, inside the range.
 */
export function sampleGuesses(n: number, answer: number, min: number, max: number): number[] {
  const span = max - min
  // Multipliers on the answer: most people near it, some way off either side.
  const spread = [1, 0.5, 2, 0.8, 1.25, 0.25, 4, 0.95, 1.5, 0.6, 3, 1.1, 0.4, 2.5, 0.7, 1.05, 0.3, 1.8, 0.9, 1.3]
  const step = span >= 20 ? 1 : 0.1
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const m = spread[i % spread.length] * (1 + Math.floor(i / spread.length) * 0.07)
    const raw = answer === 0 ? min + span * ((i * 7) % 20) / 20 : answer * m
    out.push(Math.min(max, Math.max(min, Math.round(raw / step) * step)))
  }
  return out.map(v => Number(v.toFixed(2))).sort((a, b) => a - b)
}

/** Whether one locked quiz answer is right, against the stage's config with its answer. */
function quizRight(kind: 'predict' | 'fill' | 'bug' | 'guess' | 'order', config: unknown, value: Record<string, unknown> | undefined): boolean {
  const c = config && typeof config === 'object' ? (config as Record<string, unknown>) : {}
  const full = kind === 'bug' || kind === 'guess' || kind === 'order' ? { ...c, mode: kind } : c
  return quizGrader(kind === 'fill' ? 'fill' : 'predict', full)(value ?? {})
}

/**
 * One more person's answers (the rehearsing admin's own phone preview, or
 * preview) on top of an activity's sample answers, counted the way
 * the server's aggregate would: a vote, up to three words, a run's result,
 * a Boss quiz answer (graded against `full`, the stage's config with its
 * answer: the activity itself carries it only once closed).
 */
export function withAnswer(a: PublicActivity, values: Record<string, unknown>[] | null | undefined, full?: Record<string, unknown>): PublicActivity {
  if (!values?.length || a.status === 'ready') return a
  const out: PublicActivity = { ...a, answered: a.answered + 1 }
  switch (a.kind) {
    case 'predict':
    case 'fill':
    case 'bug':
    case 'guess':
    case 'order': {
      out.total = a.total + 1
      if (a.status === 'closed' && a.tally) {
        const right = quizRight(a.kind, full ?? a.config, values[0])
        const correct = (a.tally.correct ?? 0) + (right ? 1 : 0)
        out.tally = { correct, answered: out.answered, pct: Math.floor((correct / out.answered) * 100) }
        const option = Number(values[0]?.option)
        if (a.kind === 'predict' && a.counts && Number.isInteger(option) && option >= 0 && option < a.counts.length) out.counts = a.counts.map((c, i) => (i === option ? c + 1 : c))
        const line = Number(values[0]?.line)
        if (a.kind === 'bug' && a.counts && Number.isInteger(line) && line >= 1 && line <= a.counts.length) out.counts = a.counts.map((c, i) => (i === line - 1 ? c + 1 : c))
        const guess = Number(values[0]?.value)
        if (a.kind === 'guess' && Number.isFinite(guess)) out.guesses = [...(a.guesses ?? []), guess].sort((x, y) => x - y)
      }
      break
    }
    case 'poll': {
      const option = Number(values[0]?.option)
      if (!Number.isInteger(option) || !a.counts || option < 0 || option >= a.counts.length) return a
      out.counts = a.counts.map((c, i) => (i === option ? c + 1 : c))
      out.total = a.total + 1
      break
    }
    case 'cloud': {
      const words = [...(a.words ?? [])]
      for (const v of values) {
        const w = String(v.word ?? '')
        if (!w) continue
        const at = words.findIndex(x => x.word === w)
        if (at >= 0) words[at] = { ...words[at], n: words[at].n + 1 }
        else words.push({ word: w, n: 1 })
      }
      out.words = words.sort((x, y) => y.n - x.n || x.word.localeCompare(y.word))
      out.total = a.total + values.length
      break
    }
    case 'boss': {
      // Only a run counts (a "started" mark or a cheer doesn't).
      const run = values.find(v => typeof v.tests === 'number')
      if (!run) return a
      const { passed = 0, trying = 0 } = a.tally ?? {}
      const p = passed + (run.passed === true ? 1 : 0)
      const t = trying + 1
      out.tally = { ...a.tally, passed: p, trying: t, pct: Math.floor((p / t) * 100) }
      out.total = t
      break
    }
  }
  return out
}

/** The answers a local phone keeps for one activity after sending `value` (what POST /api/meet would return as `mine`). */
export function addAnswer(kind: PublicActivity['kind'], before: Record<string, unknown>[], value: Record<string, unknown>): Record<string, unknown>[] {
  // A poll vote (and a Boss quiz answer) locks on the first tap, as on the server (lib/meet/room.ts respond).
  if (kind === 'poll' || isQuiz(kind)) return before.length ? before : [value]
  // The write stage keeps its last run; a cheer or a "started" mark never replaces it.
  if (kind === 'boss') return value.cheer === true || value.started === true ? before : [value]
  if (kind !== 'cloud') return [value]
  const w = String(value.word ?? '')
  if (!w || before.some(v => v.word === w)) return before
  return [...before, { word: w }].slice(0, 3)
}
