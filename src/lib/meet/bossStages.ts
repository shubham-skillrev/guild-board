/**
 * The Boss Round's three stages (docs/08-meeting-mode-v2.md, Batch 4). Each
 * stage is its own activity slide, with its own ring and a reveal after it:
 *
 *   predict  "Predict the output": code on the screen and every phone, four
 *            answer tiles. One tap locks it, as a poll. Default 1:00
 *   fill     "Fill the blank": code with one or two `___` gaps; phones tap
 *            token chips to fill them, Submit locks. Default 1:30
 *   boss     "Write it": the original Boss Round (CodeMirror plus tests,
 *            ./boss.ts), laptops only; phones watch ("4 coding · 2 passed")
 *            and cheer. Default 5:00
 *
 * Scores are anonymous: the share of the room that got it right, per stage.
 * No leaderboard. The right answer stays on the server until the stage has
 * closed (publicConfig): phones get the code, the tiles and the chips only.
 * Answers are graded by the server from what was tapped (never "I was right").
 *
 * Two more quiz kinds ride on `predict` rows (migration 050's kind check
 * allows no new kinds, so no migration): `config.mode` says which.
 *
 *   bug    "Spot the bug": numbered code, each phone taps the buggy line.
 *          One tap locks it. The line, the fix and why show once closed
 *   guess  "Guess the number": a number in a range (a unit optional). One
 *          submit locks it. Right = within 10%. The answer, the median and
 *          the closest guess show once closed
 *   order  "Order the lines" (a Parsons puzzle): 4-7 lines shuffled, plus at
 *          most one decoy. Phones tap them into order; one submit locks it.
 *          Right = the exact order, decoy left out
 *
 * The row, the agenda file and the editor keep `predict` + mode; the room
 * (PublicActivity, built by aggregate) and everything it feeds go by the
 * kind itself (roomKind): the screen and the phones switch on 'bug' and
 * 'guess' like any other kind.
 *
 * Pure, type-only imports: runs under `node --test`, and client components
 * may import it.
 */

import type { ActivityKind, ActivityStatus, RoomKind } from './activity.ts'
import { learnOf } from './learn.ts'
import { commentOnly } from './highlight.ts'

export type StageKind = 'predict' | 'fill' | 'boss'
export const STAGE_KINDS: StageKind[] = ['predict', 'fill', 'boss']

const objectOf = (raw: unknown): Record<string, unknown> => (raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {})
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const token = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, TOKEN_MAX) : '')

export const STAGE_LABELS: Record<StageKind, string> = {
  predict: 'Predict the output',
  fill: 'Fill the blank',
  boss: 'Write it',
}

export function isStage(kind: ActivityKind | string | null | undefined): kind is StageKind {
  return kind === 'predict' || kind === 'fill' || kind === 'boss'
}

/** The quiz kinds: one locked answer, graded right or wrong. */
export function isQuiz(kind: RoomKind | string | null | undefined): kind is 'predict' | 'fill' | 'bug' | 'guess' | 'order' {
  return kind === 'predict' || kind === 'fill' || kind === 'bug' || kind === 'guess' || kind === 'order'
}

/** A `predict` row's variant (config.mode): spot the bug, guess the number, or null (the four tiles). */
export type QuizMode = 'bug' | 'guess' | 'order'
export const QUIZ_MODES: QuizMode[] = ['bug', 'guess', 'order']

export function modeOf(config: unknown): QuizMode | null {
  const m = objectOf(config).mode
  return m === 'bug' || m === 'guess' || m === 'order' ? m : null
}

/** The kind the room goes by: a predict row's mode, else the row's own kind. */
export function roomKind(kind: ActivityKind, config: unknown): RoomKind {
  return kind === 'predict' ? modeOf(config) ?? 'predict' : kind
}

/** The row's kind for a room kind: bug and guess are stored as predict (their config keeps the mode). */
export function rowKind(kind: RoomKind): ActivityKind {
  return kind === 'bug' || kind === 'guess' || kind === 'order' ? 'predict' : kind
}

