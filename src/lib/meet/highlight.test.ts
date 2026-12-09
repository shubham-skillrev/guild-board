import { test } from 'node:test'
import assert from 'node:assert/strict'
import { highlight, isShell, longestLine, looksLikeCode } from './highlight.ts'

const join = (code: string) => highlight(code).map(t => t.text).join('')
const kinds = (code: string) => highlight(code).filter(t => t.kind !== 'plain' && t.kind !== 'punct').map(t => `${t.kind}:${t.text}`)

test('tokens join back to the code exactly', () => {
  for (const code of [
    "const a = [1, 2, 3]\nconst b = a\nb.push(4)\nconsole.log(a.length)",
    "$ git config --global alias.oops 'reset --soft HEAD~1'\n$ git oops",
    'const s = `x ${y}` // done\n/* block */ let n = 0x1f',
    "'unterminated",
  ]) assert.equal(join(code), code)
})

test('js tokens', () => {
  assert.deepEqual(kinds('const b = a\nb.push(4)\nconsole.log(a.length) // hi'), [
    'kw:const', 'fn:push', 'num:4', 'fn:log', 'prop:length', 'com:// hi',
  ])
  assert.deepEqual(kinds("[10, 9, 1].sort() === 'x' && true"), ['num:10', 'num:9', 'num:1', 'fn:sort', "str:'x'", 'lit:true'])
})

test('shell tokens', () => {
  assert.ok(isShell('$ git oops'))
  assert.ok(!isShell('const a = 1'))
  assert.deepEqual(kinds("$ git config --global alias.oops 'reset --soft HEAD~1'\n$ git oops"), [
    'prompt:$ ', 'cmd:git', 'flag:--global', "str:'reset --soft HEAD~1'", 'prompt:$ ', 'cmd:git',
  ])
})

test('longestLine', () => {
  assert.equal(longestLine('ab\nabcd\n\tx'), 4)
})

test('looksLikeCode', () => {
  for (const s of ['4', 'undefined', 'TypeError', '[1, 9, 10]', "'10,9,1'", 'a.length', 'NaN']) assert.ok(looksLikeCode(s), s)
  for (const s of ['Commit and changes gone', 'Commit undone, changes staged', 'Git apologised', 'Yes, freely']) assert.ok(!looksLikeCode(s), s)
})
