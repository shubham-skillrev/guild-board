import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isPace, PACE_GAP_MS, PACE_WINDOW_MS, paceAllowed, paceGauge, paceLevel, paceLine, paceSignals, samplePace } from './pace.ts'

const NOW = Date.parse('2026-12-11T05:30:00.000Z')
const ago = (ms: number) => new Date(NOW - ms).toISOString()

test('only the two paces', () => {
  assert.equal(isPace('fast'), true)
  assert.equal(isPace('lost'), true)
  for (const v of ['slow', '', null, 1, 'FAST']) assert.equal(isPace(v), false)
})

test('paceAllowed: one tap per gap', () => {
  assert.equal(paceAllowed(0, NOW), true)
  assert.equal(paceAllowed(NOW - PACE_GAP_MS + 1, NOW), false)
  assert.equal(paceAllowed(NOW - PACE_GAP_MS, NOW), true)
})

test('paceSignals keeps only real signals', () => {
  const rows = [
    { pace: 'fast', pace_at: ago(1000) },
    { pace: 'lost', pace_at: null },
    { pace: null, pace_at: ago(1000) },
    { pace: 'meh', pace_at: ago(1000) },
    { pace: 'lost', pace_at: 'not a date' },
    { fire: 3 },
  ]
  assert.deepEqual(paceSignals(rows), [{ pace: 'fast', at: ago(1000) }])
  assert.deepEqual(paceSignals(null), [])
})

test('paceGauge counts people inside the window, fading', () => {
  const g = paceGauge(
    [
      { pace: 'fast', at: ago(0) },
      { pace: 'fast', at: ago(PACE_WINDOW_MS / 2) },
      { pace: 'fast', at: ago(PACE_WINDOW_MS) }, // just out
      { pace: 'lost', at: ago(PACE_WINDOW_MS * 2) },
    ],
    NOW,
  )
  assert.equal(g.fast.people, 2)
  assert.equal(g.fast.weight, 1.5)
  assert.equal(g.lost.people, 0)
  assert.equal(g.lost.weight, 0)
})

test('paceGauge: a signal from a clock slightly ahead counts as fresh', () => {
  const g = paceGauge([{ pace: 'lost', at: new Date(NOW + 2000).toISOString() }], NOW)
  assert.deepEqual(g.lost, { people: 1, weight: 1 })
})

test('paceGauge on nothing is all quiet', () => {
  assert.deepEqual(paceGauge(undefined, NOW), { fast: { people: 0, weight: 0 }, lost: { people: 0, weight: 0 } })
})

test('paceLevel: zero when nobody, a visible floor, never over 1', () => {
  assert.equal(paceLevel({ people: 0, weight: 0 }, 20), 0)
  assert.equal(paceLevel({ people: 1, weight: 0.1 }, 40), 0.2)
  assert.equal(paceLevel({ people: 10, weight: 10 }, 20), 0.5)
  assert.equal(paceLevel({ people: 3, weight: 3 }, 0), 1)
})

test('paceLine reads naturally', () => {
  assert.equal(paceLine('fast', 1), '1 says too fast')
  assert.equal(paceLine('fast', 3), '3 say too fast')
  assert.equal(paceLine('lost', 1), '1 is lost')
  assert.equal(paceLine('lost', 2), '2 are lost')
})

test('samplePace sits inside the window', () => {
  const g = paceGauge(samplePace(NOW), NOW)
  assert.equal(g.fast.people, 3)
  assert.equal(g.lost.people, 1)
})
