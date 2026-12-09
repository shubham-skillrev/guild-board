import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanScoreName,
  isRight,
  nameKey,
  onStage,
  ordinal,
  podiumText,
  pointsLine,
  POINTS,
  publicTop,
  sampleParticipants,
  sampleScores,
  SCORE_RULE,
  scoreActivity,
  speedBonus,
  standings,
  suggestName,
  type Response,
  type Scored,
} from './scoring.ts'

const r = (participant: string, at: number, value: Record<string, unknown>, slot = 0): Response => ({ participant, at, slot, value })
const T = 60_000

test('speed bonus: 50 at the start, 0 at the end, rounded, clamped', () => {
  assert.equal(speedBonus(0, T), 50)
  assert.equal(speedBonus(T, T), 0)
  assert.equal(speedBonus(T / 2, T), 25)
  assert.equal(speedBonus(T * 0.99, T), 1)
  assert.equal(speedBonus(T * 2, T), 0)
  assert.equal(speedBonus(-5, T), 50)
  assert.equal(speedBonus(1000, 0), 0)
})

test('every room kind has a rule, and only quizzes are graded', () => {
  assert.equal(SCORE_RULE.poll, 'took-part')
  assert.equal(SCORE_RULE.cloud, 'took-part')
  assert.equal(SCORE_RULE.boss, 'code')
  for (const k of ['predict', 'fill', 'bug', 'guess', 'order'] as const) assert.equal(SCORE_RULE[k], 'graded')
})

test('grading from what was tapped, against the row config: predict, fill, bug, guess (within 10%), order', () => {
  assert.equal(isRight('predict', { code: 'x', answer: 1 }, { option: 1 }), true)
  assert.equal(isRight('predict', { code: 'x', answer: 1 }, { option: 2 }), false)
  // No answer picked never grades option A right.
  assert.equal(isRight('predict', { code: 'x', answer: null }, { option: 0 }), false)
  assert.equal(isRight('fill', { code: 'a.___().___()', answers: ['filter', 'reduce'] }, { tokens: ['filter', 'reduce'] }), true)
  assert.equal(isRight('fill', { code: 'a.___().___()', answers: ['filter', 'reduce'] }, { tokens: ['reduce', 'filter'] }), false)
  const bug = { mode: 'bug', code: 'a\nb\nc', answer: 2, fix: 'B' }
  assert.equal(isRight('predict', bug, { line: 2 }), true)
  assert.equal(isRight('predict', bug, { line: 3 }), false)
  const guess = { mode: 'guess', answer: 50, min: 0, max: 100 }
  assert.equal(isRight('predict', guess, { value: 55 }), true)
  assert.equal(isRight('predict', guess, { value: 45 }), true)
  assert.equal(isRight('predict', guess, { value: 56 }), false)
  const order = { mode: 'order', lines: ['one', 'two', 'three', 'four'] }
  assert.equal(isRight('predict', order, { lines: ['one', 'two', 'three', 'four'] }), true)
  assert.equal(isRight('predict', order, { lines: ['two', 'one', 'three', 'four'] }), false)
  // A phone saying it was right counts for nothing.
  assert.equal(isRight('predict', { code: 'x', answer: 1 }, { option: 3, right: true, correct: true }), false)
  assert.equal(isRight('poll', {}, { option: 0 }), false)
})

test('poll and cloud: +100 for taking part, once, whatever was said', () => {
  const poll = scoreActivity('poll', {}, [r('a', 1000, { option: 0 }), r('b', 2000, { option: 3 })], T)
  assert.deepEqual(poll.map(s => [s.participant, s.points, s.correct]), [['a', 100, null], ['b', 100, null]])
  const cloud = scoreActivity('cloud', {}, [r('a', 1000, { word: 'yaml' }), r('a', 3000, { word: 'vim' }, 1), r('a', 4000, { word: 'git' }, 2)], T)
  assert.equal(cloud.length, 1)
  assert.equal(cloud[0].points, POINTS.answered)
  assert.equal(cloud[0].timeMs, 1000)
})

test('quiz: right earns 100 + 200 + speed; wrong earns 100; the first tap counts; a reopen never goes negative', () => {
  const s = scoreActivity('predict', { code: 'x', answer: 2 }, [r('fast', 0, { option: 2 }), r('half', 30_000, { option: 2 }), r('wrong', 1000, { option: 1 }), r('early', -4000, { option: 2 })], T)
  const by = Object.fromEntries(s.map(x => [x.participant, x]))
  assert.equal(by.fast.points, 350)
  assert.equal(by.half.points, 325)
  assert.equal(by.wrong.points, 100)
  assert.equal(by.wrong.correct, false)
  assert.equal(by.early.points, 350)
  assert.equal(by.early.timeMs, 0)
})