/** What each kind is called, as a phone, the screen and the editor say it. */
export const QUIZ_LABELS: Record<QuizMode, string> = { bug: 'Spot the bug', guess: 'Guess the number', order: 'Order the lines' }

/** The code a stage shows: at most this many characters (about 12 short lines). */
export const CODE_MAX = 600
/** A gap in fill-the-blank code: three or more underscores. */
export const BLANK_RE = /_{3,}/g
export const MAX_BLANKS = 2
/** A chip's text, and how many chips (answers and decoys together). */
export const TOKEN_MAX = 30
export const MAX_CHIPS = 8


// ─── Config ───────────────────────────────────────────────────────────────

export interface PredictConfig {
  code: string
  /** The right tile's index (into the activity's options). Server only until close. */
  answer: number | null
}

export interface FillConfig {
  code: string
  /** The right token per blank, in order. Server only until close. */
  answers: string[]
  /** Wrong chips offered beside them. */
  decoys: string[]
}

export function predictConfig(raw: unknown): PredictConfig {
  const r = objectOf(raw)
  // Number(null) and Number('') are 0: check the type first, or "no answer picked" grades option A right.
  const a = r.answer
  const answer = typeof a === 'number' || (typeof a === 'string' && a.trim()) ? Number(a) : NaN
  return { code: text(r.code, CODE_MAX), answer: Number.isInteger(answer) && answer >= 0 && answer < 4 ? answer : null }
}

export function fillConfig(raw: unknown): FillConfig {
  const r = objectOf(raw)
  const list = (v: unknown) => (Array.isArray(v) ? v.map(token) : [])
  return { code: text(r.code, CODE_MAX), answers: list(r.answers).slice(0, MAX_BLANKS), decoys: list(r.decoys).filter(Boolean).slice(0, MAX_CHIPS) }
}

/** Spot the bug: at most this many lines, and a fix or a why this long. */
export const BUG_LINES_MAX = 12
export const FIX_MAX = 120
export const WHY_MAX = 160

export interface BugConfig {
  code: string
  /** The buggy line's number, as shown (1 = the first line). Server only until close. */
  answer: number | null
  /** That line corrected: one line. */
  fix: string
  /** Why, in one line (optional). */
  why: string
}

/** The code's lines, as numbered on the screen (trailing blank lines dropped). */
export function codeLines(code: string): string[] {
  const t = code.replace(/\s+$/, '')
  return t ? t.split('\n') : []
}

/** A whole number as stored or sent: a number, or digits in a string. NaN otherwise (never 0 for null or ""). */
function wholeOf(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+\s*$/.test(v) ? Number(v) : NaN
  return Number.isInteger(n) ? n : NaN
}

/** Whether `line` (1-based) is one of the code's lines with code on it (not blank, not only a comment): the lines a phone can tap. */
export function tappable(lines: string[], line: number): boolean {
  return Number.isInteger(line) && line >= 1 && line <= lines.length && line <= BUG_LINES_MAX && lines[line - 1].trim() !== '' && !commentOnly(lines[line - 1])
}

export function bugConfig(raw: unknown): BugConfig {
  const r = objectOf(raw)
  const code = text(r.code, CODE_MAX)
  const answer = wholeOf(r.answer)
  const firstLine = (v: unknown, max: number) => text(v, max * 2).split('\n')[0].trim().slice(0, max)
  return { code, answer: tappable(codeLines(code), answer) ? answer : null, fix: firstLine(r.fix, FIX_MAX), why: firstLine(r.why, WHY_MAX) }
}

/** Guess the number: right when within this share of the answer. */
export const GUESS_WITHIN = 0.1
export const UNIT_MAX = 16

export interface GuessConfig {
  /** The true answer. Server only until close. */
  answer: number | null
  /** The range a guess must fall in (the slider's ends). */
  min: number
  max: number
  /** Said after the number ("days", "ms"); optional. */
  unit: string
}

