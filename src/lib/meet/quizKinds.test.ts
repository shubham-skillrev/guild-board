import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  bugConfig,
  cleanBugLine,
  cleanGuess,
  cleanOrder,
  codeLines,
  formatGuess,
  gradeBug,
  gradeGuess,
  gradeOrder,
  guessBins,
  guessConfig,
  guessStats,
  isQuiz,
  modeOf,
  orderConfig,
  orderPieces,
  publicConfig,
  quizTally,
  roomKind,
  rowKind,
  scoreGuess,
  stageProblem,
} from './bossStages.ts'
import { aggregate, cleanResponse, type ActivityRow, type ResponseRow } from './activity.ts'
import { activityComplete, makeSlides, planActivities, rehearsalActivities } from './agendaEdit.ts'
import { addAnswer, rehearseActivity, sampleGuesses, withAnswer } from './rehearse.ts'
import { durationFor } from './timer.ts'
import { cleanActivity, type Segment } from '../meeting.ts'

const CYCLE = '11111111-1111-4111-8111-111111111111'
const row = (config: Record<string, unknown>, extra: Partial<ActivityRow> = {}): ActivityRow => ({
  id: `a-${String(config.mode)}`, cycle_id: CYCLE, segment_id: `x-${String(config.mode)}`, kind: 'predict', prompt: 'Q?', options: [], config, status: 'open', opened_at: '2026-12-11T05:40:00Z', closed_at: null, ...extra,
})
const answers = (values: Record<string, unknown>[]): ResponseRow[] => values.map((value, i) => ({ participant_id: `p${i}`, slot: 0, value }))

const CODE = '// Days until 2027\nconst now = new Date()\nconst jan1 = new Date(2027, 1, 1)\n\nconsole.log(jan1 - now)\n'
const BUG = { mode: 'bug', code: CODE, answer: 3, fix: 'const jan1 = new Date(2027, 0, 1)', why: 'Months count from 0.' }
const GUESS = { mode: 'guess', answer: 828, min: 0, max: 2000, unit: 'm' }
const ORDER = { mode: 'order', lines: ['function f(a) {', '  const b = a * 2', '  return b', '}'], decoy: '  return a' }

test('mode and kind: a predict row with config.mode is its own kind in the room, predict in the row', () => {
  assert.equal(modeOf(BUG), 'bug')
  assert.equal(modeOf(GUESS), 'guess')
  assert.equal(modeOf(ORDER), 'order')
  assert.equal(modeOf({ mode: 'nope' }), null)
  assert.equal(roomKind('predict', BUG), 'bug')
  assert.equal(roomKind('predict', {}), 'predict')
  assert.equal(roomKind('fill', BUG), 'fill')
  assert.equal(rowKind('bug'), 'predict')
  assert.equal(rowKind('order'), 'predict')
  assert.equal(rowKind('poll'), 'poll')
  assert.ok(isQuiz('bug') && isQuiz('guess') && isQuiz('order') && !isQuiz('poll'))
  assert.equal(durationFor('order'), 75)
  assert.equal(durationFor('bug', { duration_s: 45 }), 45)
})

// ─── Spot the bug ───

test('bug config: lines numbered from 1, trailing blank lines dropped; the answer must be a line with code', () => {
  assert.deepEqual(codeLines(CODE), ['// Days until 2027', 'const now = new Date()', 'const jan1 = new Date(2027, 1, 1)', '', 'console.log(jan1 - now)'])
  assert.equal(bugConfig(BUG).answer, 3)
  assert.equal(bugConfig({ ...BUG, answer: '3' }).answer, 3)
  assert.equal(bugConfig({ ...BUG, answer: 4 }).answer, null, 'a blank line is never the bug')
  assert.equal(bugConfig({ ...BUG, answer: 0 }).answer, null)
  assert.equal(bugConfig({ ...BUG, answer: 9 }).answer, null)
  assert.equal(bugConfig({ ...BUG, answer: null }).answer, null)
  assert.equal(bugConfig({ ...BUG, fix: 'one\ntwo' }).fix, 'one')
})