test('guess the number: within 10% is right, and the speed bonus applies', () => {
  const s = scoreActivity('predict', { mode: 'guess', answer: 200, min: 0, max: 1000 }, [r('close', 6000, { value: 210 }), r('far', 1000, { value: 300 })], T)
  const by = Object.fromEntries(s.map(x => [x.participant, x]))
  assert.equal(by.close.points, 100 + 200 + 45)
  assert.equal(by.close.correct, true)
  assert.equal(by.far.points, 100)
})

test('write stage: +100 for a run, cheers or starting; passing is a badge and no points', () => {
  const s = scoreActivity('boss', { problem: 1 }, [r('laptop', 1000, { started: true }, 2), r('laptop', 90_000, { passed: true, tests: 6, of: 6 }), r('phone', 5000, { n: 3 }, 1), r('tried', 2000, { passed: false, tests: 2, of: 6 })], 300_000)
  const by = Object.fromEntries(s.map(x => [x.participant, x]))
  assert.equal(by.laptop.points, POINTS.codeTookPart)
  assert.deepEqual(by.laptop.badges, ['passed'])
  assert.equal(by.phone.points, POINTS.codeTookPart)
  assert.deepEqual(by.phone.badges, [])
  assert.equal(by.tried.points, 100)
  assert.deepEqual(by.tried.badges, [])
  assert.equal(by.laptop.timeMs, 0, 'the write stage stays out of the time tie-break')
})

test('standings: sum, then more right answers, then less time; still tied shares the rank', () => {
  const people = [
    { id: 'a', nickname: 'alpha' },
    { id: 'b', nickname: 'bravo' },
    { id: 'c', nickname: 'charlie' },
    { id: 'd', nickname: 'delta' },
    { id: 'e', nickname: 'echo' },
  ]
  const s = (participant: string, points: number, correct: boolean | null, timeMs: number): Scored => ({ participant, points, correct, timeMs, badges: [] })
  const rows = standings(people, [
    // All 300: a has one right answer, the rest none -> a first; b is quicker than c and d; c and d tie.
    [s('a', 300, true, 5000), s('b', 100, null, 1000), s('c', 100, null, 1000), s('d', 100, null, 1000)],
    [s('b', 100, null, 1000), s('c', 100, null, 2000), s('d', 100, null, 2000)],
    [s('b', 100, false, 1000), s('c', 100, false, 1000), s('d', 100, false, 1000)],
  ])
  assert.deepEqual(rows.map(x => [x.nickname, x.points, x.rank]), [
    ['alpha', 300, 1],
    ['bravo', 300, 2],
    ['charlie', 300, 3],
    ['delta', 300, 3],
    ['echo', 0, 5],
  ])
})

test('the big screen: off-stage and unnamed people are ranked but never shown; nobody at 0; badges carry', () => {
  const rows = standings(
    [
      { id: 'a', nickname: 'a' },
      { id: 'b', nickname: 'b', offStage: true },
      { id: 'n', nickname: null },
      { id: 'd', nickname: 'd' },
      { id: 'z', nickname: 'z' },
    ],
    [[
      { participant: 'a', points: 100, correct: null, timeMs: 0, badges: ['passed'] },
      { participant: 'b', points: 350, correct: true, timeMs: 0, badges: [] },
      { participant: 'n', points: 340, correct: true, timeMs: 0, badges: [] },
      { participant: 'd', points: 100, correct: null, timeMs: 0, badges: [] },
    ]],
  )
  assert.deepEqual(rows.map(x => x.id), ['b', 'n', 'a', 'd', 'z'])
  assert.deepEqual(onStage(rows, 5).map(x => [x.id, x.rank]), [['a', 3], ['d', 3]])
  // The screen ranks what it shows: no gap for the hidden ones, and the tie still shares 1st.
  assert.deepEqual(publicTop(rows, 1), [{ rank: 1, name: 'a', points: 100, passed: true }])
  assert.deepEqual(publicTop(rows, 5).map(x => x.rank), [1, 1])
})

