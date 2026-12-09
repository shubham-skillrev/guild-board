import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LIMITS } from '../meeting.ts'
import { notesDraft, prepFromDraft, withPrep } from './notesEdit.ts'

test('notesDraft: the form from a prep, or empty', () => {
  assert.deepEqual(notesDraft({ opener: 'Hi all', points: ['one', 'two'] }), { say: 'Hi all', points: 'one\ntwo' })
  assert.deepEqual(notesDraft(null), { say: '', points: '' })
})

test('prepFromDraft: one point per line, blanks dropped, three at most, marked as the admin’s', () => {
  const p = prepFromDraft({ say: '  Morning  ', points: 'a\n\n  b  \nc\nd' }, '2026-12-11T05:30:00.000Z')
  assert.equal(p.opener, 'Morning')
  assert.deepEqual(p.points, ['a', 'b', 'c'])
  assert.equal(p.points.length, LIMITS.points)
  assert.equal(p.by, 'admin')
  assert.equal(p.at, '2026-12-11T05:30:00.000Z')
})

test('prepFromDraft: emptied stays an (empty) admin prep, so Kers leaves it alone', () => {
  const p = prepFromDraft({ say: ' ', points: '\n' }, null)
  assert.deepEqual(p, { opener: '', points: [], by: 'admin', at: null })
})

test('prepFromDraft cuts long text to the limits', () => {
  const p = prepFromDraft({ say: 'x'.repeat(LIMITS.opener + 50), points: 'y'.repeat(LIMITS.point + 50) }, null)
  assert.equal(p.opener.length, LIMITS.opener)
  assert.equal(p.points[0].length, LIMITS.point)
})

test('withPrep replaces one slide’s prep only', () => {
  type Slide = { id: string; title: string; prep: { opener: string; points: string[] } | null }
  const agenda: Slide[] = [{ id: 'a', title: 'A', prep: null }, { id: 'b', title: 'B', prep: { opener: 'old', points: [] } }]
  const next = withPrep(agenda, 'b', { opener: 'new', points: ['x'] })!
  assert.deepEqual(next[0], agenda[0])
  assert.deepEqual(next[1], { id: 'b', title: 'B', prep: { opener: 'new', points: ['x'] } })
  assert.equal(withPrep(agenda, 'zzz', null), null)
})
