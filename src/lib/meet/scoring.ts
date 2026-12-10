/**
 * Points, standings and the podium (ported from stdin's scoring model, its
 * SPEC §6): attention plus accuracy, per meeting, when the meeting has
 * scoring on (meetings.scoring, migration 052).
 *
 *   took part in a poll, word cloud or any quiz              +100
 *   right answer on a quiz (predict, fill, bug, guess, …)    +200
 *   speed bonus on a right answer                            +0..+50, round(50 × (1 − t / T))
 *   Boss Round write stage: started it, ran it or cheered    +100
 *   Boss Round write stage: every test passed                no points, a "</> Passed" badge
 *
 * Guess the number is right within 10% (bossStages.ts gradeGuess); the speed
 * bonus applies as usual. Ties: more right answers, then the lower total
 * answer time; still tied, they share the rank (1, 1, 3). "Keep me off the
 * stage" ranks a person but never puts them on the big screen, and nor does
 * having no scoreboard name.
 *
 * Computed at read time from meeting_responses (lib/meet/scoreboard.ts):
 * only closed activities count, graded from what was tapped against the
 * row's own config (never from a phone saying "right"). Poll, cloud and
 * question answers stay anonymous: only names and totals are public.
 *
 * Pure, imports by path: runs under `node --test`, safe on the client.
 */

import type { ActivityKind, ActivityRow, RoomKind } from './activity.ts'
import { quizGrader, roomKind } from './bossStages.ts'
import { learnOf, shortPrompt, type Learn } from './learn.ts'
import { isBlocked } from './profanity.ts'
import { durationFor, totalMs } from './timer.ts'

export const POINTS = {
  /** Taking part: any answer on a poll, cloud or quiz. */
  answered: 100,
  /** A right answer on a quiz, on top of taking part. */
  right: 200,
  /** The most a right answer's speed adds. */
  speedMax: 50,
  /** The Boss Round's write stage: started, ran or cheered. */
  codeTookPart: 100,
} as const

/**
 * How each kind scores. The one place a new kind goes: one line here (a
 * graded kind is graded by bossStages.ts quizGrader).
 */
export type ScoreRule = 'took-part' | 'graded' | 'code'
export const SCORE_RULE: Record<RoomKind, ScoreRule> = {
  poll: 'took-part',
  cloud: 'took-part',
  predict: 'graded',
  fill: 'graded',
  bug: 'graded',
  guess: 'graded',
  order: 'graded',
  boss: 'code',
}

export type Badge = 'passed'
export const BADGE_LABEL: Record<Badge, string> = { passed: '</> Passed' }

/** One stored answer: who, when (ms after the activity opened), which slot, what. */
export interface Response {
  participant: string
  at: number
  slot: number
  value: Record<string, unknown>
}

/** What one participant earned on one activity. */
export interface Scored {
  participant: string
  points: number
  /** Graded kinds: right or not. Polls, clouds and the write stage: null. */
  correct: boolean | null
  /** Their answer time, for the tie-break (ms). The write stage doesn't count towards it. */
  timeMs: number
  badges: Badge[]
}

/** The speed bonus for a right answer `t` ms after opening, in an activity `T` ms long. */
export function speedBonus(t: number, T: number): number {
  if (!(T > 0) || !Number.isFinite(t)) return 0
  const f = 1 - Math.max(0, t) / T
  return Math.max(0, Math.min(POINTS.speedMax, Math.round(POINTS.speedMax * f)))
}

/** Whether one locked answer is right, for a row's kind (its mode in config), against its full config. */
export function isRight(kind: ActivityKind, config: unknown, value: Record<string, unknown> | null | undefined): boolean {
  if (!value || SCORE_RULE[roomKind(kind, config)] !== 'graded') return false
  if (kind !== 'predict' && kind !== 'fill') return false
  return quizGrader(kind, config)(value)
}

/**
 * Score one closed activity in one pass. `kind` and `config` are the row's
 * (config with its answer); `responses` every answer it got (any order);
 * `durationMs` its set duration (T). One entry per participant who took part.
 */
