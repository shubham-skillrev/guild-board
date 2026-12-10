import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildOf, buildSteps, clampStep, cueShown, revealed, stepBack, stepNext, storedStep, withBuild } from './builds.ts'
import { cleanAgenda, type Card, type Segment } from '../meeting.ts'

const post = (postId: string): Card => ({ kind: 'post', postId })
const news = (title: string): Card => ({ kind: 'news', title, url: 'https://example.com', source: 'x' }) as Card
const note = (title: string): Card => ({ kind: 'note', title })
const side = (label: string): Card => ({ kind: 'side', label, text: 'because' })

const content = (cards: Card[]): Pick<Segment, 'slide' | 'cards' | 'topicIds'> => ({ slide: 'content', cards })

test('a content slide: its cards, then its sides, then its questions, one piece each', () => {
  const pieces = buildSteps(content([note('Look up: X'), post('p1'), side('Yes'), news('N'), note('Why?')]))
  assert.deepEqual(pieces, [
    { kind: 'card', index: 0 },
    { kind: 'card', index: 1 },
    { kind: 'side', index: 0 },
    { kind: 'note', index: 0 },
    { kind: 'note', index: 1 },
  ])
})

test('nothing to build: no cards, or any other kind of slide', () => {
  assert.deepEqual(buildSteps(content([])), [])
  assert.deepEqual(buildSteps({ slide: 'content' }), [])
  // One piece appears whole.
  assert.deepEqual(buildSteps(content([note('a')])), [])
  assert.deepEqual(buildSteps(content([post('p')])), [])
  for (const slide of ['title', 'activity', 'results', 'standings', 'podium', 'meme', 'text'] as const) {
    assert.deepEqual(buildSteps({ slide, cards: [note('a'), post('p')] }), [], slide)
  }
  // An old segment with an activity is an activity slide.
  assert.deepEqual(buildSteps({ cards: [note('a')] }, { hasActivity: true }), [])
  assert.equal(buildSteps(null).length, 0)
})

test('a post that is gone is no piece (the screen does not draw it)', () => {
  const seg = content([post('gone'), post('here'), note('q')])
  assert.equal(buildSteps(seg).length, 3)
  assert.equal(buildSteps(seg, { hasPost: id => id === 'here' }).length, 2)
  // Down to one piece: no build.
  assert.deepEqual(buildSteps(content([post('gone'), note('q')]), { hasPost: () => false }), [])
})

test('cueShown: a questions-only slide holds the cue until the first question', () => {
  const questions = buildSteps(content([note('a'), note('b')]))
  assert.equal(cueShown(questions, 0), false)
  assert.equal(cueShown(questions, 1), true)
  assert.equal(cueShown(questions, undefined), true)
  const withCard = buildSteps(content([post('p'), note('a')]))
  assert.equal(cueShown(withCard, 0), true)
  assert.equal(cueShown([], 0), true)
})

test('an old segment: its topicIds are its cards', () => {
  assert.deepEqual(buildSteps({ topicIds: ['a', 'b'] }), [{ kind: 'card', index: 0 }, { kind: 'card', index: 1 }])
})

test('revealed: how many of each group are in at a step', () => {
  const pieces = buildSteps(content([post('p'), side('A'), side('B'), note('q')]))
  assert.deepEqual(revealed(pieces, 0), { cards: 0, sides: 0, notes: 0 })
  assert.deepEqual(revealed(pieces, 2), { cards: 1, sides: 1, notes: 0 })
  assert.deepEqual(revealed(pieces, 4), { cards: 1, sides: 2, notes: 1 })
  assert.deepEqual(revealed(pieces, 99), { cards: 1, sides: 2, notes: 1 })
  assert.deepEqual(revealed(pieces, undefined), { cards: 1, sides: 2, notes: 1 })
  assert.equal(clampStep(-3, 4), 0)
  assert.equal(clampStep(NaN, 4), 0)
})

// Slides of 0, 2 and 3 pieces.
const totals = [0, 2, 3]
const total = (i: number) => totals[i] ?? 0

test('→ shows the next piece, then moves on at step 0; the end stays', () => {
  assert.deepEqual(stepNext({ idx: 0, step: 0 }, 3, total), { idx: 1, step: 0 })
  assert.deepEqual(stepNext({ idx: 1, step: 0 }, 3, total), { idx: 1, step: 1 })
  assert.deepEqual(stepNext({ idx: 1, step: 1 }, 3, total), { idx: 1, step: 2 })
  assert.deepEqual(stepNext({ idx: 1, step: 2 }, 3, total), { idx: 2, step: 0 })
  assert.deepEqual(stepNext({ idx: 2, step: 3 }, 3, total), { idx: 2, step: 3 })
  // The last slide still builds before it stops.
  assert.deepEqual(stepNext({ idx: 2, step: 2 }, 3, total), { idx: 2, step: 3 })
})

test('← takes a piece back, then goes to the slide before fully built; the start stays', () => {
  assert.deepEqual(stepBack({ idx: 2, step: 2 }, total), { idx: 2, step: 1 })
  assert.deepEqual(stepBack({ idx: 2, step: 0 }, total), { idx: 1, step: 2 })
  assert.deepEqual(stepBack({ idx: 1, step: 0 }, total), { idx: 0, step: 0 })
  assert.deepEqual(stepBack({ idx: 0, step: 0 }, total), { idx: 0, step: 0 })
  // A step past the slide's pieces (the agenda changed) comes back inside them.
  assert.deepEqual(stepBack({ idx: 1, step: 9 }, total), { idx: 1, step: 1 })
})

test('→ then ← walks a slide forward and back to where it was', () => {
  let at = { idx: 0, step: 0 }
  const path: string[] = []
  for (let i = 0; i < 6; i++) { at = stepNext(at, 3, total); path.push(`${at.idx}.${at.step}`) }
  assert.deepEqual(path, ['1.0', '1.1', '1.2', '2.0', '2.1', '2.2'])
  for (let i = 0; i < 6; i++) { at = stepBack(at, total); path.push(`${at.idx}.${at.step}`) }
  assert.deepEqual(path.slice(6), ['2.1', '2.0', '1.2', '1.1', '1.0', '0.0'])
})

test('the stored build: on the first slide only, for its own slide only, and it survives cleanAgenda', () => {
  const agenda = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] as Segment[]
  const built = withBuild(agenda, { segment: 'b', step: 2 })
  assert.deepEqual(buildOf(built), { segment: 'b', step: 2 })
  assert.equal(built[1].build, undefined)
  assert.equal(storedStep(built, 'b'), 2)
  // Another slide arrives at step 0.
  assert.equal(storedStep(built, 'a'), 0)
  assert.equal(storedStep([], 'b'), 0)
  // A new build replaces the old one.
  assert.deepEqual(buildOf(withBuild(built, { segment: 'a', step: 1 })), { segment: 'a', step: 1 })
  assert.equal(buildOf([{ build: { segment: 'a', step: -1 } }]), null)
  assert.equal(buildOf([{ build: { segment: '', step: 1 } }]), null)
  assert.deepEqual(cleanAgenda(built)[0].build, { segment: 'b', step: 2 })
  assert.equal(cleanAgenda([{ id: 'x', title: 'X' }, { id: 'y', title: 'Y', build: { segment: 'y', step: 1 } }])[1].build, undefined)
})
