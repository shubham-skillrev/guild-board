import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { BOSS_PROBLEMS, BOSS_TEST_MS, fnName, judge, summarise, type BossProblem, type WorkerAsk, type WorkerReply } from './boss.ts'
import { PY_SOURCE, PY_WORKER_SOURCE, PYODIDE_URL, PYODIDE_VERSION } from './bossPy.ts'
import { loadPython, pyState, PY_FAILED, resetPython, runPython } from './bossPyRunner.ts'

/**
 * The Python side of the Boss Round, run by this machine's python3 (Pyodide
 * itself only runs in a browser: the Playwright walk covers that). PY_SOURCE
 * is the exact code the Pyodide worker runs; the driver below stands in for
 * the worker's few lines of JavaScript: arguments go in as JSON, the reply
 * comes out as JSON and is JSON.parse()d, as there.
 */
const hasPython = spawnSync('python3', ['--version']).status === 0
const skip = hasPython ? false : 'python3 is not installed'

const DRIVER = `${PY_SOURCE}
import sys
for line in sys.stdin:
    d = json.loads(line)
    print(_gb_run(d['code'], d['fn'], d['args']), flush=True)
`
const line = (a: WorkerAsk) => JSON.stringify({ code: a.code, fn: a.fn, args: JSON.stringify(a.args) })

/** Many tests in one python3: a reply per ask, in order. */
function runPy(asks: WorkerAsk[]): WorkerReply[] {
  const r = spawnSync('python3', ['-I', '-c', DRIVER], { input: asks.map(line).join('\n') + '\n', encoding: 'utf8', timeout: 30_000 })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim().split('\n').map(l => JSON.parse(l) as WorkerReply)
}

function runAllPy(p: BossProblem, code: string) {
  const replies = runPy(p.cases.map(c => ({ code, fn: fnName(p, 'py'), args: c.args })))
  return summarise(p.cases.map((c, i) => judge(c, replies[i], 'py')), p.cases.length)
}

const REFERENCE: Record<string, string> = {
  sum_evens: 'def sum_evens(nums):\n    return sum(n for n in nums if n % 2 == 0)\n',
  reverse_words: "def reverse_words(s):\n    return ' '.join(w[::-1] for w in s.split(' '))\n",
  is_palindrome: "def is_palindrome(s):\n    t = s.lower().replace(' ', '')\n    return t == t[::-1]\n",
  is_balanced: [
    'def is_balanced(s):',
    "    pairs = {')': '(', ']': '[', '}': '{'}",
    '    stack = []',
    '    for c in s:',
    '        if c in pairs:',
    '            if not stack or stack.pop() != pairs[c]:',
    '                return False',
    '        else:',
    '            stack.append(c)',
    '    return not stack',
  ].join('\n'),
}

const WRONG: Record<string, string[]> = {
  sum_evens: [
    'def sum_evens(nums):\n    return sum(nums)',
    'def sum_evens(nums):\n    return sum(n for n in nums if n > 0 and n % 2 == 0)',
  ],
  reverse_words: ['def reverse_words(s):\n    return s[::-1]'],
  is_palindrome: ['def is_palindrome(s):\n    return s == s[::-1]'],
  is_balanced: [
    // One counter: ignores the kind.
    "def is_balanced(s):\n    d = 0\n    for c in s:\n        d += 1 if c in '([{' else -1\n        if d < 0:\n            return False\n    return d == 0",
    // Right answers as 1 and 0: not True and False.
    "def is_balanced(s):\n    while '()' in s or '[]' in s or '{}' in s:\n        s = s.replace('()', '').replace('[]', '').replace('{}', '')\n    return 1 if s == '' else 0",
  ],
}

test('python: reference solutions pass every test of every problem', { skip }, () => {
  for (const p of BOSS_PROBLEMS) assert.deepEqual(runAllPy(p, REFERENCE[fnName(p, 'py')]), { passed: true, tests: p.cases.length, of: p.cases.length }, p.fn)
})