export function scoreActivity(kind: ActivityKind, config: unknown, responses: Response[], durationMs: number): Scored[] {
  const rule = SCORE_RULE[roomKind(kind, config)] ?? 'took-part'
  const byWho = new Map<string, Response[]>()
  for (const r of [...responses].sort((a, b) => a.at - b.at)) {
    const list = byWho.get(r.participant)
    if (list) list.push(r)
    else byWho.set(r.participant, [r])
  }
  const out: Scored[] = []
  for (const [participant, list] of byWho) {
    if (rule === 'code') {
      // Any row is taking part: a run (slot 0), cheers (slot 1), "started typing" (slot 2).
      const passed = list.some(r => r.slot === 0 && r.value.passed === true)
      out.push({ participant, points: POINTS.codeTookPart, correct: null, timeMs: 0, badges: passed ? ['passed'] : [] })
      continue
    }
    // Answers lock on the first tap: the first slot-0 answer is the one that counts.
    const first = list.find(r => r.slot === 0) ?? list[0]
    const at = Math.max(0, first.at)
    if (rule === 'took-part') {
      out.push({ participant, points: POINTS.answered, correct: null, timeMs: at, badges: [] })
      continue
    }
    const right = isRight(kind, config, first.value)
    out.push({ participant, points: POINTS.answered + (right ? POINTS.right + speedBonus(at, durationMs) : 0), correct: right, timeMs: at, badges: [] })
  }
  return out
}

export interface Participant {
  id: string
  /** Their scoreboard name; null: none yet (ranked, never on the big screen). */
  nickname: string | null
  /** "Keep me off the stage": ranked, never on the big screen. */
  offStage?: boolean
}

export interface StandingRow {
  id: string
  nickname: string | null
  points: number
  /** Right answers (the first tie-break). */
  right: number
  /** Total answer time in ms (the second tie-break, lower wins). */
  timeMs: number
  /** Activities taken part in. */
  answered: number
  badges: Badge[]
  /** 1-based; tied rows share it (1, 1, 3). */
  rank: number
  offStage: boolean
}

/**
 * Everyone who joined, summed over the scored activities, best first.
 * People with no points yet are listed too, so a phone can say "6th of 18".
 */
export function standings(participants: Participant[], activities: Scored[][]): StandingRow[] {
  const rows = new Map<string, StandingRow>()
  for (const p of participants) rows.set(p.id, { id: p.id, nickname: p.nickname, points: 0, right: 0, timeMs: 0, answered: 0, badges: [], rank: 0, offStage: !!p.offStage })
  for (const list of activities) {
    for (const s of list) {
      const row = rows.get(s.participant)
      if (!row) continue
      row.points += s.points
      row.right += s.correct ? 1 : 0
      row.timeMs += s.timeMs
      row.answered += 1
      for (const b of s.badges) if (!row.badges.includes(b)) row.badges.push(b)
    }
  }
  const sorted = [...rows.values()].sort((a, b) => b.points - a.points || b.right - a.right || a.timeMs - b.timeMs || (a.nickname ?? '￿').localeCompare(b.nickname ?? '￿') || a.id.localeCompare(b.id))
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1]
    r.rank = prev && prev.points === r.points && prev.right === r.right && prev.timeMs === r.timeMs ? prev.rank : i + 1
  })
  return sorted
}

/** The rows the big screen may show: the first `n` with a name who aren't off the stage, keeping their true rank. Nobody at 0. */
export function onStage(rows: StandingRow[], n: number): StandingRow[] {
  return rows.filter(r => !r.offStage && !!r.nickname && r.points > 0).slice(0, n)
}

// ─── Read time: from the stored rows ───────────────────────────

/** A meeting_responses row as the scoreboard reads it. */
export interface StoredResponse {
  activity_id: string
  participant_id: string
  slot: number
  value: unknown
  created_at: string
}

export interface Board {
  rows: StandingRow[]
  /** Each closed activity's points, by activity id, then participant id. */
  byActivity: Map<string, Map<string, Scored>>
  /** The scored rounds that count and carry a learn link (lib/meet/learn.ts), in agenda order: for each phone's reading list. */
  rounds?: LearnRound[]
}

/** A closed, scored round with a learn link. */
export interface LearnRound {
  id: string
  prompt: string
  rule: ScoreRule
  learn: Learn
}

/**
 * The scoreboard from what's stored: closed activities only (an open quiz's
 * points would give its answer away), each answer timed from its
 * activity's opened_at, T from opened_at to closes_at (else the slide's
 * duration), graded against the row's own config.
 */