/** A finite number as stored or sent: a number, or a numeric string ("24.8", "1,200"). NaN otherwise. */
export function numberOf(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN
  if (typeof v !== 'string') return NaN
  const t = v.trim().replace(/[,_\s]/g, '')
  return /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? Number(t) : NaN
}

export function guessConfig(raw: unknown): GuessConfig {
  const r = objectOf(raw)
  const min = numberOf(r.min)
  const max = numberOf(r.max)
  const answer = numberOf(r.answer)
  const range = Number.isFinite(min) && Number.isFinite(max) && min < max
  return {
    answer: Number.isFinite(answer) && (!range || (answer >= min && answer <= max)) ? answer : null,
    min: range ? min : 0,
    max: range ? max : 100,
    unit: text(r.unit, UNIT_MAX).trim(),
  }
}

/** Order the lines: how many lines (the decoy aside), and how long each. */
export const ORDER_MIN = 4
export const ORDER_MAX = 7
export const ORDER_LINE_MAX = 80

export interface OrderConfig {
  /** The lines in the right order (indentation kept). Server only until close. */
  lines: string[]
  /** One wrong line mixed in, or "". Server only until close (as a decoy). */
  decoy: string
}

const orderLine = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+$/, '').slice(0, ORDER_LINE_MAX) : '')

export function orderConfig(raw: unknown): OrderConfig {
  const r = objectOf(raw)
  const lines = (Array.isArray(r.lines) ? r.lines : typeof r.lines === 'string' ? r.lines.split('\n') : []).map(orderLine).filter(l => l.trim()).slice(0, ORDER_MAX)
  return { lines, decoy: orderLine(typeof r.decoy === 'string' ? r.decoy.split('\n')[0] : '') }
}

/**
 * The pieces a phone gets: the lines and the decoy, shuffled in an order fixed
 * by `seed` (the activity), never already in the right order.
 */
export function orderPieces(cfg: OrderConfig, seed: string): string[] {
  const all = cfg.decoy.trim() ? [...cfg.lines, cfg.decoy] : [...cfg.lines]
  const keyed = all.map((t, i) => ({ t, k: hash(`${seed}:${i}:${t}`) })).sort((a, b) => a.k - b.k || a.t.localeCompare(b.t)).map(x => x.t)
  const inOrder = (p: string[]) => cfg.lines.length > 1 && p.filter(t => t !== cfg.decoy || !cfg.decoy.trim()).every((t, i) => t === cfg.lines[i])
  return inOrder(keyed) ? [...keyed.slice(1), keyed[0]] : keyed
}

/**
 * An order as a phone sent it ({ lines }): exactly as many lines as the
 * answer has, each one of the pieces (a piece twice only if it's there
 * twice). Null when it isn't.
 */
export function cleanOrder(cfg: OrderConfig, raw: unknown): string[] | null {
  const sent = objectOf(raw).lines
  if (!Array.isArray(sent) || !cfg.lines.length || sent.length !== cfg.lines.length) return null
  const left = cfg.decoy.trim() ? [...cfg.lines, cfg.decoy] : [...cfg.lines]
  const out: string[] = []
  for (const v of sent) {
    const t = orderLine(v)
    const at = left.indexOf(t)
    if (at < 0) return null
    left.splice(at, 1)
    out.push(t)
  }
  return out
}

/** Whether an order is right: every line, in order, the decoy left out. */
export function gradeOrder(lines: unknown, answer: string[]): boolean {
  if (!Array.isArray(lines) || !answer.length || lines.length !== answer.length) return false
  return answer.every((a, i) => orderLine(lines[i]) === a)
}

/** How many gaps the code has (`___`), at most MAX_BLANKS counted. */
export function blankCount(code: string): number {
  return Math.min(MAX_BLANKS, (code.match(BLANK_RE) ?? []).length)
}