test('bug publicConfig: the line, fix and why only once closed', () => {
  const open = publicConfig('predict', BUG, 'open', 'seed')
  assert.deepEqual(open, { mode: 'bug', code: CODE })
  assert.deepEqual(publicConfig('bug', BUG, 'ready', 'seed'), open)
  assert.deepEqual(publicConfig('predict', BUG, 'closed', 'seed'), { mode: 'bug', code: CODE, answer: 3, fix: BUG.fix, why: BUG.why })
  assert.equal('why' in publicConfig('predict', { ...BUG, why: '' }, 'closed', 's'), false)
})

test('bug answers: a tappable line only; graded by number', () => {
  const c = bugConfig(BUG)
  assert.equal(cleanBugLine(c, 3), 3)
  assert.equal(cleanBugLine(c, '2'), 2)
  assert.equal(cleanBugLine(c, 4), null)
  assert.equal(cleanBugLine(c, 6), null)
  assert.equal(cleanBugLine(c, 1.5), null)
  assert.equal(cleanBugLine(c, null), null)
  assert.ok(gradeBug(3, 3))
  assert.ok(!gradeBug(2, 3))
  assert.ok(!gradeBug(3, null))
  const r = row(BUG)
  assert.deepEqual(cleanResponse(r, { line: 3 }), { ok: true, value: { line: 3 } })
  assert.equal(cleanResponse(r, { line: 4 }).ok, false)
  assert.equal(cleanResponse(r, { option: 0 }).ok, false, 'not a tile')
})

test('bug answers: a comment-only line keeps its number but is never a tap', () => {
  const c = bugConfig({ mode: 'bug', code: '-- a note\nfunction f(x)\n  // old style\n  return x - 1', answer: 4, fix: 'return x + 1' })
  assert.equal(c.answer, 4)
  assert.equal(cleanBugLine(c, 1), null)
  assert.equal(cleanBugLine(c, 3), null)
  assert.equal(cleanBugLine(c, 2), 2)
  assert.equal(cleanBugLine(c, 4), 4)
  assert.equal(bugConfig({ mode: 'bug', code: '-- a note\nx = 1', answer: 1, fix: 'y' }).answer, null, 'the answer is never a comment')
})

test('bug aggregate: nothing graded while open; closed, the score and taps per line', () => {
  const rows = answers([{ line: 3 }, { line: 3 }, { line: 5 }, { line: 2 }])
  const open = aggregate(row(BUG), rows)
  assert.equal(open.kind, 'bug')
  assert.equal(open.tally, null)
  assert.equal(open.counts, null)
  assert.equal(open.answered, 4)
  assert.equal((open.config as { answer?: number }).answer, undefined)
  const closed = aggregate(row(BUG, { status: 'closed' }), [...rows, { participant_id: 'p0', slot: 0, value: { line: 5 } }])
  assert.deepEqual(closed.tally, { correct: 2, answered: 4, pct: 50 })
  assert.deepEqual(closed.counts, [0, 1, 2, 0, 1])
  assert.equal((closed.config as { answer?: number }).answer, 3)
})

test('bug in the editor: complete only with code, the line and the fix', () => {
  assert.equal(stageProblem('predict', [], BUG), null)
  assert.match(stageProblem('predict', [], { ...BUG, answer: null }) ?? '', /line/)
  assert.match(stageProblem('predict', [], { ...BUG, fix: '' }) ?? '', /fixed/)
  assert.match(stageProblem('predict', [], { ...BUG, code: Array.from({ length: 13 }, (_, i) => `l${i}`).join('\n') }) ?? '', /12 lines/)
  assert.deepEqual(activityComplete({ kind: 'predict', prompt: 'Q?', config: BUG }), { kind: 'predict', prompt: 'Q?', options: [], config: BUG })
  assert.equal(activityComplete({ kind: 'predict', prompt: 'Q?', config: { ...BUG, fix: '' } }), null)
  // The agenda keeps no options for it, and the row it writes is a predict row.
  assert.deepEqual(cleanActivity({ kind: 'predict', prompt: 'Q?', options: ['a', 'b'], config: BUG }), { kind: 'predict', prompt: 'Q?', config: BUG })
})