test('python: wrong solutions fail, and the starter fails without crashing', { skip }, () => {
  for (const p of BOSS_PROBLEMS) {
    for (const code of WRONG[fnName(p, 'py')]) assert.equal(runAllPy(p, code).passed, false, code)
    assert.deepEqual(runPy([{ code: p.starter.py, fn: fnName(p, 'py'), args: p.cases[0].args }])[0], { kind: 'value', value: null })
    assert.equal(runAllPy(p, p.starter.py).passed, false)
  }
})

test('python: values cross both ways as JavaScript sees them', { skip }, () => {
  const [types, back, set, nan] = runPy([
    { code: 'def f(*a):\n    return [type(x).__name__ for x in a] + [a[1][1]["k"]]', fn: 'f', args: [true, [1, { k: null }], 'é', 2.5, -3] },
    { code: 'def f():\n    return [True, False, None, {"a": (1, 2)}, 1.0, "x"]', fn: 'f', args: [] },
    { code: 'def f():\n    return {1, 2}', fn: 'f', args: [] },
    { code: 'def f():\n    return float("nan")', fn: 'f', args: [] },
  ])
  assert.deepEqual(types, { kind: 'value', value: ['bool', 'list', 'str', 'float', 'int', null] })
  assert.deepEqual(back, { kind: 'value', value: [true, false, null, { a: [1, 2] }, 1, 'x'] })
  assert.deepEqual(set, { kind: 'unclonable', shown: '{1, 2}' })
  assert.deepEqual(nan, { kind: 'unclonable', shown: 'nan' })
})

test('python: syntax errors, missing functions and raised errors come back as the JavaScript worker says them', { skip }, () => {
  const [syntax, indent, missing, threw, top] = runPy([
    { code: 'def is_balanced(s)\n    return True', fn: 'is_balanced', args: [''] },
    { code: 'def is_balanced(s):\nreturn True', fn: 'is_balanced', args: [''] },
    { code: 'def isBalanced(s):\n    return True', fn: 'is_balanced', args: [''] },
    { code: 'def is_balanced(s):\n    x = 1\n    return x / 0', fn: 'is_balanced', args: [''] },
    { code: 'import nope\ndef is_balanced(s):\n    return True', fn: 'is_balanced', args: [''] },
  ])
  assert.equal(syntax.kind, 'syntax')
  assert.match((syntax as { error: string }).error, /^SyntaxError: .+ \(line 1\)$/)
  assert.equal(indent.kind, 'syntax')
  assert.match((indent as { error: string }).error, /^IndentationError: .+ \(line 2\)$/)
  assert.deepEqual(missing, { kind: 'missing' })
  assert.deepEqual(threw, { kind: 'threw', error: 'ZeroDivisionError: division by zero (line 3)' })
  assert.equal(top.kind, 'threw')
  assert.match((top as { error: string }).error, /^ModuleNotFoundError: .*nope.* \(line 1\)$/)
})

test('python: the worker source is plain, and the version is pinned in one place', () => {
  assert.match(PYODIDE_VERSION, /^\d+\.\d+\.\d+$/)
  assert.equal(PYODIDE_URL, `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`)
  assert.ok(PY_WORKER_SOURCE.includes(JSON.stringify(PY_SOURCE)))
  assert.doesNotThrow(() => new Function(PY_WORKER_SOURCE))
})

// ─── The runner, with a stand-in worker ───────────────────────────────────

/**
 * A Pyodide worker for Node: boots as told (`mode`), then runs each test in
 * a real python3 process, so a hang really hangs and terminate() really kills.
 */