/**
 * The code cut at its gaps: the text before each blank, then what's after
 * the last one (parts = blanks + 1). Gaps past MAX_BLANKS stay as text.
 */
export function splitBlanks(code: string): string[] {
  const parts: string[] = []
  let last = 0
  let n = 0
  for (const m of code.matchAll(BLANK_RE)) {
    if (n >= MAX_BLANKS) break
    parts.push(code.slice(last, m.index))
    last = (m.index ?? 0) + m[0].length
    n++
  }
  parts.push(code.slice(last))
  return parts
}

/** A small stable hash (FNV-1a), for the chips' order. */
function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0
  return h
}

/**
 * The chips a phone offers: the right tokens and the decoys together, each
 * once, in an order fixed by `seed` (the activity) but not by which are
 * right, so the first chip is no tell.
 */
export function fillChips(cfg: Pick<FillConfig, 'answers' | 'decoys'>, seed: string): string[] {
  const all = [...new Set([...cfg.answers, ...cfg.decoys].filter(Boolean))].slice(0, MAX_CHIPS)
  return all.map(t => ({ t, k: hash(`${seed}:${t}`) })).sort((a, b) => a.k - b.k || a.t.localeCompare(b.t)).map(x => x.t)
}

/**
 * A stage's config as anyone outside the server may see it. Until the stage
 * has closed the right answer is gone: predict keeps its code, fill its code,
 * how many blanks and the chips (shuffled), bug its code, guess its range and
 * unit. Once closed, the answer joins it for the reveal (bug: the line, the
 * fix and why), and so does a valid `learn` (./learn.ts). Any other kind's
 * config is passed as it is, `learn` aside until closed.
 */
export function publicConfig(kind: RoomKind, raw: unknown, status: ActivityStatus, seed: string): Record<string, unknown> {
  // "Learn it" (./learn.ts) rides along once closed, like the answer: its why may give the answer away.
  const learn = status === 'closed' && kind !== 'poll' && kind !== 'cloud' ? learnOf(raw) : null
  const out = stageConfig(kind, raw, status, seed)
  return learn ? { ...out, learn } : out
}

function stageConfig(kind: RoomKind, raw: unknown, status: ActivityStatus, seed: string): Record<string, unknown> {
  const r = objectOf(raw)
  const closed = status === 'closed'
  const k = kind === 'predict' ? roomKind(kind, r) : kind
  if (k === 'bug') {
    const c = bugConfig(r)
    return { mode: 'bug', code: c.code, ...(closed && c.answer !== null ? { answer: c.answer, fix: c.fix, ...(c.why ? { why: c.why } : {}) } : {}) }
  }
  if (k === 'order') {
    const c = orderConfig(r)
    return { mode: 'order', pieces: orderPieces(c, seed), count: c.lines.length, ...(closed ? { lines: c.lines, ...(c.decoy.trim() ? { decoy: c.decoy } : {}) } : {}) }
  }
  if (k === 'guess') {
    const c = guessConfig(r)
    return { mode: 'guess', min: c.min, max: c.max, ...(c.unit ? { unit: c.unit } : {}), ...(closed && c.answer !== null ? { answer: c.answer } : {}) }
  }
  if (kind === 'predict') {
    const c = predictConfig(r)
    return { code: c.code, ...(closed && c.answer !== null ? { answer: c.answer } : {}) }
  }
  if (kind === 'fill') {
    const c = fillConfig(r)
    return { code: c.code, blanks: blankCount(c.code), chips: fillChips(c, seed), ...(closed ? { answers: c.answers } : {}) }
  }
  // Anything else (the write stage's problem) as it is, but its learn link only once closed (above).
  const { learn: _learn, ...rest } = r
  void _learn
  return rest
}

/** What a phone reads from a fill stage's public config. */
export function fillPublic(raw: unknown): { code: string; blanks: number; chips: string[]; answers: string[] | null } {
  const r = objectOf(raw)
  const code = text(r.code, CODE_MAX)
  const chips = Array.isArray(r.chips) ? r.chips.map(token).filter(Boolean).slice(0, MAX_CHIPS) : []
  const answers = Array.isArray(r.answers) ? r.answers.map(token) : null
  return { code, blanks: blankCount(code), chips, answers }
}