// ─── Guess the number ───

test('guess config: a range, an answer inside it, a unit', () => {
  assert.deepEqual(guessConfig(GUESS), { answer: 828, min: 0, max: 2000, unit: 'm' })
  assert.deepEqual(guessConfig({ answer: '24.8', min: '0', max: '1,000' }), { answer: 24.8, min: 0, max: 1000, unit: '' })
  assert.equal(guessConfig({ ...GUESS, answer: 3000 }).answer, null)
  assert.equal(guessConfig({ ...GUESS, answer: null }).answer, null)
  assert.equal(guessConfig({ ...GUESS, answer: '' }).answer, null)
  assert.match(stageProblem('predict', [], { ...GUESS, min: 5, max: 5 }) ?? '', /range/)
  assert.match(stageProblem('predict', [], { ...GUESS, answer: 3000 }) ?? '', /answer/)
  assert.equal(stageProblem('predict', [], GUESS), null)
})

test('guess publicConfig: the range and unit; the answer once closed', () => {
  assert.deepEqual(publicConfig('predict', GUESS, 'open', 's'), { mode: 'guess', min: 0, max: 2000, unit: 'm' })
  assert.deepEqual(publicConfig('predict', GUESS, 'closed', 's'), { mode: 'guess', min: 0, max: 2000, unit: 'm', answer: 828 })
})

test('guess answers: a number in range; right within 10%', () => {
  const c = guessConfig(GUESS)
  assert.equal(cleanGuess(c, 900), 900)
  assert.equal(cleanGuess(c, '1,200'), 1200)
  assert.equal(cleanGuess(c, '24.8'), 24.8)
  assert.equal(cleanGuess(c, 2001), null)
  assert.equal(cleanGuess(c, -1), null)
  assert.equal(cleanGuess(c, 'lots'), null)
  assert.equal(cleanGuess(c, ''), null)
  assert.equal(cleanGuess(c, null), null)
  assert.equal(cleanGuess(c, Infinity), null)
  assert.ok(gradeGuess(828, 828))
  assert.ok(gradeGuess(745.2, 828) && gradeGuess(910.8, 828), '10% either side, ends included')
  assert.ok(!gradeGuess(745, 828) && !gradeGuess(911, 828))
  assert.ok(gradeGuess(0, 0) && !gradeGuess(1, 0))
  assert.ok(!gradeGuess(828, null))
  assert.deepEqual(scoreGuess(828, c), { within: true, closeness: 1 })
  assert.deepEqual(scoreGuess(1828, c), { within: false, closeness: 0.5 })
  assert.deepEqual(scoreGuess(null, c), { within: false, closeness: 0 })
  const r = row(GUESS)
  assert.deepEqual(cleanResponse(r, { value: '850' }), { ok: true, value: { value: 850 } })
  assert.deepEqual(cleanResponse(r, { value: 5000 }), { ok: false, error: 'Pick a number from 0 to 2000.' })
})

test('guess stats: median, the closest (ties both ways), bins', () => {
  assert.deepEqual(guessStats([], 10), { median: null, off: null, closest: [], closestN: 0 })
  assert.deepEqual(guessStats([30, 10, 20], 22), { median: 20, off: 2, closest: [20], closestN: 1 })
  assert.deepEqual(guessStats([9, 11, 30, 11], 10), { median: 11, off: 1, closest: [9, 11], closestN: 3 })
  assert.equal(guessStats([22.3, 27.3], 24.8).closest.length, 2, 'float distances that are equal count as equal')
  assert.deepEqual(guessBins([0, 9.9, 10, 99, 100, 150], 0, 100, 10), [2, 1, 0, 0, 0, 0, 0, 0, 0, 2])
  assert.equal(formatGuess(1234.5), '1,235')
  assert.equal(formatGuess(24.8), '24.8')
  assert.equal(formatGuess(null), '–')
})

