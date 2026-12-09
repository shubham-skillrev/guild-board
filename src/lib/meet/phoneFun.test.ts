import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addAnswered, hurryLine, pollVerdictFor, quizVerdictFor, tallyKey, tallyLine, withOthersLine } from './phoneFun.ts'

test('tallyLine', () => {
  assert.equal(tallyLine(1), 'Your first one. Welcome in.')
  assert.equal(tallyLine(3), 'Three in. Hat trick.')
  assert.match(tallyLine(7), /carrying/)
})

test('withOthersLine', () => {
  assert.equal(withOthersLine(1, 20), 'You’re first. Bold.')
  assert.equal(withOthersLine(14, 20), 'You + 13 others so far.')
  assert.equal(withOthersLine(2, 20), 'You + 1 other so far.')
  assert.equal(withOthersLine(20, 20), 'You and all 19 others. Full house.')
})

test('hurryLine only in the last ten seconds', () => {
  assert.equal(hurryLine(30_000), null)
  assert.equal(hurryLine(0), null)
  assert.equal(hurryLine(9_200), '10 seconds left. Tap something!')
  assert.equal(hurryLine(2_500), '3… tap anything!')
})

test('quizVerdictFor', () => {
  assert.deepEqual(quizVerdictFor(true, 38, 20), { tone: 'right', line: 'Nailed it. Only 38% did.' })
  assert.equal(quizVerdictFor(false, 30, 20).line, 'Nope. You and 70% of the room.')
  assert.equal(quizVerdictFor(false, 80, 20).line, 'Nope. 80% saw it coming. Next one’s yours.')
  assert.equal(quizVerdictFor(null, 50, 20).tone, 'none')
})

test('pollVerdictFor', () => {
  assert.equal(pollVerdictFor(1, [2, 9, 6, 3])?.line, 'With the crowd: 45% picked it too.')
  assert.equal(pollVerdictFor(0, [2, 9, 6, 3])?.line, 'Minority report: just 10% with you.')
  assert.equal(pollVerdictFor(0, [1, 9])?.line, 'A minority of one. Defend it.')
  assert.equal(pollVerdictFor(0, [5, 5])?.tone, 'right')
  assert.equal(pollVerdictFor(null, [5, 5]), null)
  assert.equal(pollVerdictFor(0, [0, 0]), null)
})

test('tally storage helpers', () => {
  assert.equal(tallyKey(new Date(2026, 11, 9)), 'gb-meet-answered-2026-12-09')
  assert.deepEqual(addAnswered(['a'], 'a'), ['a'])
  assert.deepEqual(addAnswered('junk', 'b'), ['b'])
})
