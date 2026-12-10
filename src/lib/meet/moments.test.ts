import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allGreen, answersLanded, clockRanOut, momentFor, momentWord, MOMENT_WORDS, type MomentSnap } from './moments.ts'

const at = (s: number) => new Date(1_000_000 + s * 1000).toISOString()
const snap = (p: Partial<MomentSnap>): MomentSnap => ({ id: 'a', status: 'open', closesAt: at(60), answered: 3, room: 20, ...p })

test('closing early ships it; the clock running out is TIME!', () => {
  assert.equal(momentFor(snap({}), snap({ status: 'closed' }), 1_000_000 + 30_000), 'shipped')
  assert.equal(momentFor(snap({}), snap({ status: 'closed' }), 1_000_000 + 59_500), 'time')
  assert.equal(momentFor(snap({}), snap({ status: 'closed' }), 1_000_000 + 61_000), 'time')
  // Untimed: closing is always the presenter's.
  assert.equal(momentFor(snap({ closesAt: null }), snap({ closesAt: null, status: 'closed' }), 1_000_000 + 99_000), 'shipped')
})

test('ALL GREEN at 90% of everyone who joined, and only on the way up', () => {
  // 90% of 20 is 18: some who joined have left, so the whole count never comes.
  assert.equal(momentFor(snap({ answered: 17 }), snap({ answered: 18 }), 0), 'allGreen')
  assert.equal(momentFor(snap({ answered: 16 }), snap({ answered: 17 }), 0), null)
  assert.equal(momentFor(snap({ answered: 18 }), snap({ answered: 19 }), 0), null)
  assert.equal(momentFor(snap({ answered: 0, room: 0 }), snap({ answered: 0, room: 0 }), 0), null)
  // Rounded up: 9 of 10, 10 of 11.
  assert.equal(allGreen(9, 10), true)
  assert.equal(allGreen(9, 11), false)
  assert.equal(allGreen(10, 11), true)
})

test('ALL GREEN needs at least 3 answers, whatever the room', () => {
  assert.equal(allGreen(2, 2), false)
  assert.equal(allGreen(1, 1), false)
  assert.equal(allGreen(3, 3), true)
  assert.equal(momentFor(snap({ answered: 1, room: 2 }), snap({ answered: 2, room: 2 }), 0), null)
  assert.equal(momentFor(snap({ answered: 2, room: 3 }), snap({ answered: 3, room: 3 }), 0), 'allGreen')
})

test('nothing across different activities or with no snapshot', () => {
  assert.equal(momentFor(null, snap({}), 0), null)
  assert.equal(momentFor(snap({ id: 'b' }), snap({ status: 'closed' }), 0), null)
})

test('the clock and the coin blips', () => {
  assert.equal(clockRanOut(snap({}), 1_000_000 + 60_000), true)
  assert.equal(clockRanOut(snap({}), 1_000_000 + 59_000), false)
  assert.equal(clockRanOut(snap({ status: 'closed' }), 1_000_000 + 99_000), false)
  assert.equal(answersLanded(snap({ answered: 3 }), snap({ answered: 5 })), 2)
  assert.equal(answersLanded(snap({ answered: 3 }), snap({ answered: 5, status: 'closed' })), 0)
})

test('each moment rotates its words, never the same twice in a row, all short enough for the stage', () => {
  for (const [m, words] of Object.entries(MOMENT_WORDS) as [keyof typeof MOMENT_WORDS, readonly string[]][]) {
    assert.ok(words.length >= 3, m)
    assert.equal(new Set(words).size, words.length, m)
    for (const w of words) assert.ok(w.length <= 11, w)
    for (let n = 0; n < words.length * 2; n++) assert.notEqual(momentWord(m, n), momentWord(m, n + 1))
  }
  assert.equal(momentWord('shipped', 0), 'SHIPPED')
  assert.equal(momentWord('shipped', 1), 'MERGED')
})