export function boardFrom(
  activities: (Pick<ActivityRow, 'id' | 'kind' | 'config' | 'status' | 'opened_at' | 'closes_at' | 'segment_id'> & { prompt?: string })[],
  participants: Participant[],
  responses: StoredResponse[],
  slides: { id: string; duration_s?: unknown; slide?: unknown }[] = [],
): Board {
  // Activities after the podium (the closing feedback) count for nothing: the podium was the last word on points.
  const podium = slides.map(s => s.slide).lastIndexOf('podium')
  const afterPodium = (segment: string | null | undefined) => podium >= 0 && slides.findIndex(s => s.id === segment) > podium
  const closed = activities.filter(a => a.status === 'closed' && !!a.opened_at && !afterPodium(a.segment_id))
  const opened = new Map(closed.map(a => [a.id, new Date(a.opened_at!).getTime()]))
  const byAct = new Map<string, Response[]>()
  for (const r of responses) {
    if (!opened.has(r.activity_id)) continue
    const value = r.value && typeof r.value === 'object' && !Array.isArray(r.value) ? (r.value as Record<string, unknown>) : {}
    const list = byAct.get(r.activity_id) ?? []
    list.push({ participant: r.participant_id, slot: r.slot, value, at: new Date(r.created_at).getTime() - opened.get(r.activity_id)! })
    byAct.set(r.activity_id, list)
  }
  const byActivity = new Map<string, Map<string, Scored>>()
  const lists: Scored[][] = []
  for (const a of closed) {
    const T = totalMs(a.opened_at, a.closes_at) ?? durationFor(roomKind(a.kind, a.config), slides.find(s => s.id === a.segment_id)) * 1000
    const scored = scoreActivity(a.kind, a.config, byAct.get(a.id) ?? [], T)
    lists.push(scored)
    byActivity.set(a.id, new Map(scored.map(x => [x.participant, x])))
  }
  return { rows: standings(participants, lists), byActivity, rounds: learnRounds(closed, slides) }
}

/** The counted rounds that are scored (right or wrong, or the write stage) and carry a valid learn link, in agenda order. */
export function learnRounds(activities: { id: string; kind: ActivityKind; config: unknown; prompt?: string; segment_id: string }[], slides: { id: string; title?: unknown }[] = []): LearnRound[] {
  const at = (segment: string) => {
    const i = slides.findIndex(s => s.id === segment)
    return i < 0 ? Number.MAX_SAFE_INTEGER : i
  }
  // A row is named by its slide's title ("Off by one"), not the round's generic question ("Which line is the bug?").
  const label = (a: { prompt?: string; segment_id: string }) => {
    const title = slides.find(s => s.id === a.segment_id)?.title
    return typeof title === 'string' && title.trim() ? title.trim() : a.prompt ?? ''
  }
  const out: { round: LearnRound; at: number }[] = []
  activities.forEach(a => {
    const rule = SCORE_RULE[roomKind(a.kind, a.config)] ?? 'took-part'
    const learn = rule === 'took-part' ? null : learnOf(a.config)
    if (learn) out.push({ round: { id: a.id, prompt: label(a), rule, learn }, at: at(a.segment_id) })
  })
  return out.sort((x, y) => x.at - y.at).map(x => x.round)
}

/** Whether a participant missed a scored round: a quiz not answered right, the write stage not passed (or no answer at all). */
export function missedRound(rule: ScoreRule, mine: Scored | null | undefined): boolean {
  if (!mine) return true
  return rule === 'code' ? !mine.badges.includes('passed') : mine.correct !== true
}

/** One row of a phone's reading list: the round, short, and where to learn it. */
export interface ReadingItem {
  activityId: string
  prompt: string
  title: string
  url: string
}

/** This participant's reading list: every counted round with a learn link they missed, in agenda order. */
export function readingList(board: Pick<Board, 'byActivity' | 'rounds'>, participant: string): ReadingItem[] {
  return (board.rounds ?? [])
    .filter(r => missedRound(r.rule, board.byActivity.get(r.id)?.get(participant)))
    .map(r => ({ activityId: r.id, prompt: shortPrompt(r.prompt), title: r.learn.title, url: r.learn.url }))
}

/**
 * Whether `segment` is where phones show their reading list: the last slide
 * (the thanks), unless it's an activity, its results or a scoreboard.
 */
export function readingSlide(agenda: unknown, segment: string | null | undefined): boolean {
  if (!segment || !Array.isArray(agenda)) return false
  const slides = agenda as { id?: unknown; slide?: unknown }[]
  const i = slides.findIndex(s => s?.id === segment)
  if (i < 0) return false
  const kind = slides[i].slide
  if (!kind || kind === 'activity' || kind === 'results' || kind === 'standings' || kind === 'podium') return false
  return i === slides.length - 1
}

/** Scoring is on for this meeting row: migration 052 is applied (the column is there) and it isn't switched off. */
export function scoringOn(meeting: Record<string, unknown> | null | undefined): boolean {
  return !!meeting && 'scoring' in meeting && meeting.scoring !== false
}

