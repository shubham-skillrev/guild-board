/**
 * Meeting mode's audience activities (docs/06-meeting-mode.md, migration 046):
 * the shapes shared by /meet, the presenter screen and the API, how an answer
 * is cleaned, and how a room's answers become what the shared screen shows.
 *
 * Everything here switches on the activity's kind; each kind has a phone
 * renderer (components/meet/PhoneActivity.tsx) and a presenter renderer
 * (components/meet/ActivityPanel.tsx). The Boss Round's problems live in
 * ./boss.ts.
 *
 * Imports only ./boss.ts, ./bossStages.ts, ./profanity.ts and ./results.ts, by path, so the unit tests run it straight under
 * `node --test`.
 */

import { bossProblem } from './boss.ts'
import { isBlocked } from './profanity.ts'
import { bugConfig, cleanBugLine, cleanFill, cleanGuess, cleanOrder, codeLines, fillConfig, guessConfig, modeOf, orderConfig, predictConfig, publicConfig, quizTally, roomKind } from './bossStages.ts'
import { sharesOf } from './results.ts'
import type { MeetPost, MonthTask, PresenterNotes, PublicSegment } from '../meeting.ts'
import type { PublicQuestion } from './questions.ts'
import type { ReactionTotals } from './reactions.ts'
import type { MyScore, RoomScores } from './scoring.ts'
import type { MeetTheme } from './theme.ts'

/**
 * poll, word cloud, and the Boss Round's stages (./bossStages.ts): `predict`
 * (predict the output), `fill` (fill the blank) and `boss` (write it, the
 * original Boss Round; an old agenda's single Boss slide is one of these).
 */
export type ActivityKind = 'poll' | 'cloud' | 'boss' | 'predict' | 'fill'
/**
 * The kind the room goes by (PublicActivity): a row's kind, except that a
 * `predict` row with config.mode 'bug', 'guess' or 'order' is that kind
 * (bossStages.ts roomKind). Rows, agenda files and the editor keep the
 * row's kind.
 */
export type RoomKind = ActivityKind | 'bug' | 'guess' | 'order'
export type ActivityStatus = 'ready' | 'open' | 'closed'

/** The presenter screen hides poll counts this long after a poll opens. */
export const POLL_REVEAL_MS = 8000
export const CLOUD_MAX_WORDS = 3
export const CLOUD_WORD_MAX = 20
/** The most words the cloud shows (and the broadcast carries). */
export const CLOUD_SHOWN = 60
export const BLOCKED_MESSAGE = 'Kers didn’t like that one'

/** A meeting_activities row. */
export interface ActivityRow {
  id: string
  cycle_id: string
  segment_id: string
  kind: ActivityKind
  prompt: string
  options: unknown
  config: unknown
  status: ActivityStatus
  opened_at: string | null
  closed_at: string | null
  /** When it closes on its own (migration 048; lib/meet/timer.ts). Missing before 048, null when untimed. */
  closes_at?: string | null
  /** Cloud words the presenter hid (migration 051). Missing before 051. */
  hidden_words?: string[] | null
}

/** A meeting_responses row, as aggregate() needs it. */
export interface ResponseRow {
  participant_id: string
  slot: number
  value: unknown
}

/**
 * An activity as everyone may see it: the prompt and the room's answers in
 * aggregate. Never who answered what. This is the broadcast payload's core.
 */
