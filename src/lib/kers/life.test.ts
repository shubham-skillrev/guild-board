import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ACT_MS, LifeClock, moodKey, reactionOf, temperOf, type LifeState } from './life.ts'

/** A seeded random, so runs repeat. */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** Run a clock for `ms`, stepping whenever it asks; every state it shows. */
function run(c: LifeClock, ms: number, from = 0): LifeState[] {
  const seen: LifeState[] = []
  let t = from
  while (t < from + ms) {
    t = Math.max(t + 1, c.next)
    if (!Number.isFinite(t) || t >= from + ms) break
    if (c.step(t)) seen.push(c.state)
  }
  return seen
}

test('reactions: passed jumps, failed wobbles, a shock is wow, other hops hop', () => {
  assert.equal(reactionOf({ expression: 'proud', colour: 'proud', motion: 'hop', special: 'happy' }), 'jump')
  assert.equal(reactionOf({ expression: 'excited', colour: 'meeting', motion: 'hop' }), 'jump')
  assert.equal(reactionOf({ expression: 'dramatic', colour: 'dramatic', motion: 'idle' }), 'wobble')
  assert.equal(reactionOf({ expression: 'dramatic', colour: 'dramatic', motion: 'hop' }), 'wow')
  assert.equal(reactionOf({ expression: 'excited', special: 'swirl' }), 'wow')
  assert.equal(reactionOf({ expression: 'smug', motion: 'hop' }), 'hop')
  assert.equal(reactionOf({ expression: 'smug' }), null)
  assert.equal(reactionOf({ expression: 'nosy', colour: 'meeting' }), null)
})

test('the mood key changes with the mood', () => {
  assert.notEqual(moodKey({ expression: 'smug' }), moodKey({ expression: 'proud' }))
  assert.equal(moodKey({ expression: 'smug' }), moodKey({ expression: 'smug', colour: 'smug', motion: 'idle' }))
})

test('temper: faces that fit the mood', () => {
  assert.equal(temperOf({ expression: 'smug' }), 'bright')
  assert.equal(temperOf({ expression: 'bored' }), 'low')
  assert.equal(temperOf({ expression: 'dramatic' }), 'down')
  assert.equal(temperOf({ expression: 'dramatic', special: 'happy' }), 'bright')
  assert.equal(temperOf({ expression: 'smug' }, true), 'asleep')
})

test('alive: in a minute he blinks, glances, changes face and moves', () => {
  const c = new LifeClock(0, { rand: seeded(7) })
  const seen = run(c, 60_000)
  assert.ok(seen.filter(s => s.blink).length >= 8, 'blinks')
  assert.ok(seen.some(s => s.glance !== 0), 'glances')
  const faces = new Set(seen.map(s => s.face))
  assert.ok(faces.size >= 4, `faces: ${[...faces]}`)
  const acts = new Set(seen.map(s => s.act).filter(Boolean))
  assert.ok(acts.has('hop'), 'hops')
  assert.ok(acts.size >= 2, `acts: ${[...acts]}`)
})

test('blinks come at uneven gaps', () => {
  const c = new LifeClock(0, { rand: seeded(3) })
  const starts: number[] = []
  let t = 0
  while (t < 60_000) {
    t = Math.max(t + 1, c.next)
    const was = c.state.blink
    c.step(t)
    if (!was && c.state.blink) starts.push(t)
  }
  const gaps = new Set(starts.slice(1).map((s, i) => Math.round((s - starts[i]) / 100)))
  assert.ok(gaps.size >= 5, 'gaps vary')
})

test('two Kers never move in step', () => {
  const a = run(new LifeClock(0, { rand: seeded(1) }), 20_000).map(s => s.face).join()
  const b = run(new LifeClock(0, { rand: seeded(2) }), 20_000).map(s => s.face).join()
  assert.notEqual(a, b)
})

test('reduced motion: no acts, no glances; still blinks and changes face', () => {
  const c = new LifeClock(0, { reduced: true, rand: seeded(11) })
  const seen = run(c, 60_000)
  assert.ok(seen.every(s => s.act === null), 'no acts')
  assert.ok(seen.every(s => s.glance === 0), 'no glances')
  assert.ok(seen.some(s => s.blink), 'blinks')
  assert.ok(new Set(seen.map(s => s.face)).size >= 3, 'faces swap')
  // A reaction is a face only.
  c.react('jump', 61_000)
  assert.equal(c.state.act, null)
  assert.equal(c.state.face, 'happy')
})

test('held still (or walking): no acts, but faces and blinks go on', () => {
  const c = new LifeClock(0, { rand: seeded(5) })
  c.moving = false
  const seen = run(c, 30_000)
  assert.ok(seen.every(s => s.act === null))
  assert.ok(seen.some(s => s.blink))
  assert.ok(new Set(seen.map(s => s.face)).size >= 3)
})

test('a reaction plays, then he goes back to idle life', () => {
  const c = new LifeClock(0, { rand: seeded(9) })
  assert.equal(c.react('wobble', 100), 'ok')
  assert.equal(c.state.act, 'wobble')
  assert.equal(c.state.face, 'oops')
  // Then "next one": calm and curious. No hop and no happy eyes after a miss.
  run(c, ACT_MS.wobble + 50, 100)
  assert.notEqual(c.state.act, 'hop')
  assert.equal(c.state.face, 'curious')
  run(c, 3000, ACT_MS.wobble + 150)
  assert.notEqual(c.state.act, 'wobble')
  // The same reaction again while it plays: the caller restarts it.
  c.react('jump', 5000)
  assert.equal(c.react('jump', 5100), 'restart')
})

test('after a miss he never jumps or hops, and never looks happy', () => {
  const c = new LifeClock(0, { rand: seeded(4) })
  c.temper = 'down'
  c.react('wobble', 0)
  const seen = run(c, 60_000, 50)
  assert.ok(!seen.some(s => s.act === 'hop' || s.act === 'jump'), 'no hop or jump')
  assert.ok(!seen.some(s => s.face === 'happy'), 'no happy face')
})

test('a miss is never sulky: no sad or cross faces anywhere in his cycles', () => {
  for (const temper of ['bright', 'low', 'down', 'asleep'] as const) {
    const c = new LifeClock(0, { rand: seeded(13) })
    c.temper = temper
    const faces = new Set(run(c, 60_000).map(s => s.face))
    assert.ok(!faces.has('sad' as never), temper)
  }
  // Reduced motion: oops, then calm and curious, no hop.
  const r = new LifeClock(0, { reduced: true, rand: seeded(2) })
  r.react('wobble', 0)
  assert.equal(r.state.face, 'oops')
  run(r, 2000, 0)
  assert.equal(r.state.face, 'curious')
  assert.equal(r.state.act, null)
})

test('asleep: no acts; a peek now and then', () => {
  const c = new LifeClock(0, { rand: seeded(4) })
  c.temper = 'asleep'
  const seen = run(c, 40_000)
  assert.ok(seen.every(s => s.act === null))
  assert.deepEqual([...new Set(seen.map(s => s.face))].sort(), ['base', 'bored'])
})