/** Whether an error only means migration 052 isn't applied. */
export function missing052(error: { message?: string; code?: string } | null | undefined): boolean {
  return !!error && (error.code === '42703' || error.code === 'PGRST204' || /score_name|off_stage|scoring/.test(error.message ?? ''))
}

/** Which scoreboard slide `segment` is, if it is one. */
export function boardSlide(agenda: unknown, segment: string | null | undefined): 'standings' | 'podium' | null {
  if (!segment || !Array.isArray(agenda)) return null
  const s = (agenda as { id?: unknown; slide?: unknown }[]).find(x => x?.id === segment)
  return s?.slide === 'standings' || s?.slide === 'podium' ? s.slide : null
}

// ─── What the room and a phone get ─────────────────────────────

/** One row on the big screen: a name and a total, nothing else. */
export interface PublicStanding {
  rank: number
  name: string
  points: number
  passed?: boolean
}

/** The standings or podium slide's data, in the room's broadcast. */
export interface RoomScores {
  /** Top 5 (standings) or top 3 (podium), on-stage people only. */
  top: PublicStanding[]
  /** How many are ranked. */
  ranked: number
}

/** This phone's own score (MeetView.score), only ever sent to that phone. */
export interface MyScore {
  /** Their scoreboard name (one is assigned on joining; editable). */
  name: string | null
  offStage: boolean
  /** The shown activity's points for this phone, once it has closed. */
  last?: { activityId: string; points: number; correct: boolean | null; passed: boolean } | null
  /** On a standings or podium slide: where they stand. */
  rank?: { rank: number; of: number; points: number; passed: boolean } | null
  /** On the last slide (readingSlide): the scored rounds they missed that have a learn link. Empty: all green. */
  reading?: ReadingItem[] | null
}

/**
 * The big screen's rows, ranked among themselves: someone off the stage leaves no gap, so the
 * podium always reads 1st, 2nd, 3rd. Ties keep sharing a place. (Their phone keeps the true rank.)
 */
export function publicTop(rows: StandingRow[], n: number): PublicStanding[] {
  const shown = onStage(rows, n)
  return shown.map((r, i) => {
    let at = i
    while (at > 0 && shown[at - 1].rank === r.rank) at--
    return { rank: at + 1, name: r.nickname!, points: r.points, ...(r.badges.includes('passed') ? { passed: true } : {}) }
  })
}

/** How many the standings slide and the podium put on the big screen. */
export const STANDINGS_TOP = 5
export const PODIUM_TOP = 3

// ─── Words ─────────────────────────────────────────────────────

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st, 22nd. */
export function ordinal(n: number): string {
  const s = Math.abs(n) % 100
  if (s >= 11 && s <= 13) return `${n}th`
  switch (s % 10) {
    case 1:
      return `${n}st`
    case 2:
      return `${n}nd`
    case 3:
      return `${n}rd`
    default:
      return `${n}th`
  }
}

/** "1,234 XP": meeting mode calls points XP (the arcade theme); the data stays `points`. */
export function pointsText(n: number): string {
  return `${n.toLocaleString('en-US')} XP`
}

/** The podium as one sentence for screen readers: "1st sleepy-otter, 2,350 XP. 2nd …". */
export function podiumText(rows: PublicStanding[]): string {
  if (!rows.length) return 'Nobody on the podium yet.'
  return rows.map(r => `${ordinal(r.rank)} ${r.name}, ${pointsText(r.points)}${r.passed ? ', passed the Boss Round' : ''}.`).join(' ')
}

/** The phone's line after a scored activity closes: "+250 XP · right", "+100 XP · took part". */
export function pointsLine(s: { points: number; correct: boolean | null; passed?: boolean }): string {
  const what = s.correct === true ? 'right' : s.correct === false ? 'not this time' : s.passed ? 'passed' : 'took part'
  return `+${s.points} XP · ${what}`
}

// ─── Scoreboard names ──────────────────────────────────────────

export const NAME_MIN = 2
export const NAME_MAX = 24

const ADJECTIVES = [
  'sleepy', 'brave', 'curious', 'jolly', 'quiet', 'sunny', 'swift', 'clever', 'cosy', 'witty',
  'bold', 'calm', 'eager', 'fuzzy', 'gentle', 'happy', 'lucky', 'mellow', 'nimble', 'plucky',
  'quirky', 'snappy', 'spry', 'steady', 'zesty', 'chirpy', 'dapper', 'breezy', 'cheeky', 'keen',
]
const ANIMALS = [
  'otter', 'panda', 'falcon', 'koala', 'heron', 'badger', 'lynx', 'gecko', 'puffin', 'yak',
  'mongoose', 'peacock', 'tiger', 'dolphin', 'hedgehog', 'parrot', 'beaver', 'walrus', 'ibex', 'squirrel',
  'turtle', 'fox', 'owl', 'llama', 'magpie', 'narwhal', 'seal', 'wombat', 'crane', 'sloth',
]

