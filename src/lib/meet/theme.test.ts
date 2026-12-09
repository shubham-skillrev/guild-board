import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MEET_THEME, isMeetTheme, lookOf, meetThemeProps, withLook } from './theme.ts'

test('the look: arcade by default, read from any slide, stored on the first', () => {
  assert.equal(MEET_THEME, 'arcade')
  assert.equal(lookOf([]), 'arcade')
  assert.equal(lookOf(null), 'arcade')
  assert.equal(lookOf([{ look: 'neon' }]), 'arcade')
  assert.equal(lookOf([{}, { look: 'classic' }]), 'classic')
  const agenda = [{ id: 'a' }, { id: 'b', look: 'classic' as const }]
  const next = withLook(agenda, 'arcade')
  assert.deepEqual(next, [{ id: 'a', look: 'arcade' }, { id: 'b' }])
  assert.equal(lookOf(withLook(next, 'classic')), 'classic')
  assert.ok(isMeetTheme('classic') && !isMeetTheme(undefined))
})

test('arcade is one dark design: its root carries the dark tokens', () => {
  assert.deepEqual(meetThemeProps('arcade'), { 'data-meet-theme': 'arcade', className: 'meet-theme dark' })
  assert.deepEqual(meetThemeProps('classic'), { 'data-meet-theme': 'classic', className: 'meet-theme' })
  assert.equal(meetThemeProps(null)['data-meet-theme'], 'arcade')
})