test('guess aggregate: once closed, the score (within 10%) and every guess, sorted, no names', () => {
  const rows = answers([{ value: 900 }, { value: 500 }, { value: 828 }, { value: 1500 }])
  const open = aggregate(row(GUESS), rows)
  assert.equal(open.kind, 'guess')
  assert.equal(open.guesses, undefined)
  assert.equal(open.tally, null)
  const closed = aggregate(row(GUESS, { status: 'closed' }), rows)
  assert.deepEqual(closed.tally, { correct: 2, answered: 4, pct: 50 })
  assert.deepEqual(closed.guesses, [500, 828, 900, 1500])
  assert.equal(quizTally('predict', GUESS, rows).correct, 2)
})

// ─── Order the lines ───

test('order config and pieces: shuffled by the activity, never in order, decoy among them', () => {
  const c = orderConfig(ORDER)
  assert.deepEqual(c, { lines: ORDER.lines, decoy: '  return a' })
  const p = orderPieces(c, 'act-1')
  assert.equal(p.length, 5)
  assert.deepEqual([...p].sort(), [...ORDER.lines, ORDER.decoy].sort())
  assert.deepEqual(orderPieces(c, 'act-1'), p, 'the same for everyone')
  for (const seed of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
    const q = orderPieces(c, seed).filter(t => t !== ORDER.decoy)
    assert.notDeepEqual(q, ORDER.lines)
  }
  assert.deepEqual(orderConfig({ lines: 'a\n\nb\n' }).lines, ['a', 'b'], 'a string splits, blank lines drop')
  assert.match(stageProblem('predict', [], { mode: 'order', lines: ['a', 'b', 'c'] }) ?? '', /4 to 7/)
  assert.match(stageProblem('predict', [], { ...ORDER, decoy: '  return b' }) ?? '', /decoy/)
  assert.equal(stageProblem('predict', [], ORDER), null)
})

test('order publicConfig: pieces and how many; the order and the decoy once closed', () => {
  const open = publicConfig('predict', ORDER, 'open', 'act-1')
  assert.deepEqual(Object.keys(open).sort(), ['count', 'mode', 'pieces'])
  assert.equal(open.count, 4)
  const closed = publicConfig('predict', ORDER, 'closed', 'act-1')
  assert.deepEqual(closed.lines, ORDER.lines)
  assert.equal(closed.decoy, ORDER.decoy)
})

test('order answers: exactly the count, each a piece (twice only if there twice); right = exact order', () => {
  const c = orderConfig(ORDER)
  assert.deepEqual(cleanOrder(c, { lines: ORDER.lines }), ORDER.lines)
  assert.deepEqual(cleanOrder(c, { lines: ['  return a', ...ORDER.lines.slice(1)] }), ['  return a', ...ORDER.lines.slice(1)])
  assert.equal(cleanOrder(c, { lines: ORDER.lines.slice(0, 3) }), null)
  assert.equal(cleanOrder(c, { lines: ['}', '}', '  return b', '  return a'] }), null, 'only one closing brace')
  assert.equal(cleanOrder(c, { lines: ['x', ...ORDER.lines.slice(1)] }), null)
  assert.ok(cleanOrder({ lines: ['a', '}', 'b', '}'], decoy: '' }, { lines: ['}', 'a', '}', 'b'] }), 'a line there twice may be used twice')
  assert.ok(gradeOrder(ORDER.lines, ORDER.lines))
  assert.ok(!gradeOrder([...ORDER.lines].reverse(), ORDER.lines))
  assert.ok(!gradeOrder(ORDER.lines.slice(0, 3), ORDER.lines))
  assert.ok(!gradeOrder('nope', ORDER.lines))
  const r = row(ORDER)
  assert.deepEqual(cleanResponse(r, { lines: ORDER.lines }), { ok: true, value: { lines: ORDER.lines } })
  assert.equal(cleanResponse(r, { lines: [] }).ok, false)
  const closed = aggregate(row(ORDER, { status: 'closed' }), answers([{ lines: ORDER.lines }, { lines: ['  return a', ...ORDER.lines.slice(1)] }, { lines: ORDER.lines }]))
  assert.equal(closed.kind, 'order')
  assert.deepEqual(closed.tally, { correct: 2, answered: 3, pct: 66 })
})

