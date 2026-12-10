import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FLASH_MS, FLOAT_CAP, isReaction, LANE_CAP, planStream, riseFrames, STREAM_MS, STREAM_SPREAD_MS, STREAM_TTL_MS, streamLive, noReactions, REACT_GAP_MS, REACT_MAX, reactionAllowed, reactionBursts, reactionCount, reactionDelta, sumReactions } from './reactions.ts'

test('reactionAllowed: one per 1.5 s, a cap per meeting', () => {
  const now = 1_000_000
  assert.equal(reactionAllowed(0, 0, now), true)
  assert.equal(reactionAllowed(3, now - REACT_GAP_MS + 1, now), false)
  assert.equal(reactionAllowed(3, now - REACT_GAP_MS, now), true)
  assert.equal(reactionAllowed(REACT_MAX - 1, now - 60_000, now), true)
  assert.equal(reactionAllowed(REACT_MAX, now - 60_000, now), false)
})

test('only the three reactions', () => {
  for (const r of ['fire', 'laugh', 'clap']) assert.equal(isReaction(r), true)
  for (const r of ['heart', '', null, 1, '🔥', 'FIRE']) assert.equal(isReaction(r), false)
})

test('counts and totals ignore junk', () => {
  assert.equal(reactionCount({ fire: 2, laugh: '3', clap: -1 }), 5)
  assert.equal(reactionCount(null), 0)
  assert.deepEqual(sumReactions([{ fire: 1, clap: 2 }, { fire: 3, laugh: 1 }, {}]), { fire: 4, laugh: 1, clap: 2 })
})

test('reactionBursts floats only what is new, capped, never on first sight or after a wipe', () => {
  assert.deepEqual(reactionBursts(null, { fire: 5, laugh: 0, clap: 0 }), [])
  assert.deepEqual(reactionBursts(noReactions(), { fire: 2, laugh: 0, clap: 1 }), ['fire', 'fire', 'clap'])
  assert.equal(reactionBursts(noReactions(), { fire: 50, laugh: 0, clap: 0 }).length, FLOAT_CAP)
  assert.deepEqual(reactionBursts({ fire: 9, laugh: 2, clap: 1 }, noReactions()), [])
})

test('reactionDelta counts every new one, uncapped, for the combo', () => {
  assert.equal(reactionDelta(null, { fire: 5, laugh: 0, clap: 0 }), 0)
  assert.equal(reactionDelta(noReactions(), { fire: 50, laugh: 2, clap: 1 }), 53)
  assert.equal(reactionDelta({ fire: 9, laugh: 2, clap: 1 }, { fire: 3, laugh: 4, clap: 1 }), 2)
  assert.ok(LANE_CAP >= FLOAT_CAP)
})

test('planStream caps the lane, and every float ends well inside its time to live', () => {
  const burst = Array.from({ length: 30 }, (_, i) => (['fire', 'laugh', 'clap'] as const)[i % 3])
  const rand = () => 0.999
  const all = planStream(burst, 0, 1000, 1, rand)
  assert.equal(all.length, LANE_CAP)
  assert.deepEqual(all.map(s => s.id), Array.from({ length: LANE_CAP }, (_, i) => i + 1))
  assert.equal(planStream(burst, LANE_CAP - 2, 1000, 1, rand).length, 2)
  assert.equal(planStream(burst, LANE_CAP + 5, 1000, 1, rand).length, 0)
  for (const s of all) {
    assert.ok(s.x >= 0 && s.x <= 1)
    assert.ok(s.delay + STREAM_MS < STREAM_TTL_MS, 'its float finishes before it is swept')
  }
  assert.equal(all[0].delay, 0)
  assert.ok(STREAM_SPREAD_MS + STREAM_MS <= STREAM_TTL_MS)
  assert.ok(FLASH_MS <= STREAM_TTL_MS)
})

test('streamLive sweeps out anything past its time to live, finished or not', () => {
  const items = [{ born: 0 }, { born: 1000 }, { born: 2400 }]
  assert.equal(streamLive(items, 2000), items, 'nothing to drop: the same list')
  assert.deepEqual(streamLive(items, STREAM_TTL_MS), [{ born: 1000 }, { born: 2400 }])
  assert.deepEqual(streamLive(items, 60_000), [], 'a tab hidden for a minute comes back empty')
})

test('riseFrames: whole sprite pixels, rising, gone by the top', () => {
  const f = riseFrames(300, 4, 2, 30, 4)
  assert.equal(f.length, 31)
  assert.deepEqual(f[0], { x: 0, y: 0, o: 0 })
  assert.equal(f.at(-1)!.y, -300)
  assert.equal(f.at(-1)!.o, 0)
  for (let i = 1; i < f.length; i++) {
    assert.ok(f[i].y <= f[i - 1].y, 'never sinks')
    assert.equal(Math.abs(f[i].x) % 2, 0)
    assert.equal(Math.abs(f[i].y) % 2, 0)
    assert.ok(Math.abs(f[i].x) <= 4)
    assert.ok([0, 0.25, 0.5, 0.75, 1].includes(f[i].o))
  }
  assert.ok(f.filter(x => x.o === 1).length >= 15, 'fully shown through the lower half of the rise')
})