/** What a phone reads from a predict stage's public config: the right tile only once closed. */
export function predictPublic(raw: unknown): { code: string; answer: number | null } {
  return predictConfig(raw)
}

// ─── Answers ──────────────────────────────────────────────────────────────

/** A fill answer as a phone sent it: one chip per blank, each one of the chips offered. Null when it isn't. */
export function cleanFill(cfg: FillConfig, raw: unknown): string[] | null {
  const tokens = objectOf(raw).tokens
  const blanks = blankCount(cfg.code)
  if (!Array.isArray(tokens) || tokens.length !== blanks || !blanks) return null
  const offered = new Set([...cfg.answers, ...cfg.decoys].filter(Boolean))
  const out = tokens.map(token)
  return out.every(t => t && offered.has(t)) ? out : null
}

/** Whether a fill answer is right: every blank, in order, exactly (spaces at the ends aside). */
export function gradeFill(tokens: unknown, answers: string[]): boolean {
  if (!Array.isArray(tokens) || !answers.length || tokens.length !== answers.length) return false
  return answers.every((a, i) => token(tokens[i]) === a.trim() && a.trim() !== '')
}

/** Whether a predict answer is the right tile. */
export function gradePredict(option: unknown, answer: number | null): boolean {
  return answer !== null && Number(option) === answer && Number.isInteger(Number(option))
}

/** A tapped line as a phone sent it: one of the code's lines with something on it, else null. */
export function cleanBugLine(cfg: Pick<BugConfig, 'code'>, raw: unknown): number | null {
  const line = wholeOf(raw)
  return tappable(codeLines(cfg.code), line) ? line : null
}

export function gradeBug(line: unknown, answer: number | null): boolean {
  return answer !== null && wholeOf(line) === answer
}

/** A guess as a phone sent it: a number in the range (ends included), else null. */
export function cleanGuess(cfg: Pick<GuessConfig, 'min' | 'max'>, raw: unknown): number | null {
  const v = numberOf(raw)
  return Number.isFinite(v) && v >= cfg.min && v <= cfg.max ? v : null
}

/** Within GUESS_WITHIN of the answer (an answer of 0: exactly 0). */
export function gradeGuess(value: unknown, answer: number | null): boolean {
  const v = numberOf(value)
  if (answer === null || !Number.isFinite(v)) return false
  return Math.abs(v - answer) <= Math.abs(answer) * GUESS_WITHIN + 1e-9
}

/**
 * A guess's score for points: `within` (the 10% rule, as graded) and
 * `closeness`, 1 for the answer exactly, falling to 0 at a whole range's
 * width away.
 */
export function scoreGuess(value: unknown, cfg: Pick<GuessConfig, 'answer' | 'min' | 'max'>): { within: boolean; closeness: number } {
  const v = numberOf(value)
  if (cfg.answer === null || !Number.isFinite(v)) return { within: false, closeness: 0 }
  const span = cfg.max - cfg.min
  const closeness = span > 0 ? Math.max(0, Math.min(1, 1 - Math.abs(v - cfg.answer) / span)) : v === cfg.answer ? 1 : 0
  return { within: gradeGuess(v, cfg.answer), closeness }
}

/** What a guess reveal shows, from the room's guesses (anonymous, any order). */
export interface GuessStats {
  median: number | null
  /** The closest guesses' distance from the answer. */
  off: number | null
  /** The closest guess(es): each value once, smallest first. */
  closest: number[]
  /** How many people guessed one of them. */
  closestN: number
}

