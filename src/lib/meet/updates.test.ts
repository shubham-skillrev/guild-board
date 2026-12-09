import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BURST_COOLDOWN_MS, BURST_MIN, BURST_WINDOW_MS, queueUpdate, reactionBurst, roomUpdates, updateText, type RoomSnapshot } from './updates.ts'

const snap = (s: Partial<RoomSnapshot> = {}): RoomSnapshot => ({ open: [], activity: null, participants: 10, ...s })

test('nothing on the first read', () => {
  assert.deepEqual(roomUpdates(null, snap({ open: ['a', 'b'], activity: { id: 'x', answered: 4 } })), [])
})

test('new questions are counted, old and answered ones are not', () => {
  assert.deepEqual(roomUpdates(snap({ open: ['a'] }), snap({ open: ['a', 'b', 'c'] })), [{ kind: 'question', count: 2 }])
  // One answered (left the open list), none new.
  assert.deepEqual(roomUpdates(snap({ open: ['a', 'b'] }), snap({ open: ['b'] })), [])
})

test('first answer, then everyone, once each', () => {
  const a0 = snap({ activity: { id: 'x', answered: 0 } })
  const a1 = snap({ activity: { id: 'x', answered: 1 } })
  const a5 = snap({ activity: { id: 'x', answered: 5 } })
  const a10 = snap({ activity: { id: 'x', answered: 10 } })
  assert.deepEqual(roomUpdates(a0, a1), [{ kind: 'first', activityId: 'x' }])
  assert.deepEqual(roomUpdates(a1, a5), [])
  assert.deepEqual(roomUpdates(a5, a10), [{ kind: 'all', activityId: 'x' }])
  // Already everyone; someone joins and answers too.
  assert.deepEqual(roomUpdates(a10, snap({ participants: 11, activity: { id: 'x', answered: 11 } })), [])
})

test('a first answer that is also the last says everyone', () => {
  assert.deepEqual(roomUpdates(snap({ participants: 1, activity: { id: 'x', answered: 0 } }), snap({ participants: 1, activity: { id: 'x', answered: 1 } })), [{ kind: 'all', activityId: 'x' }])
})

test('a different activity is not news by itself', () => {
  assert.deepEqual(roomUpdates(snap({ activity: { id: 'x', answered: 3 } }), snap({ activity: { id: 'y', answered: 1 } })), [])
  assert.deepEqual(roomUpdates(snap({ activity: null }), snap({ activity: { id: 'y', answered: 1 } })), [])
})

test('an empty room is never everyone', () => {
  assert.deepEqual(roomUpdates(snap({ participants: 0, activity: { id: 'x', answered: 0 } }), snap({ participants: 0, activity: { id: 'x', answered: 1 } })), [{ kind: 'first', activityId: 'x' }])
})

test('queueUpdate folds questions and replaces answer news', () => {
  let q = queueUpdate([], { kind: 'question', count: 1 })
  q = queueUpdate(q, { kind: 'first', activityId: 'x' })
  q = queueUpdate(q, { kind: 'question', count: 2 })
  assert.deepEqual(q, [{ kind: 'question', count: 3 }, { kind: 'first', activityId: 'x' }])
  q = queueUpdate(q, { kind: 'all', activityId: 'x' })
  assert.deepEqual(q, [{ kind: 'question', count: 3 }, { kind: 'all', activityId: 'x' }])
  q = queueUpdate(q, { kind: 'reactions' })
  q = queueUpdate(q, { kind: 'reactions' })
  assert.equal(q.filter(u => u.kind === 'reactions').length, 1)
})

test('updateText is short', () => {
  assert.equal(updateText({ kind: 'question', count: 1 }), 'New question')
  assert.equal(updateText({ kind: 'question', count: 4 }), '4 new questions')
  assert.equal(updateText({ kind: 'first', activityId: 'x' }), 'First answer is in')
  assert.equal(updateText({ kind: 'all', activityId: 'x' }), 'Everyone has answered')
  assert.equal(updateText({ kind: 'reactions' }), 'The room is reacting')
})

test('reactionBurst: enough inside the window, then a cooldown', () => {
  const now = 1_000_000
  const calm = [{ at: now - 30_000, total: 10 }, { at: now - 5_000, total: 12 }, { at: now, total: 13 }]
  assert.equal(reactionBurst(calm, now), false)
  const burst = [{ at: now - 30_000, total: 10 }, { at: now - 4_000, total: 13 }, { at: now, total: 10 + BURST_MIN }]
  assert.equal(reactionBurst(burst, now), true)
  assert.equal(reactionBurst(burst, now, now - BURST_COOLDOWN_MS + 1), false)
  assert.equal(reactionBurst(burst, now, now - BURST_COOLDOWN_MS), true)
  // All samples inside the window: measured from the first.
  assert.equal(reactionBurst([{ at: now - BURST_WINDOW_MS + 1, total: 0 }, { at: now, total: BURST_MIN }], now), true)
  assert.equal(reactionBurst([], now), false)
})