test('ordinals, the podium sentence, the phone line', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th'])
  assert.equal(podiumText([{ rank: 1, name: 'sleepy-otter', points: 2350, passed: true }]), '1st sleepy-otter, 2,350 XP, passed the Boss Round.')
  assert.equal(podiumText([]), 'Nobody on the podium yet.')
  assert.equal(pointsLine({ points: 250, correct: true }), '+250 XP · right')
  assert.equal(pointsLine({ points: 100, correct: false }), '+100 XP · not this time')
  assert.equal(pointsLine({ points: 100, correct: null }), '+100 XP · took part')
})

test('scoreboard names: suggested adjective-animal, cleaned, filtered, compared loosely', () => {
  assert.match(suggestName(0), /^[a-z]+-[a-z]+$/)
  assert.notEqual(suggestName(1), suggestName(2))
  assert.match(suggestName(900), /-2$/)
  assert.deepEqual(cleanScoreName('  Sleepy   Otter!! '), { ok: true, name: 'Sleepy Otter' })
  assert.equal(cleanScoreName('x').ok, false)
  assert.equal(cleanScoreName('a'.repeat(40)).ok && (cleanScoreName('a'.repeat(40)) as { name: string }).name.length, 24)
  assert.equal(cleanScoreName('fuck-otter').ok, false)
  assert.equal(cleanScoreName(42).ok, false)
  assert.equal(nameKey('Sleepy Otter'), nameKey('sleepy-otter'))
})

test('rehearsal: a fixed sample room, with this phone scored from what it tapped', () => {
  const people = sampleParticipants(20)
  const quiz = { id: 'q', kind: 'predict' as const, config: { code: 'x', answer: 1 }, durationMs: T, mine: [{ option: 1 }] }
  const a = sampleScores(quiz, people)
  const b = sampleScores(quiz, people)
  assert.deepEqual(a, b)
  assert.ok(a.length > 12 && a.length <= 21)
  assert.equal(a.find(s => s.participant === 'you')?.correct, true)
  assert.equal(new Set(people.map(p => p.nickname)).size, 20)
  const rows = standings([...people, { id: 'you', nickname: 'you' }], [a, sampleScores({ ...quiz, id: 'p', kind: 'poll', config: {}, mine: null }, people)])
  assert.ok(rows[0].points > rows[rows.length - 1].points)
})

test('the two scoreboard slides: + Add makes them, cleanAgenda keeps them, December has one of each in place', async () => {
  const { makeSlides } = await import('./agendaEdit.ts')
  const { cleanAgenda, publicSegments } = await import('../meeting.ts')
  const { readFileSync } = await import('node:fs')
  const [st] = makeSlides('standings', [{ id: 'standings' }])
  assert.equal(st.slide, 'standings')
  assert.equal(st.id, 'standings-2')
  assert.equal(makeSlides('podium', [])[0].slide, 'podium')
  const file = JSON.parse(readFileSync(new URL('../../../docs/agendas/2026-12.json', import.meta.url), 'utf8'))
  const agenda = cleanAgenda(file.agenda)
  assert.equal(agenda.length, file.agenda.length, 'nothing cut')
  const ids = agenda.map(s => s.id)
  const standingsAt = agenda.findIndex(s => s.slide === 'standings')
  const podiumAt = agenda.findIndex(s => s.slide === 'podium')
  assert.equal(agenda.filter(s => s.slide === 'standings').length, 1)
  assert.equal(agenda.filter(s => s.slide === 'podium').length, 1)
  assert.ok(standingsAt > 0 && standingsAt < podiumAt)
  // The podium comes after the last scored activity before the feedback slides.
  const after = agenda.slice(podiumAt + 1)
  assert.ok(after.every(s => s.section === 'Feedback'), `after the podium: ${ids.slice(podiumAt + 1).join(', ')}`)
  assert.equal(publicSegments(agenda)[podiumAt].slide, 'podium')
})