export function guessStats(guesses: number[], answer: number | null): GuessStats {
  const g = guesses.filter(Number.isFinite).sort((a, b) => a - b)
  if (!g.length) return { median: null, off: null, closest: [], closestN: 0 }
  const mid = g.length >> 1
  const median = g.length % 2 ? g[mid] : (g[mid - 1] + g[mid]) / 2
  if (answer === null) return { median, off: null, closest: [], closestN: 0 }
  // Rounded a little, so 24.8 - 22.3 and 27.3 - 24.8 count as the same distance.
  const dist = (v: number) => Math.round(Math.abs(v - answer) * 1e9) / 1e9
  const off = Math.min(...g.map(dist))
  const hits = g.filter(v => dist(v) === off)
  return { median, off, closest: [...new Set(hits)], closestN: hits.length }
}

/**
 * The guesses stacked into `bins` columns across the range: how many in
 * each, for the reveal's dot strip. A guess at `max` goes in the last one.
 */
export function guessBins(guesses: number[], min: number, max: number, bins: number): number[] {
  const out = Array.from({ length: Math.max(1, bins) }, () => 0)
  const span = max - min
  if (!(span > 0)) return out
  for (const v of guesses) {
    if (!Number.isFinite(v) || v < min || v > max) continue
    out[Math.min(out.length - 1, Math.floor(((v - min) / span) * out.length))]++
  }
  return out
}

/** A number as the room reads it: grouped thousands, at most 2 decimals ("1,200", "24.8"). */
export function formatGuess(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–'
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2 }).format(v)
}

/** A quiz stage's score: how many answered, how many got it right, and that as a floored %. */
export interface QuizTally {
  correct: number
  answered: number
  pct: number
}

/** Whether one locked answer is right, for a quiz row (its mode included), against its full config. */
export function quizGrader(kind: 'predict' | 'fill', config: unknown): (value: Record<string, unknown>) => boolean {
  if (kind === 'fill') {
    const answers = fillConfig(config).answers
    return v => gradeFill(v.tokens, answers)
  }
  const mode = modeOf(config)
  if (mode === 'bug') {
    const answer = bugConfig(config).answer
    return v => gradeBug(v.line, answer)
  }
  if (mode === 'guess') {
    const answer = guessConfig(config).answer
    return v => gradeGuess(v.value, answer)
  }
  if (mode === 'order') {
    const lines = orderConfig(config).lines
    return v => gradeOrder(v.lines, lines)
  }
  const answer = predictConfig(config).answer
  return v => gradePredict(v.option, answer)
}

/** The room's score on a quiz stage, one answer per person (slot 0). */
export function quizTally(kind: 'predict' | 'fill', config: unknown, rows: { participant_id: string; slot: number; value: unknown }[]): QuizTally {
  const seen = new Set<string>()
  let correct = 0
  const right = quizGrader(kind, config)
  for (const r of rows) {
    if (r.slot !== 0 || seen.has(r.participant_id)) continue
    seen.add(r.participant_id)
    if (right(objectOf(r.value))) correct++
  }
  const answered = seen.size
  return { correct, answered, pct: answered ? Math.floor((correct / answered) * 100) : 0 }
}

// ─── The editor ───────────────────────────────────────────────────────────

