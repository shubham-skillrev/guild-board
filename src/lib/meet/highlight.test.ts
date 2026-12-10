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

test('pseudocode: only keywords and numbers, never inside comments or plain English', async () => {
  const { highlightCode, highlightPseudo, pseudoIsCode } = await import('./highlight.ts')
  const k = (code: string) => highlightPseudo(code).filter(t => t.kind !== 'plain').map(t => `${t.kind}:${t.text}`)
  const code = '# Many workers call take()\nfunction take(queue)\n    if queue is empty and not done\n        wait()\n    for each item in queue\n        total = total + 2 * item   // 200 for now\n    return "if" or x1'
  assert.equal(highlightPseudo(code).map(t => t.text).join(''), code)
  assert.deepEqual(k(code), [
    'com:# Many workers call take()',
    'kw:function',
    'kw:if', 'kw:and', 'kw:not',
    'kw:for each',
    'num:2', 'com:// 200 for now',
    'kw:return', 'kw:or',
  ])
  // The order round's steps are sentences: nothing coloured.
  for (const s of ['DNS: look up the IP for example.com', 'Server: reply 200 with the HTML', 'TCP: SYN, SYN-ACK, ACK', 'HTTP: send GET /', 'Browser: parse the HTML, then paint']) {
    assert.equal(pseudoIsCode(s), false, s)
    assert.deepEqual(k(s), [], s)
  }
  for (const s of ['tokens = min(capacity, tokens + 1)', 'if tokens >= 1', 'repeat until done', 'count = count - 1', 'b.tokens = b.tokens - 1', 'x: y = 2']) assert.equal(pseudoIsCode(s), true, s)
  // "for" alone (not "for each"), words that start with a keyword, and numbers in names stay plain.
  assert.deepEqual(k('x = format(for2, iffy, order, b.not, item3)'), [])
  assert.deepEqual(k('b.tokens = min(b.capacity, 10.5)'), ['num:10.5'])
  // The house style (docs/pseudocode.md): `--` comments, and words like from/in/to stay plain.
  const bug = '-- put appends an item, then notifies one waiter on lock\nfunction take(queue, lock)\n  acquire lock\n  if queue is empty\n    wait on lock\n  item = remove first from queue\n  release lock\n  return item'
  assert.deepEqual(k(bug), ['com:-- put appends an item, then notifies one waiter on lock', 'kw:function', 'kw:if', 'kw:return'])
  const speed = '-- Google, 55 and Deloitte: 30M+ mobile sessions\nfor each page in the site\n  load time = load time - 0.1 s\nretail conversions = retail conversions + ?'
  assert.deepEqual(k(speed), ['com:-- Google, 55 and Deloitte: 30M+ mobile sessions', 'kw:for each', 'num:0.1'])
  const agent = '> fix the failing payments test\nagent:   read file ".env"\nharness: DB_PASSWORD=…  (12 more lines)\nagent:   run the tests'
  assert.deepEqual(k(agent), [])
  assert.deepEqual(k('SYN-ACK -- a--b stays'), ['com:-- a--b stays'])
  // Shell sessions keep their own colours; everything else is pseudocode.
  assert.equal(highlightCode('$ git oops').find(t => t.kind === 'cmd')?.text, 'git')
  assert.deepEqual(highlightCode('if x >= 1 and y != 2').filter(t => t.kind !== 'plain').map(t => t.text), ['if', '1', 'and', '2'])
})
