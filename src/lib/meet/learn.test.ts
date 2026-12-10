import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agendaConfig, cleanLearn, learnDomain, learnDraft, learnOf, shortPrompt, withLearn } from './learn.ts'
import { publicConfig } from './bossStages.ts'
import { seedItems } from './seedItems.ts'
import { boardFrom, missedRound, readingList, readingSlide } from './scoring.ts'
import { activityComplete, planActivities } from './agendaEdit.ts'
import { cleanActivity } from '../meeting.ts'

const good = { why: 'Array.sort compares strings unless you pass a compare function.', title: 'Array.prototype.sort() on MDN', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/sort' }

test('cleanLearn keeps a complete http(s) link and trims it', () => {
  assert.deepEqual(cleanLearn(good), good)
  assert.deepEqual(cleanLearn({ ...good, why: `  ${good.why}\n`, title: ` ${good.title} ` }), good)
  assert.equal(cleanLearn({ ...good, url: 'http://example.com/a' })?.url, 'http://example.com/a')
})

test('cleanLearn drops anything invalid instead of cutting it', () => {
  assert.equal(cleanLearn(null), null)
  assert.equal(cleanLearn([good]), null)
  assert.equal(cleanLearn('https://x.dev'), null)
  assert.equal(cleanLearn({ ...good, why: '' }), null)
  assert.equal(cleanLearn({ ...good, title: '   ' }), null)
  assert.equal(cleanLearn({ ...good, why: 'a'.repeat(141) }), null)
  assert.ok(cleanLearn({ ...good, why: 'a'.repeat(140) }))
  assert.equal(cleanLearn({ ...good, title: 't'.repeat(81) }), null)
  assert.ok(cleanLearn({ ...good, title: 't'.repeat(80) }))
  assert.equal(cleanLearn({ ...good, url: 'javascript:alert(1)' }), null)
  assert.equal(cleanLearn({ ...good, url: 'ftp://example.com/x' }), null)
  assert.equal(cleanLearn({ ...good, url: 'data:text/html,hi' }), null)
  assert.equal(cleanLearn({ ...good, url: '//example.com' }), null)
  assert.equal(cleanLearn({ ...good, url: 'example.com' }), null)
  assert.equal(cleanLearn({ ...good, url: 'https://user:pw@example.com' }), null)
  assert.equal(cleanLearn({ ...good, url: `https://example.com/${'a'.repeat(500)}` }), null)
  assert.equal(cleanLearn({ ...good, url: 42 }), null)
})

test('withLearn and learnOf: a config keeps a valid learn, loses an invalid one, other keys untouched', () => {
  const c = { code: 'x', answer: 1 }
  assert.equal(withLearn(c), c)
  assert.deepEqual(withLearn({ ...c, learn: good }), { ...c, learn: good })
  assert.deepEqual(withLearn({ ...c, learn: { ...good, url: 'javascript:1' } }), c)
  assert.deepEqual(withLearn(undefined), {})
  assert.deepEqual(learnOf({ ...c, learn: good }), good)
  assert.equal(learnOf({ ...c, learn: { title: 'x' } }), null)
  assert.equal(learnOf(null), null)
})

test('learnDraft keeps a half-typed link for the editor, cut to its limits', () => {
  assert.equal(learnDraft(undefined), null)
  assert.equal(learnDraft({ why: '', title: '', url: '' }), null)
  assert.deepEqual(learnDraft({ title: 'MDN' }), { why: '', title: 'MDN', url: '' })
  assert.equal(learnDraft({ why: 'w'.repeat(300) })?.why.length, 140)
  assert.equal(learnDraft({ why: 'one\ntwo' })?.why, 'one two')
})

test('shortPrompt and learnDomain', () => {
  assert.equal(shortPrompt('What does this print?'), 'What does this print?')
  const long = 'You run git oops after a long day of rebasing three branches at once. What just happened?'
  const s = shortPrompt(long)
  assert.ok(s.length <= 56 && s.endsWith('…'), s)
  assert.ok(!s.includes('  '))
  assert.equal(learnDomain('https://www.example.com/a'), 'example.com')
  assert.equal(learnDomain('https://developer.mozilla.org/x'), 'developer.mozilla.org')
  assert.equal(learnDomain('nope'), '')
})

test('the seed copies an agenda file activity’s learn into config.learn', () => {
  const file = {
    agenda: [{ id: 'q', kind: 'boss' }, { id: 'p', kind: 'radar' }, { id: 'w', kind: 'boss' }],
    activities: [
      { segment: 'q', kind: 'predict', prompt: 'What prints?', options: ['1', '2'], config: { code: 'x', answer: 1 }, learn: good },
      { segment: 'p', kind: 'poll', prompt: 'Poll?', options: ['a', 'b'] },
      { segment: 'w', kind: 'boss', prompt: 'Write it', config: { problem: 1 }, learn: { ...good, url: 'ftp://nope' } },
    ],
  }
  const { items, dropped } = seedItems(file)
  assert.deepEqual(items[0], { segment: 'q', kind: 'boss', activity: 'predict', prompt: 'What prints?', options: ['1', '2'], config: { code: 'x', answer: 1, learn: good } })
  assert.deepEqual(items[1].config, {})
  assert.equal(items[1].kind, 'radar')
  // Invalid: left out, and reported.
  assert.deepEqual(items[2].config, { problem: 1 })
  assert.deepEqual(dropped, ['w'])
  // The file's own config is never changed.
  assert.equal('learn' in file.activities[0].config!, false)
  // A learn already inside config is cleaned the same way; the one beside it wins.
  assert.deepEqual(agendaConfig({ config: { problem: 2, learn: good } }).config, { problem: 2, learn: good })
  assert.deepEqual(agendaConfig({ config: { problem: 2, learn: { title: 'x' } } }), { config: { problem: 2 }, dropped: true })
})

test('publicConfig: learn only once closed, and never on a poll or cloud', () => {
  const quiz = { code: 'x', answer: 1, learn: good }
  assert.equal('learn' in publicConfig('predict', quiz, 'open', 'a'), false)
  assert.deepEqual(publicConfig('predict', quiz, 'closed', 'a').learn, good)
  const bug = { mode: 'bug', code: 'a\nb', answer: 2, fix: 'c', learn: good }
  assert.equal('learn' in publicConfig('bug', bug, 'open', 'a'), false)
  assert.deepEqual(publicConfig('bug', bug, 'closed', 'a').learn, good)
  const boss = { problem: 1, learn: good }
  assert.deepEqual(publicConfig('boss', boss, 'open', 'a'), { problem: 1 })
  assert.deepEqual(publicConfig('boss', boss, 'closed', 'a'), { problem: 1, learn: good })
  assert.equal('learn' in publicConfig('poll', { learn: good }, 'closed', 'a'), false)
  // Invalid: never shown.
  assert.equal('learn' in publicConfig('fill', { code: '___', answers: ['x'], learn: { ...good, why: '' } }, 'closed', 'a'), false)
})

test('the editor keeps a draft; the room row gets a complete learn or none', () => {
  const draft = cleanActivity({ kind: 'predict', prompt: 'Q?', options: ['1', '2'], config: { code: 'x', answer: 0, learn: { title: 'MDN', url: '', why: '' } } })
  assert.deepEqual(draft?.config?.learn, { title: 'MDN', url: '', why: '' })
  assert.equal(cleanActivity({ kind: 'predict', prompt: 'Q?', options: ['1', '2'], config: { code: 'x', answer: 0, learn: { title: '' } } })?.config?.learn, undefined)
  const row = activityComplete(draft)
  assert.ok(row)
  assert.equal('learn' in row.config, false)
  assert.deepEqual(activityComplete({ kind: 'predict', prompt: 'Q?', options: ['1', '2'], config: { code: 'x', answer: 0, learn: good } })?.config.learn, good)
  // A row seeded with learn and a slide carrying the same learn: nothing to update.
  const slide = { id: 's', kind: 'boss' as const, slide: 'activity' as const, title: '', detail: '', minutes: 0, topicIds: [], prep: null, activity: { kind: 'predict' as const, prompt: 'Q?', options: ['1', '2'], config: { code: 'x', answer: 0, learn: good } } }
  const plan = planActivities([slide], [{ id: 'r', segment_id: 's', kind: 'predict', prompt: 'Q?', options: ['1', '2'], config: { code: 'x', answer: 0, learn: good }, status: 'ready' }])
  assert.deepEqual(plan.update, [])
})

test('missedRound: wrong, no answer, or the write stage not passed', () => {
  assert.equal(missedRound('graded', undefined), true)
  assert.equal(missedRound('graded', { participant: 'a', points: 100, correct: false, timeMs: 0, badges: [] }), true)
  assert.equal(missedRound('graded', { participant: 'a', points: 340, correct: true, timeMs: 0, badges: [] }), false)
  assert.equal(missedRound('code', { participant: 'a', points: 100, correct: null, timeMs: 0, badges: [] }), true)
  assert.equal(missedRound('code', { participant: 'a', points: 100, correct: null, timeMs: 0, badges: ['passed'] }), false)
})

test('reading list: each phone’s own missed rounds with a learn link, in agenda order, nothing after the podium', () => {
  const iso = (ms: number) => new Date(Date.UTC(2026, 11, 11, 5, 30) + ms).toISOString()
  const other = { ...good, title: 'Other read', url: 'https://example.com/other' }
  const acts = [
    // Listed out of order: the list follows the agenda.
    { id: 'fill', segment_id: 's-fill', prompt: 'Fill the blanks', kind: 'fill' as const, config: { code: '___', answers: ['x'], learn: other }, status: 'closed' as const, opened_at: iso(200_000), closes_at: iso(260_000) },
    { id: 'quiz', segment_id: 's-quiz', prompt: 'What prints?', kind: 'predict' as const, config: { code: 'x', answer: 1, learn: good }, status: 'closed' as const, opened_at: iso(0), closes_at: iso(60_000) },
    // No learn: never listed.
    { id: 'bug', segment_id: 's-bug', prompt: 'Which line?', kind: 'predict' as const, config: { mode: 'bug', code: 'a\nb', answer: 2, fix: 'c' }, status: 'closed' as const, opened_at: iso(100_000), closes_at: iso(160_000) },
    { id: 'write', segment_id: 's-write', prompt: 'Write it', kind: 'boss' as const, config: { problem: 1, learn: other }, status: 'closed' as const, opened_at: iso(300_000), closes_at: iso(600_000) },
    // A poll with a learn link: not scored, never listed.
    { id: 'poll', segment_id: 's-poll', prompt: 'Poll?', kind: 'poll' as const, config: { learn: good }, status: 'closed' as const, opened_at: iso(700_000), closes_at: iso(760_000) },
    // After the podium: counts for nothing, listed for nobody.
    { id: 'late', segment_id: 's-late', prompt: 'Late quiz', kind: 'predict' as const, config: { code: 'x', answer: 0, learn: good }, status: 'closed' as const, opened_at: iso(900_000), closes_at: iso(960_000) },
  ]
  const slides = [{ id: 's-quiz', title: 'What prints?' }, { id: 's-bug' }, { id: 's-fill', title: 'Fill the gaps' }, { id: 's-write' }, { id: 's-poll' }, { id: 'pod', slide: 'podium' }, { id: 's-late' }, { id: 'thanks', slide: 'meme' }]
  const rows = [
    // a: right on the quiz, wrong on fill, passed the write stage.
    { activity_id: 'quiz', participant_id: 'a', slot: 0, value: { option: 1 }, created_at: iso(5_000) },
    { activity_id: 'fill', participant_id: 'a', slot: 0, value: { tokens: ['y'] }, created_at: iso(205_000) },
    { activity_id: 'write', participant_id: 'a', slot: 0, value: { passed: true, tests: 3, of: 3 }, created_at: iso(305_000) },
    // b: wrong on the quiz, right on fill, cheered only.
    { activity_id: 'quiz', participant_id: 'b', slot: 0, value: { option: 0 }, created_at: iso(5_000) },
    { activity_id: 'fill', participant_id: 'b', slot: 0, value: { tokens: ['x'] }, created_at: iso(205_000) },
    { activity_id: 'write', participant_id: 'b', slot: 1, value: { n: 3 }, created_at: iso(305_000) },
    // c: right on everything, passed.
    { activity_id: 'quiz', participant_id: 'c', slot: 0, value: { option: 1 }, created_at: iso(5_000) },
    { activity_id: 'fill', participant_id: 'c', slot: 0, value: { tokens: ['x'] }, created_at: iso(205_000) },
    { activity_id: 'write', participant_id: 'c', slot: 0, value: { passed: true, tests: 3, of: 3 }, created_at: iso(305_000) },
  ]
  const people = ['a', 'b', 'c', 'd'].map(id => ({ id, nickname: id }))
  const board = boardFrom(acts, people, rows, slides)
  assert.deepEqual(board.rounds?.map(r => r.id), ['quiz', 'fill', 'write'])
  assert.deepEqual(readingList(board, 'a'), [{ activityId: 'fill', prompt: 'Fill the gaps', title: 'Other read', url: 'https://example.com/other' }])
  // No slide title: the round's own prompt.
  assert.deepEqual(readingList(board, 'b').map(r => r.prompt), ['What prints?', 'Write it'])
  assert.deepEqual(readingList(board, 'b').map(r => r.activityId), ['quiz', 'write'])
  assert.deepEqual(readingList(board, 'c'), [])
  // Joined late, answered nothing: every round.
  assert.deepEqual(readingList(board, 'd').map(r => r.activityId), ['quiz', 'fill', 'write'])
  // One phone's list names only its own misses: nothing about anyone else.
  assert.deepEqual(Object.keys(readingList(board, 'b')[0]).sort(), ['activityId', 'prompt', 'title', 'url'])
})

test('readingSlide: only the last slide, never an activity, results or scoreboard', () => {
  const agenda = [{ id: 'q', slide: 'activity' }, { id: 'st', slide: 'standings' }, { id: 'pod', slide: 'podium' }, { id: 'rate', slide: 'activity' }, { id: 'rate-r', slide: 'results' }, { id: 'm', slide: 'meme' }, { id: 'thanks', slide: 'meme' }]
  assert.equal(readingSlide(agenda, 'thanks'), true)
  // The first slide after the podium: not yet.
  assert.equal(readingSlide(agenda, 'm'), false)
  assert.equal(readingSlide(agenda, 'rate'), false)
  assert.equal(readingSlide(agenda, 'rate-r'), false)
  assert.equal(readingSlide(agenda, 'pod'), false)
  assert.equal(readingSlide(agenda, 'st'), false)
  assert.equal(readingSlide(agenda, 'q'), false)
  assert.equal(readingSlide(agenda, 'nope'), false)
  assert.equal(readingSlide(null, 'thanks'), false)
  // No podium: the last slide too; never a last slide that's an activity.
  const plain = [{ id: 'a', slide: 'meme' }, { id: 'q', slide: 'activity' }, { id: 'end', slide: 'text' }]
  assert.equal(readingSlide(plain, 'a'), false)
  assert.equal(readingSlide(plain, 'end'), true)
  assert.equal(readingSlide([{ id: 'a', slide: 'meme' }, { id: 'q', slide: 'activity' }], 'q'), false)
})