test('read time: the board from stored rows, closed activities only, timed from opened_at, T from closes_at', async () => {
  const { boardFrom } = await import('./scoring.ts')
  const t0 = Date.parse('2026-12-11T05:30:00Z')
  const iso = (ms: number) => new Date(t0 + ms).toISOString()
  const acts = [
    { id: 'quiz', segment_id: 'q', kind: 'predict' as const, config: { code: 'x', answer: 0 }, status: 'closed' as const, opened_at: iso(0), closes_at: iso(60_000) },
    { id: 'poll', segment_id: 'p', kind: 'poll' as const, config: {}, status: 'closed' as const, opened_at: iso(100_000), closes_at: null },
    // Still open: nothing counts yet (its points would give the answer away).
    { id: 'open', segment_id: 'o', kind: 'predict' as const, config: { code: 'x', answer: 1 }, status: 'open' as const, opened_at: iso(200_000), closes_at: iso(260_000) },
    { id: 'guess', segment_id: 'g', kind: 'predict' as const, config: { mode: 'guess', answer: 828, min: 0, max: 2000 }, status: 'closed' as const, opened_at: iso(300_000), closes_at: iso(360_000) },
  ]
  const people = [
    { id: 'a', nickname: 'brave-otter' },
    { id: 'b', nickname: 'calm-heron', offStage: true },
    { id: 'c', nickname: null },
  ]
  const rows = [
    { activity_id: 'quiz', participant_id: 'a', slot: 0, value: { option: 0 }, created_at: iso(30_000) },
    { activity_id: 'quiz', participant_id: 'b', slot: 0, value: { option: 1, correct: true }, created_at: iso(1_000) },
    { activity_id: 'poll', participant_id: 'b', slot: 0, value: { option: 1 }, created_at: iso(101_000) },
    { activity_id: 'open', participant_id: 'a', slot: 0, value: { option: 1 }, created_at: iso(201_000) },
    { activity_id: 'guess', participant_id: 'c', slot: 0, value: { value: 800 }, created_at: iso(300_000) },
  ]
  const board = boardFrom(acts, people, rows, [{ id: 'p', duration_s: 30 }])
  assert.deepEqual(board.rows.map(r => [r.id, r.points, r.rank]), [['c', 350, 1], ['a', 325, 2], ['b', 200, 3]])
  assert.equal(board.byActivity.get('quiz')?.get('a')?.points, 325)
  assert.equal(board.byActivity.get('quiz')?.get('b')?.correct, false, 'a phone saying "correct" counts for nothing')
  assert.equal(board.byActivity.has('open'), false)
  // On the big screen: c has no name and b is off the stage.
  assert.deepEqual(publicTop(board.rows, 5), [{ rank: 1, name: 'brave-otter', points: 325 }])
})

test('activities after the podium (closing feedback) score nothing', async () => {
  const { boardFrom } = await import('./scoring.ts')
  const iso = (ms: number) => new Date(Date.UTC(2026, 11, 11, 5, 30) + ms).toISOString()
  const acts = [
    { id: 'before', segment_id: 'p1', kind: 'poll' as const, config: {}, status: 'closed' as const, opened_at: iso(0), closes_at: iso(60_000) },
    { id: 'after', segment_id: 'p2', kind: 'poll' as const, config: {}, status: 'closed' as const, opened_at: iso(100_000), closes_at: iso(160_000) },
  ]
  const rows = [
    { activity_id: 'before', participant_id: 'a', slot: 0, value: { option: 0 }, created_at: iso(5_000) },
    { activity_id: 'after', participant_id: 'a', slot: 0, value: { option: 0 }, created_at: iso(105_000) },
  ]
  const slides = [{ id: 'p1' }, { id: 'pod', slide: 'podium' }, { id: 'p2' }]
  const board = boardFrom(acts, [{ id: 'a', nickname: 'brave-otter' }], rows, slides)
  assert.equal(board.rows[0].points, 100)
  assert.equal(board.byActivity.has('after'), false)
})

test('before migration 052: scoring is off, and nothing reads as on', async () => {
  const { scoringOn, missing052, boardSlide } = await import('./scoring.ts')
  // A meetings row from select('*') before 052 has no `scoring` column.
  assert.equal(scoringOn({ started_at: 'x', agenda: [] }), false)
  assert.equal(scoringOn(null), false)
  assert.equal(scoringOn({ scoring: true }), true)
  assert.equal(scoringOn({ scoring: false }), false)
  assert.equal(missing052({ code: '42703', message: 'column meeting_participants.score_name does not exist' }), true)
  assert.equal(missing052({ message: 'permission denied' }), false)
  assert.equal(missing052(null), false)
  assert.equal(boardSlide([{ id: 'x', slide: 'standings' }, { id: 'y', slide: 'podium' }, { id: 'z', slide: 'meme' }], 'x'), 'standings')
  assert.equal(boardSlide([{ id: 'y', slide: 'podium' }], 'y'), 'podium')
  assert.equal(boardSlide([{ id: 'z', slide: 'meme' }], 'z'), null)
  assert.equal(boardSlide(null, 'z'), null)
})
