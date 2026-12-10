import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanAgenda, monthTask, publicSegments } from '../meeting.ts'

const TASK = { title: 'Build a tiny agent: one loop, one tool, under 100 lines', why: 'One loop, one tool: the whole idea, in your own hands.', url: 'https://example.com/agent' }
const slide = (id: string, extra: Record<string, unknown> = {}) => ({ id, kind: 'radar', slide: 'content', section: 'AI', title: id, detail: '', minutes: 0, ...extra })

test('cleanAgenda keeps a valid task, tidied, on its own slide', () => {
  const [a, b] = cleanAgenda([slide('a'), slide('b', { task: { ...TASK, title: `  ${TASK.title}\n` } })])
  assert.equal(a.task, undefined)
  assert.deepEqual(b.task, TASK)
  // Phones get it with the slide.
  assert.deepEqual(publicSegments(cleanAgenda([slide('b', { task: TASK })]))[0].task, TASK)
})

test('a task that does not fit is dropped, never cut', () => {
  const bad = [
    { ...TASK, title: 'x'.repeat(81) },
    { ...TASK, why: 'y'.repeat(141) },
    { ...TASK, url: 'javascript:alert(1)' },
    { ...TASK, url: 'ftp://example.com/x' },
    { ...TASK, why: '' },
    { title: TASK.title, url: TASK.url },
    'Build a tiny agent',
    [TASK],
    null,
  ]
  for (const task of bad) assert.equal(cleanAgenda([slide('a', { task })])[0].task, undefined, JSON.stringify(task))
  // At the limits it stays.
  assert.ok(cleanAgenda([slide('a', { task: { ...TASK, title: 'x'.repeat(80), why: 'y'.repeat(140), url: 'http://example.com' } })])[0].task)
})

test('phones pin the task from its own slide on, not before', () => {
  const agenda = cleanAgenda([slide('intro'), slide('concept'), slide('task', { task: TASK }), slide('quiz'), slide('wrap')])
  assert.equal(monthTask(agenda, 'intro'), null)
  assert.equal(monthTask(agenda, 'concept'), null)
  assert.deepEqual(monthTask(agenda, 'task'), TASK)
  assert.deepEqual(monthTask(agenda, 'quiz'), TASK)
  assert.deepEqual(monthTask(agenda, 'wrap'), TASK)
  // Not on screen yet, or no such slide: nothing.
  assert.equal(monthTask(agenda, undefined), null)
  assert.equal(monthTask(agenda, 'gone'), null)
  assert.equal(monthTask([], 'task'), null)
  assert.equal(monthTask(undefined, 'task'), null)
})

test('the goodbye: the month’s task whatever the slide, or none', () => {
  assert.deepEqual(monthTask(cleanAgenda([slide('a'), slide('t', { task: TASK }), slide('z')]), null), TASK)
  assert.equal(monthTask(cleanAgenda([slide('a'), slide('z')]), null), null)
})

test('a later task replaces an earlier one from its slide on', () => {
  const second = { ...TASK, title: 'Write one test for it' }
  const agenda = cleanAgenda([slide('t1', { task: TASK }), slide('mid'), slide('t2', { task: second }), slide('end')])
  assert.deepEqual(monthTask(agenda, 'mid'), TASK)
  assert.deepEqual(monthTask(agenda, 'end'), second)
})