export interface PublicActivity {
  id: string
  segmentId: string
  kind: RoomKind
  prompt: string
  options: string[]
  /**
   * Kind-specific setup (the Boss Round's problem; a stage's code, chips).
   * A quiz stage's right answer is only here once it has closed
   * (bossStages.ts publicConfig).
   */
  config: Record<string, unknown>
  status: ActivityStatus
  openedAt: string | null
  closedAt: string | null
  /** When it closes on its own (the countdown ring, lib/meet/timer.ts). Null or missing: untimed (before migration 048). */
  closesAt?: string | null
  /** People who answered at all. */
  answered: number
  /** Answers in total (cloud: words; poll: votes). */
  total: number
  /** poll: votes per option, in option order. predict: the same, once closed (null while open: no steering). bug: taps per line (line 1 first), once closed. */
  counts: number[] | null
  /** cloud: merged words, most typed first, at most CLOUD_SHOWN. */
  words: { word: string; n: number }[] | null
  /**
   * boss: people whose latest run passed every test (`passed`), people who
   * ran at all (`trying`), passed as a floored % of trying (`pct`), people
   * still at it (`coding`: started or ran, not passed) and the room's cheers.
   * predict / fill / bug / guess: `correct`, `answered`, `pct`, once closed
   * (null before). guess: right = within 10%.
   */
  tally: Record<string, number> | null
  /** guess, once closed: every guess, smallest first. Just numbers: never whose. */
  guesses?: number[] | null
}

/** The room: what /meet, the presenter screen and the `meeting:{id}` broadcast share. */
export interface RoomState {
  cycleId: string
  live: boolean
  /**
   * A live rehearsal is running (lib/meet/liveRehearsal.ts). `live` stays
   * false: only a phone whose MeetView says `rehearsal` (it holds the code)
   * treats the room as open.
   */
  rehearsal?: boolean
  /** How many joined. */
  participants: number
  /** The slide on the shared screen. */
  segment: string | null
  /** The open activity, else the current slide's (an activity slide's own, a results slide's `of`), else null. */
  activity: PublicActivity | null
  /** Whether any activity has opened yet: before that, /meet is the waiting area. */
  warm: boolean
  /** Server time, for the 8 s poll reveal and the countdown ring (clients correct their clock by it). */
  at: string
  /** False until migration 048 is applied: activities then have no countdown and never close on their own. */
  timerReady?: boolean
  /**
   * The ask-anything queue (lib/meet/questions.ts, migration 051): anonymous
   * text and vote counts, sorted, the top QUEUE_SHOWN. Missing before 051.
   */
  questions?: PublicQuestion[]
  /** The question the presenter pulled onto the shared screen, if any. */
  shownQuestion?: PublicQuestion | null
  /** The room's reaction totals (lib/meet/reactions.ts): the screen floats what's new. */
  reactions?: ReactionTotals
  /** False until migration 051 is applied: no reactions, no ask-anything. */
  extrasReady?: boolean
  /** Points are on for this meeting (migration 052 applied and not switched off; lib/meet/scoring.ts). */
  scoring?: boolean
  /** On a Standings or Podium slide: the top names and totals (never anything answered). */
  scores?: RoomScores | null
  /** Meeting mode's look (lib/meet/theme.ts), the presenter's choice: every phone and the remote follow it. */
  look?: MeetTheme
  /** How many of the shown content slide's pieces are on the shared screen (lib/meet/builds.ts). Missing: 0. Phones show them all anyway. */
  step?: number
  /** The scoreboard names that joined most recently, newest last (never off-stage ones): the screen's "▸ jolly-otter connected". */
  joins?: string[]
}

/** What this participant has answered on the open activity, slot by slot. */
export interface Mine {
  activityId: string
  values: Record<string, unknown>[]
}

/** Everything /meet shows one person (GET /api/meet). */
export interface MeetView {
  cycleId: string | null
  label: string | null
  /** False until migration 046 is applied. */
  ready: boolean
  /** In a live rehearsal, with its code: the room is open to this person, marked "Rehearsal". */
  rehearsal?: boolean
  /** The real meeting ended today (IST): the phone shows the goodbye. */
  ended?: boolean
  /** With `ended`: the month's task (lib/meeting.ts monthTask), pinned on the goodbye for everyone. */
  task?: MonthTask | null
  room: RoomState | null
  /** Signed in: their handle. They join with their account. */
  member: string | null
  /** Joined, and as whom. A guest's name is shown only on their own phone. */
  joined: { kind: 'member' | 'guest'; name: string | null } | null
  /** Their answers to the open activity. */
  mine: Mine | null
  /**
   * While live: the agenda as every phone may see it (cue and cards, never
   * prep), so a phone shows the segment on screen between activities.
   */
  agenda?: PublicSegment[]
  /** The board posts those cards show. */
  posts?: Record<string, MeetPost>
  /** The presenter's own notes: set only when this person is who presents (lib/meeting.ts phoneAgenda). */
  notes?: PresenterNotes | null
  /** The questions this person upvoted (ids): only ever their own. */
  voted?: string[]
  /** Points on: this person's scoreboard name, last points and rank (only ever their own). */
  score?: MyScore | null
}

