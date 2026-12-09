import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answersLanded, clockRanOut, momentFor, MOMENT_WORDS, type MomentSnap } from './moments.ts'

const at = (s: number) => new Date(1_000_000 + s * 1000).toISOString()
const snap = (p: Partial<MomentSnap>): MomentSnap => ({ id: 'a', status: 'open', closesAt: at(60), answered: 3, room: 20, ...p })

test('closing early ships it; the clock running out is TIME!', () => {
  assert.equal(momentFor(snap({}), snap({ status: 'closed' }), 1_000_000 + 30_000), 'shipped')
  assert.equal(momentFor(snap({}), snap({ status: 'closed' }), 1_000_000 + 59_500), 'time')
  assert.equal(momentFor(snap({}), snap({ status: 'closed' }), 1_000_000 + 61_000), 'time')
  // Untimed: closing is always the presenter's.
  assert.equal(momentFor(snap({ closesAt: null }), snap({ closesAt: null, status: 'closed' }), 1_000_000 + 99_000), 'shipped')
})

test('ALL GREEN once the whole room is in, and only on the way up', () => {
  assert.equal(momentFor(snap({ answered: 19 }), snap({ answered: 20 }), 0), 'allGreen')
  assert.equal(momentFor(snap({ answered: 20 }), snap({ answered: 21 }), 0), null)
  assert.equal(momentFor(snap({ answered: 0, room: 0 }), snap({ answered: 0, room: 0 }), 0), null)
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
  assert.deepEqual(Object.values(MOMENT_WORDS), ['TIME!', 'SHIPPED', 'ALL GREEN ✔'])
})