/** A suggested scoreboard name: adjective-animal. `n` picks one (a random int works); n ≥ 900 adds a number. */
export function suggestName(n: number): string {
  const i = Math.abs(Math.floor(n)) || 0
  const base = `${ADJECTIVES[i % ADJECTIVES.length]}-${ANIMALS[Math.floor(i / ADJECTIVES.length) % ANIMALS.length]}`
  const lap = Math.floor(i / (ADJECTIVES.length * ANIMALS.length))
  return lap ? `${base}-${lap + 1}` : base
}

export type NameCheck = { ok: true; name: string } | { ok: false; error: string }

/** A scoreboard name as typed: letters, digits, spaces, `-` `_` `.`; 2-24 characters; Kers' filter. */
export function cleanScoreName(raw: unknown): NameCheck {
  if (typeof raw !== 'string') return { ok: false, error: 'Type a name.' }
  const n = raw
    .normalize('NFKC')
    .replace(/[^\p{L}\p{M}\p{N} _.\-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  const name = [...n].slice(0, NAME_MAX).join('').trim()
  if ([...name].length < NAME_MIN) return { ok: false, error: `At least ${NAME_MIN} letters.` }
  if (isBlocked(name) || isBlocked(name.replace(/[-_.]/g, ' '))) return { ok: false, error: 'Kers didn’t like that one' }
  return { ok: true, name }
}

/** Two names clash when they read the same (case and spacing aside). */
export function nameKey(name: string): string {
  return name.normalize('NFKC').toLowerCase().replace(/[\s_.\-]+/g, '-')
}

// ─── Rehearsal: a plausible room ───────────────────────────────

/** A small stable hash in [0, 1) (FNV-1a), so a rehearsal's sample room is the same every time. */
function unit(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0
  return h / 0x100000000
}

/** The rehearsal's sample people, with names (no real person's). */
export function sampleParticipants(n: number): Participant[] {
  return Array.from({ length: n }, (_, i) => ({ id: `sample-${i}`, nickname: suggestName(i * 37 + 11), offStage: i === 4 }))
}

/** One activity as the rehearsal plays it: the row's kind and full config, its time, and this phone's answers. */
export interface SampleActivity {
  id: string
  kind: ActivityKind
  config: unknown
  durationMs: number
  /** This phone's answers, if it answered. */
  mine?: Record<string, unknown>[] | null
}

/**
 * What a rehearsal's sample room scored on one activity: most take part,
 * about 60% right on a quiz (a little fewer for some people), answer times
 * spread across the countdown. Plus `you` (the phone preview) when it
 * answered, a third of the way into the countdown. Fixed, never random.
 */
export function sampleScores(a: SampleActivity, people: Participant[], you = 'you'): Scored[] {
  const rule = SCORE_RULE[roomKind(a.kind, a.config)] ?? 'took-part'
  const out: Scored[] = []
  people.forEach((p, i) => {
    const skill = 0.35 + 0.6 * unit(`${p.id}:skill`)
    if (unit(`${p.id}:${a.id}:in`) > 0.9 - i * 0.01) return
    if (rule === 'code') {
      out.push({ participant: p.id, points: POINTS.codeTookPart, correct: null, timeMs: 0, badges: unit(`${p.id}:${a.id}:pass`) < skill * 0.7 ? ['passed'] : [] })
      return
    }
    const at = Math.round(a.durationMs * (0.1 + 0.7 * unit(`${p.id}:${a.id}:t`)))
    if (rule === 'took-part') {
      out.push({ participant: p.id, points: POINTS.answered, correct: null, timeMs: at, badges: [] })
      return
    }
    const right = unit(`${p.id}:${a.id}:right`) < skill
    out.push({ participant: p.id, points: POINTS.answered + (right ? POINTS.right + speedBonus(at, a.durationMs) : 0), correct: right, timeMs: at, badges: [] })
  })
  if (a.mine?.length) {
    const responses = a.mine.map((value, slot) => ({ participant: you, at: Math.round(a.durationMs / 3), slot: rule === 'code' ? (value.cheer === true ? 1 : value.started === true ? 2 : 0) : slot, value }))
    out.push(...scoreActivity(a.kind, a.config, responses, a.durationMs))
  }
  return out
}