/**
 * A Boss stage's small label above its question (bug, order, fill, write):
 * the slide's title ("Off by one"), since the question itself is generic
 * ("Which line is the bug?"). Null for other kinds, or a title that just
 * repeats the question.
 */
export function stageEyebrow(kind: RoomKind, title: string | null | undefined, prompt?: string): string | null {
  if (kind !== 'bug' && kind !== 'order' && kind !== 'fill' && kind !== 'boss') return null
  const t = title?.trim()
  return t && t !== prompt?.trim() ? t : null
}

/** Whatever the presenter or the seed stored as options, as strings. */
export function optionsOf(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((o): o is string => typeof o === 'string').slice(0, 4) : []
}

function objectOf(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
}

/**
 * A word-cloud entry as it's merged and shown: lower-cased, letters, digits,
 * spaces and `' + # . -` only (so "c++" and "node.js" survive), single
 * spaces, no punctuation at the ends, at most 20 characters. Null if
 * nothing is left.
 */
export function cleanWord(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const w = raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N} '+#.\-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.'\-]+|[.'\-]+$/g, '')
    .trim()
  const cut = [...w].slice(0, CLOUD_WORD_MAX).join('').trim()
  return cut || null
}

/** A whole number as sent: a number, or digits in a string. Anything else (null, "", true, [1]) is NaN, not 0. */
function whole(v: unknown): number {
  if (typeof v === 'number') return Number.isInteger(v) ? v : NaN
  return typeof v === 'string' && /^\d{1,3}$/.test(v) ? Number(v) : NaN
}

/** The most words one cloud may have hidden. */
export const HIDDEN_MAX = 100

/** A stored hidden-word list, cleaned the way the cloud merges words (so "C++ " hides "c++"). */
export function hiddenOf(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const w of raw) {
    const c = cleanWord(w)
    if (c && !out.includes(c)) out.push(c)
  }
  return out.slice(0, HIDDEN_MAX)
}

/** The list with `word` hidden too (unchanged if it's already there, empty or the list is full). */
export function hideWord(list: unknown, word: unknown): string[] {
  const now = hiddenOf(list)
  const w = cleanWord(word)
  return !w || now.includes(w) || now.length >= HIDDEN_MAX ? now : [...now, w]
}

/** The list without `word`. */
export function unhideWord(list: unknown, word: unknown): string[] {
  const w = cleanWord(word)
  return hiddenOf(list).filter(x => x !== w)
}

/** A cloud's words without the hidden ones. */
export function withoutHidden<T extends { word: string }>(words: T[], hidden: string[] | null | undefined): T[] {
  if (!hidden?.length) return words
  const set = new Set(hidden)
  return words.filter(w => !set.has(w.word))
}

export type Cleaned = { ok: true; value: Record<string, unknown> } | { ok: false; error: string }