// ─── Editor, rehearsal ───

test('+ Add: each comes with its results slide, as a predict row with its mode, complete', () => {
  for (const k of ['bug', 'guess', 'order'] as const) {
    const [a, r] = makeSlides(k, [])
    assert.equal(a.slide, 'activity')
    assert.equal(r.of, a.id)
    assert.equal(a.activity?.kind, 'predict')
    assert.equal(modeOf(a.activity?.config), k)
    assert.ok(activityComplete(a.activity), k)
    const plan = planActivities([a, r], [])
    assert.equal(plan.insert[0]?.kind, 'predict')
    assert.equal(plan.incomplete.length, 0)
  }
})

test('rehearsal: the room kind, sample answers once open, the reveal at close', () => {
  const seg = (id: string, config: Record<string, unknown>): Segment => ({ id, kind: 'custom', slide: 'activity', title: '', detail: '', minutes: 0, topicIds: [], prep: null, activity: { kind: 'predict', prompt: 'Q?', config } })
  const acts = rehearsalActivities([seg('b', BUG), seg('g', GUESS), seg('o', ORDER)])
  assert.equal(acts.b.kind, 'bug')
  assert.equal(acts.g.kind, 'guess')
  assert.equal(acts.o.kind, 'order')
  assert.deepEqual(acts.b.options, [])
  const t0 = Date.parse('2026-12-11T05:40:00Z')
  const opened = new Date(t0).toISOString()
  const open = rehearseActivity(acts.b, { status: 'open', openedAt: opened }, t0 + 30_000)
  assert.equal((open.config as { answer?: number }).answer, undefined, 'hidden while open')
  const bug = rehearseActivity(acts.b, { status: 'closed', openedAt: opened }, t0 + 30_000)
  assert.equal((bug.config as { answer?: number }).answer, 3)
  assert.equal(bug.counts?.length, 5)
  assert.equal(bug.counts?.[3], 0, 'nobody taps a blank line')
  assert.equal(bug.counts?.reduce((a, b) => a + b, 0), bug.answered)
  const guess = rehearseActivity(acts.g, { status: 'closed', openedAt: opened }, t0 + 30_000)
  assert.equal(guess.guesses?.length, guess.answered)
  assert.ok(guess.guesses!.every(v => v >= 0 && v <= 2000))
  assert.equal(guess.tally?.answered, guess.answered)
  const mine = withAnswer(guess, [{ value: 828 }], GUESS)
  assert.equal(mine.tally?.correct, (guess.tally?.correct ?? 0) + 1)
  assert.equal(mine.guesses?.length, guess.guesses!.length + 1)
  const order = withAnswer(rehearseActivity(acts.o, { status: 'closed', openedAt: opened }, t0 + 30_000), [{ lines: ORDER.lines }], ORDER)
  assert.ok(order.tally && order.tally.correct >= 1)
  assert.deepEqual(addAnswer('order', [{ lines: ['a'] }], { lines: ['b'] }), [{ lines: ['a'] }], 'one go')
  assert.deepEqual(addAnswer('guess', [], { value: 3 }), [{ value: 3 }])
  assert.deepEqual(sampleGuesses(3, 100, 0, 1000), sampleGuesses(3, 100, 0, 1000))
})
