import { test } from 'node:test'
import assert from 'node:assert/strict'
import { meterLine, milestoneOf, roomSeats, wakeOrder } from './roomMeter.ts'

test('roomSeats: one blob a person in a small room', () => {
  assert.deepEqual(roomSeats(4, 20), { seats: 20, awake: 4, per: 1 })
  assert.deepEqual(roomSeats(0, 0), { seats: 0, awake: 0, per: 1 })
  assert.deepEqual(roomSeats(20, 20), { seats: 20, awake: 20, per: 1 })
  // more answers than the room count (someone left): never more awake than seats
  assert.deepEqual(roomSeats(25, 20), { seats: 25, awake: 25, per: 1 })
})

test('roomSeats: a big room shares blobs, and the ends stay honest', () => {
  const s = roomSeats(1, 300)
  assert.equal(s.per, 8)
  assert.equal(s.seats, 38)
  assert.equal(s.awake, 1) // one answer still wakes a blob
  assert.equal(roomSeats(299, 300).awake, 37) // not all awake until everyone's in
  assert.equal(roomSeats(300, 300).awake, 38)
})

test('wakeOrder is a stable permutation', () => {
  const a = wakeOrder(20, 'act-1')
  assert.deepEqual([...a].sort((x, y) => x - y), Array.from({ length: 20 }, (_, i) => i))
  assert.deepEqual(wakeOrder(20, 'act-1'), a)
  assert.notDeepEqual(wakeOrder(20, 'act-2'), a)
})

test('meterLine nudges by how full the room is', () => {
  assert.equal(meterLine(0, 20), 'Waiting for the first brave tap.')
  assert.equal(meterLine(4, 20), 'The early birds are in.')
  assert.equal(meterLine(12, 20), 'Over half the room. Keep them coming.')
  assert.equal(meterLine(20, 20), 'Full house. Everyone’s in.')
})

test('milestoneOf', () => {
  assert.equal(milestoneOf(0, 20), null)
  assert.equal(milestoneOf(1, 20), 'first')
  assert.equal(milestoneOf(10, 20), 'half')
  assert.equal(milestoneOf(20, 20), 'all')
  assert.equal(milestoneOf(1, 1), 'first')
  assert.equal(milestoneOf(2, 3), 'first')
})