/** Why a stage can't be written to its row yet, or null when it's complete. */
export function stageProblem(kind: ActivityKind, options: string[], config: unknown): string | null {
  const mode = kind === 'predict' ? modeOf(config) : null
  if (mode === 'bug') {
    const c = bugConfig(config)
    const lines = codeLines(c.code)
    if (!lines.length) return 'Add the code.'
    if (lines.length > BUG_LINES_MAX) return `Keep it to ${BUG_LINES_MAX} lines.`
    if (c.answer === null) return 'Give the buggy line’s number.'
    if (!c.fix) return 'Write the fixed line.'
    return null
  }
  if (mode === 'order') {
    const c = orderConfig(config)
    if (c.lines.length < ORDER_MIN || c.lines.length > ORDER_MAX) return `Give ${ORDER_MIN} to ${ORDER_MAX} lines, in the right order.`
    if (c.decoy.trim() && c.lines.includes(c.decoy)) return 'The decoy can’t be one of the lines.'
    return null
  }
  if (mode === 'guess') {
    const r = objectOf(config)
    const min = numberOf(r.min)
    const max = numberOf(r.max)
    if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) return 'Give a range: the lowest and highest guess.'
    if (guessConfig(config).answer === null) return 'Give the answer, inside the range.'
    return null
  }
  if (kind === 'predict') {
    // The code is optional: a plain four-option quiz is a predict stage with no code.
    const c = predictConfig(config)
    if (options.length < 2) return 'It needs at least two answers.'
    if (c.answer === null || c.answer >= options.length) return 'Pick the right answer.'
    return null
  }
  if (kind === 'fill') {
    const c = fillConfig(config)
    const blanks = blankCount(c.code)
    if (!blanks) return 'Mark a blank in the code with ___.'
    if (c.answers.length < blanks || c.answers.slice(0, blanks).some(a => !a.trim())) return `Give the right token for ${blanks === 1 ? 'the blank' : 'each blank'}.`
    return null
  }
  return null
}

/** The stages `+ Add` › Boss Round inserts, as each slide's activity. Code in the house pseudocode (docs/pseudocode.md). */
export const STAGE_SAMPLES = {
  predict: {
    prompt: 'What does this show?',
    options: ['3', '4', 'nothing', 'an error'],
    config: { code: 'a = [1, 2, 3]\nb = a\nappend 4 to b\nshow length of a', answer: 1 },
  },
  fill: {
    prompt: 'Fill the blanks: the sum of the even numbers',
    config: { code: 'function sum of evens(nums)\n  total = 0\n  for each n in nums\n    if remainder of n / 2 == 0\n      total = total ___ n\n  ___ total', answers: ['+', 'return'], decoys: ['-', '*', '=', 'show'] },
  },
  boss: {
    prompt: 'Write it',
    config: { problem: 1 },
  },
} as const

/** What `+ Add` inserts for the two predict variants (config.mode). */
export const QUIZ_SAMPLES = {
  bug: {
    prompt: 'Which line is the bug?',
    config: { mode: 'bug', code: '-- positions start at 0\nfunction total(prices)\n  sum = 0\n  i = 0\n  while i <= length of prices\n    sum = sum + prices[i]\n    i = i + 1\n  return sum', answer: 5, fix: 'while i < length of prices', why: 'The last position is length - 1, so the loop reads one past the end.' },
  },
  guess: {
    prompt: 'Your best guess',
    config: { mode: 'guess', answer: 50, min: 0, max: 100, unit: '' },
  },
  order: {
    prompt: 'Put the lines in order',
    config: { mode: 'order', lines: ['function sum(nums)', '  total = 0', '  for each n in nums', '    total = total + n', '  return total'], decoy: '  return nums' },
  },
} as const

/** Kers on a quiz stage's score, once it's closed. */
export function quizVerdict(pct: number, answered: number, kind?: RoomKind): string {
  if (answered === 0) return 'Nobody answered. Shy, or stumped?'
  if (kind === 'guess') {
    // Not a code question: "within 10%", and no jokes about JavaScript.
    if (pct === 100) return answered === 1 ? 'One guess, and close. Suspicious.' : 'Everyone got close. Too easy.'
    if (pct === 0) return 'Nobody got within 10%. Wild guesses all round.'
    if (pct < 40) return `${pct}% got close. Harder than it looks.`
    if (pct < 70) return `${pct}% got close. Not bad at all.`
    return `${pct}% got close. Impressive.`
  }
  if (pct === 100) return answered === 1 ? 'One answer, and right. Suspicious.' : 'Everyone got it. I’ll make the next one harder.'
  if (pct === 0) return 'Nobody got it. That one was a trap, to be fair.'
  if (pct < 40) return `${pct}% got it. A tricky one.`
  if (pct < 70) return `${pct}% got it. A respectable split.`
  return `${pct}% got it. Fine. You know your stuff.`
}