/** An answer as sent by a phone, checked against its activity. Profanity is checked by the caller. */
export function cleanResponse(activity: Pick<ActivityRow, 'kind' | 'options'> & { config?: unknown }, raw: unknown): Cleaned {
  const r = objectOf(raw)
  // Spot the bug and guess the number are predict rows (bossStages.ts modeOf).
  const mode = activity.kind === 'predict' ? modeOf(activity.config) : null
  if (mode === 'bug') {
    const line = cleanBugLine(bugConfig(activity.config), r.line)
    return line !== null ? { ok: true, value: { line } } : { ok: false, error: 'Tap a line.' }
  }
  if (mode === 'guess') {
    const c = guessConfig(activity.config)
    const value = cleanGuess(c, r.value)
    return value !== null ? { ok: true, value: { value } } : { ok: false, error: `Pick a number from ${c.min} to ${c.max}.` }
  }
  if (mode === 'order') {
    const lines = cleanOrder(orderConfig(activity.config), r)
    return lines ? { ok: true, value: { lines } } : { ok: false, error: 'Put every line in first.' }
  }
  switch (activity.kind) {
    case 'poll':
    case 'predict': {
      const option = whole(r.option)
      const n = optionsOf(activity.options).length
      return Number.isInteger(option) && option >= 0 && option < n ? { ok: true, value: { option } } : { ok: false, error: 'Pick one of the options.' }
    }
    case 'fill': {
      const tokens = cleanFill(fillConfig(activity.config), r)
      return tokens ? { ok: true, value: { tokens } } : { ok: false, error: 'Fill every blank first.' }
    }
    case 'cloud': {
      const word = cleanWord(r.word)
      return word ? { ok: true, value: { word } } : { ok: false, error: 'Type a word first.' }
    }
    case 'boss': {
      // A phone watching the write stage cheers; a laptop says it started typing (the screen's "coding").
      if (r.cheer === true) return { ok: true, value: { cheer: true } }
      if (r.started === true) return { ok: true, value: { started: true } }
      // A run's result only, never the code: { passed, tests, of }.
      const problem = bossProblem(activity.config)
      if (!problem) return { ok: false, error: 'This Boss Round has no problem set.' }
      const tests = whole(r.tests)
      const of = whole(r.of)
      const fits = Number.isInteger(tests) && of === problem.cases.length && tests >= 0 && tests <= of
      if (!fits || typeof r.passed !== 'boolean' || r.passed !== (tests === of)) return { ok: false, error: 'That result doesn’t add up. Run the tests again.' }
      return { ok: true, value: { passed: r.passed, tests, of } }
    }
  }
}

