import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addHandled, duePops, HANDLED_MAX, newestPop, pendingPops, POP_MS, popStack, readHandled } from './questionPops.ts'

const q = (id: string, at: string, answered = false) => ({ id, text: id, votes: 0, answered, at })
const qs = [q('c', '2026-12-11T05:32:00Z'), q('a', '2026-12-11T05:30:00Z'), q('b', '2026-12-11T05:31:00Z'), q('done', '2026-12-11T05:29:00Z', true)]

test('pending: open, not on screen, not handled; oldest first so the newest is last', () => {
  assert.deepEqual(pendingPops(qs, [], null).map(x => x.id), ['a', 'b', 'c'])
  assert.deepEqual(pendingPops(qs, ['b'], null).map(x => x.id), ['a', 'c'])
  assert.deepEqual(pendingPops(qs, [], 'c').map(x => x.id), ['a', 'b'])
  assert.deepEqual(pendingPops([], [], null), [])
})

test('the stack shows the newest three and counts the rest', () => {
  const list = ['1', '2', '3', '4', '5']
  assert.deepEqual(popStack(list), { shown: ['3', '4', '5'], more: 2 })
  assert.deepEqual(popStack(['1']), { shown: ['1'], more: 0 })
  assert.deepEqual(popStack([]), { shown: [], more: 0 })
  assert.equal(newestPop(list), '5')
  assert.equal(newestPop([]), null)
})

test('an ignored question tucks after POP_MS from when this screen first saw it', () => {
  const pending = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  const seen = { a: 0, b: 5_000 }
  assert.deepEqual(duePops(pending, seen, POP_MS - 1), [])
  assert.deepEqual(duePops(pending, seen, POP_MS), ['a'])
  assert.deepEqual(duePops(pending, seen, POP_MS + 5_000), ['a', 'b'])
})

test('handled: unique, newest last, capped; storage is read defensively', () => {
  assert.deepEqual(addHandled(['a', 'b'], ['a', 'c']), ['b', 'a', 'c'])
  assert.deepEqual(addHandled(['a'], []), ['a'])
  assert.equal(addHandled([], Array.from({ length: HANDLED_MAX + 5 }, (_, i) => `q${i}`)).length, HANDLED_MAX)
  assert.deepEqual(readHandled(['a', 3, null, 'b']), ['a', 'b'])
  assert.deepEqual(readHandled({ a: 1 }), [])
  assert.deepEqual(readHandled(null), [])
})