let mode: 'ok' | 'fail' | 'hang' = 'ok'
let started = 0
let killed = 0
class FakePyWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null
  onerror: ((e: { message: string; preventDefault(): void }) => void) | null = null
  onmessageerror: (() => void) | null = null
  #py: ChildProcessWithoutNullStreams | null = null
  #buf = ''
  constructor() { started++ }
  postMessage(d: { boot?: string } & WorkerAsk) {
    if (d.boot) {
      if (mode === 'hang') return
      if (mode === 'fail') { setTimeout(() => this.onmessage?.({ data: { kind: 'load-failed', error: 'NetworkError' } }), 5); return }
      this.#py = spawn('python3', ['-I', '-c', DRIVER])
      this.#py.stdout.on('data', (b: Buffer) => {
        this.#buf += b.toString()
        let at
        while ((at = this.#buf.indexOf('\n')) >= 0) {
          const out = this.#buf.slice(0, at)
          this.#buf = this.#buf.slice(at + 1)
          this.onmessage?.({ data: JSON.parse(out) })
        }
      })
      setTimeout(() => this.onmessage?.({ data: { kind: 'progress', step: 1 } }), 5)
      setTimeout(() => this.onmessage?.({ data: { kind: 'ready' } }), 10)
      return
    }
    this.#py!.stdin.write(line(d) + '\n')
  }
  terminate() { killed++; this.#py?.kill('SIGKILL') }
}
;(globalThis as { Worker?: unknown }).Worker = FakePyWorker

const balanced = BOSS_PROBLEMS[3]
const fresh = () => { resetPython(); started = 0; killed = 0; mode = 'ok' }

test('python runner: loads once, passes a right answer, and keeps the worker for the next run', { skip }, async () => {
  fresh()
  const seen: string[] = []
  const r = await runPython(REFERENCE.is_balanced, balanced, (i, x) => seen.push(`${i}:${x.ok}`))
  assert.equal(r.fatal, null)
  assert.deepEqual(summarise(r.results, balanced.cases.length), { passed: true, tests: 8, of: 8 })
  assert.equal(seen.length, 8)
  assert.equal(pyState().status, 'ready')
  const again = await runPython(WRONG.is_balanced[0], balanced)
  assert.equal(summarise(again.results, 8).passed, false)
  assert.equal(started, 1, 'one Pyodide for both runs')
  resetPython()
})

test('python runner: a hang times out, and a fresh worker runs the rest', { skip }, async () => {
  fresh()
  // Hangs on the empty string (test 3 of 8) only.
  const code = REFERENCE.is_balanced.replace('    pairs =', "    while s == '':\n        pass\n    pairs =")
  const t0 = Date.now()
  const r = await runPython(code, balanced)
  assert.equal(r.fatal, null)
  assert.deepEqual(r.results.map(x => x.ok), [true, true, false, true, true, true, true, true])
  assert.equal(r.results[2].timedOut, true)
  assert.equal(started, 2, 'a fresh worker after the timeout')
  assert.ok(killed >= 1)
  assert.ok(Date.now() - t0 >= BOSS_TEST_MS)
  resetPython()
})

test('python runner: a syntax error fails at once; a missing function is named in Python', { skip }, async () => {
  fresh()
  const syntax = await runPython('def is_balanced(s)\n    return True', balanced)
  assert.match(syntax.fatal ?? '', /^SyntaxError/)
  assert.ok(syntax.results.every(x => !x.ok))
  const missing = await runPython('def isBalanced(s):\n    return True', balanced)
  assert.equal(missing.fatal, 'No function called is_balanced.')
  resetPython()
})

test('python runner: blocked or slow, it fails plainly and the next try loads again', async () => {
  fresh()
  mode = 'fail'
  const blocked = await runPython(REFERENCE.is_balanced, balanced)
  assert.equal(blocked.fatal, PY_FAILED.blocked)
  assert.deepEqual(pyState(), { status: 'failed', why: PY_FAILED.blocked })
  mode = 'hang'
  killed = 0
  const t0 = Date.now()
  await assert.rejects(loadPython(200), { message: PY_FAILED.slow })
  assert.ok(Date.now() - t0 < 1000)
  assert.equal(pyState().status, 'failed')
  assert.equal(killed, 1, 'the slow worker is killed')
  resetPython()
})