/** The room's answers to one activity, as the shared screen shows them. */
export function aggregate(activity: ActivityRow, rows: ResponseRow[]): PublicActivity {
  const options = optionsOf(activity.options)
  const people = new Set(rows.map(r => r.participant_id))
  const out: PublicActivity = {
    id: activity.id,
    segmentId: activity.segment_id,
    kind: roomKind(activity.kind, activity.config),
    prompt: activity.prompt,
    options,
    // A quiz stage's answer stays on the server until it closes.
    config: publicConfig(activity.kind, activity.config, activity.status, activity.id),
    status: activity.status,
    openedAt: activity.opened_at,
    closedAt: activity.closed_at,
    closesAt: activity.closes_at ?? null,
    answered: people.size,
    total: 0,
    counts: null,
    words: null,
    tally: null,
  }
  switch (activity.kind) {
    case 'poll': {
      const counts = options.map(() => 0)
      // One vote per participant (slot 0 is unique per participant in the DB).
      const seen = new Set<string>()
      for (const r of rows) {
        if (r.slot !== 0 || seen.has(r.participant_id)) continue
        const o = Number(objectOf(r.value).option)
        if (Number.isInteger(o) && o >= 0 && o < counts.length) { counts[o]++; seen.add(r.participant_id) }
      }
      out.counts = counts
      out.total = seen.size
      break
    }
    case 'cloud': {
      // A word counts once per person, however often they typed it.
      const byWord = new Map<string, Set<string>>()
      for (const r of rows) {
        const w = cleanWord(objectOf(r.value).word)
        if (!w) continue
        const set = byWord.get(w) ?? new Set<string>()
        set.add(r.participant_id)
        byWord.set(w, set)
      }
      // The presenter's hidden words go everywhere at once (screen, phones, report), and so does
      // anything Kers' filter catches now that slipped in before (a word stored before a list update).
      const hidden = new Set(hiddenOf(activity.hidden_words))
      const words = [...byWord].filter(([word]) => !hidden.has(word) && !isBlocked(word)).map(([word, s]) => ({ word, n: s.size }))
      out.total = words.reduce((n, w) => n + w.n, 0)
      out.words = words.sort((a, b) => b.n - a.n || a.word.localeCompare(b.word)).slice(0, CLOUD_SHOWN)
      break
    }
    case 'predict':
    case 'fill': {
      // One locked answer per person (slot 0). Graded here, from what they tapped. Nothing until it closes.
      const t = quizTally(activity.kind, activity.config, rows)
      out.answered = out.total = t.answered
      const mode = activity.kind === 'predict' ? modeOf(activity.config) : null
      if (activity.status === 'closed') {
        out.tally = { ...t }
        if (mode === 'bug') {
          // Taps per line, for the reveal.
          const counts = codeLines(bugConfig(activity.config).code).map(() => 0)
          for (const v of firstAnswers(rows)) {
            const line = Number(v.line)
            if (Number.isInteger(line) && line >= 1 && line <= counts.length) counts[line - 1]++
          }
          out.counts = counts
        } else if (mode === 'guess') {
          out.guesses = firstAnswers(rows).map(v => Number(v.value)).filter(Number.isFinite).sort((a, b) => a - b)
        } else if (activity.kind === 'predict') {
          const counts = options.map(() => 0)
          const seen = new Set<string>()
          for (const r of rows) {
            if (r.slot !== 0 || seen.has(r.participant_id)) continue
            seen.add(r.participant_id)
            const o = Number(objectOf(r.value).option)
            if (Number.isInteger(o) && o >= 0 && o < counts.length) counts[o]++
          }
          out.counts = counts
          // The score is the right tile's share, worked out as the tiles' are (results.ts sharesOf):
          // the reveal never reads 66% beside a 67% tile.
          const answer = predictConfig(activity.config).answer
          if (answer !== null && answer < counts.length && t.answered) out.tally.pct = sharesOf(counts)[answer]
        }
      }
      break
    }
    case 'boss': {
      // Each person's latest run (slot 0, replaced on every run), once per person.
      // Slot 1 is a watcher's cheers ({ n }), slot 2 a laptop's "started typing".
      const seen = new Set<string>()
      const started = new Set<string>()
      let passed = 0
      let cheers = 0
      for (const r of rows) {
        const v = objectOf(r.value)
        if (r.slot === 1) { cheers += Math.max(0, Math.floor(Number(v.n) || 0)); continue }
        if (r.slot === 2) { started.add(r.participant_id); continue }
        if (r.slot !== 0 || seen.has(r.participant_id)) continue
        seen.add(r.participant_id)
        started.add(r.participant_id)
        if (v.passed === true) passed++
      }
      const trying = seen.size
      out.tally = { passed, trying, pct: trying ? Math.floor((passed / trying) * 100) : 0, coding: Math.max(0, started.size - passed), cheers }
      out.answered = out.total = trying
      break
    }
  }
  return out
}

/** Each person's locked answer (slot 0), once per person. */
function firstAnswers(rows: ResponseRow[]): Record<string, unknown>[] {
  const seen = new Set<string>()
  const out: Record<string, unknown>[] = []
  for (const r of rows) {
    if (r.slot !== 0 || seen.has(r.participant_id)) continue
    seen.add(r.participant_id)
    out.push(objectOf(r.value))
  }
  return out
}

/** Whether the presenter screen may show a poll's counts yet. */
export function pollRevealed(activity: Pick<PublicActivity, 'kind' | 'status' | 'openedAt'>, now: number): boolean {
  if (activity.kind !== 'poll' || activity.status === 'closed') return true
  if (activity.status !== 'open' || !activity.openedAt) return false
  return now - new Date(activity.openedAt).getTime() >= POLL_REVEAL_MS
}
