import { fnName, judge, timedOut, type BossProblem, type CaseResult } from './boss.ts'
import { PY_LOAD_MS, PY_WORKER_SOURCE, PYODIDE_URL, type PyStatus } from './bossPy.ts'
import { ask, type BossRun } from './bossRunner.ts'

/**
 * Runs the Boss Round's tests in Python (lib/meet/bossPy.ts), in the
 * attendee's own browser. Browser only.
 *
 * One Pyodide worker per page, loaded on demand (loadPython: when someone
 * picks Python) and kept, so a second run starts at once. Loading has
 * PY_LOAD_MS; past that, or if the CDN can't be reached, it fails plainly
 * (pyState 'failed') and the phone offers JavaScript. Each test has the
 * JavaScript runner's timeout (ask): a test that hangs gets its worker
 * terminate()d, is marked timed out, and the next test waits for a fresh
 * worker (Pyodide again, from the browser's cache).
 */

export type PyState =
  | { status: 'idle' }
  /** 0: fetching Pyodide's loader; 1: the runtime is downloading and starting. */
  | { status: 'loading'; step: 0 | 1 }
  | { status: 'ready' }
  | { status: 'failed'; why: string }

export const PY_FAILED = {
  blocked: 'Python couldn’t load here (offline, or the download is blocked).',
  slow: `Python didn’t load within ${PY_LOAD_MS / 1000} s.`,
} as const

let state: PyState = { status: 'idle' }
const listeners = new Set<() => void>()
let worker: Worker | null = null
let booting: Promise<Worker> | null = null
let url: string | null = null

function set(next: PyState) {
  state = next
  for (const f of listeners) f()
}

/** Where Python is (for useSyncExternalStore). */
export const pyState = (): PyState => state
export function onPyState(f: () => void): () => void {
  listeners.add(f)
  return () => listeners.delete(f)
}

/** The ready worker, loading Pyodide first if it isn't (once: callers share the load). Rejects with a PY_FAILED line. */
export function loadPython(loadMs = PY_LOAD_MS, indexURL = PYODIDE_URL): Promise<Worker> {
  if (worker) return Promise.resolve(worker)
  if (booting) return booting
  const boot = new Promise<Worker>((resolve, reject) => {
    let w: Worker | null = null
    const fail = (why: keyof typeof PY_FAILED) => {
      clearTimeout(timer)
      if (w) {
        w.onmessage = null
        w.onerror = null
        w.terminate()
      }
      booting = null
      set({ status: 'failed', why: PY_FAILED[why] })
      reject(new Error(PY_FAILED[why]))
    }
    set({ status: 'loading', step: 0 })
    const timer = setTimeout(() => fail('slow'), loadMs)
    try {
      url ??= URL.createObjectURL(new Blob([PY_WORKER_SOURCE], { type: 'text/javascript' }))
      w = new Worker(url)
    } catch {
      fail('blocked')
      return
    }
    const me = w
    me.onmessage = (e: MessageEvent<PyStatus>) => {
      const d = e.data
      if (d?.kind === 'progress') set({ status: 'loading', step: 1 })
      else if (d?.kind === 'ready') {
        clearTimeout(timer)
        me.onmessage = null
        me.onerror = null
        worker = me
        booting = null
        set({ status: 'ready' })
        resolve(me)
      } else if (d?.kind === 'load-failed') fail('blocked')
    }
    me.onerror = e => {
      e.preventDefault?.()
      fail('blocked')
    }
    me.postMessage({ boot: indexURL })
  })
  booting = boot
  return boot
}

/** Drop the worker (a test hung it, or Pyodide broke): the next test loads a fresh one. */
function kill() {
  worker?.terminate()
  worker = null
  set({ status: 'idle' })
}

/** Run every test in Python. Like runBoss: a syntax error or a missing function (or Python not loading) fails the run at once. */
export async function runPython(code: string, problem: BossProblem, onCase?: (i: number, r: CaseResult) => void): Promise<BossRun> {
  const fn = fnName(problem, 'py')
  const results: CaseResult[] = []
  const none = () => problem.cases.map(() => ({ ok: false }))
  for (let i = 0; i < problem.cases.length; i++) {
    const c = problem.cases[i]
    let w: Worker
    try {
      w = await loadPython()
    } catch (err) {
      return { results: none(), fatal: err instanceof Error ? err.message : PY_FAILED.blocked }
    }
    const reply = await ask(w, { code, fn, args: c.args })
    if (reply === 'timeout') {
      kill()
      results.push(timedOut())
    } else if (reply.kind === 'syntax' || reply.kind === 'missing') {
      return { results: none(), fatal: reply.kind === 'missing' ? `No function called ${fn}.` : reply.error }
    } else {
      // A crashed runtime answers every later call with the same error: start a fresh one.
      if (reply.kind === 'threw' && /fatal|isn’t ready/i.test(reply.error)) kill()
      results.push(judge(c, reply, 'py'))
    }
    onCase?.(i, results[i])
  }
  return { results, fatal: null }
}

/** For the tests: forget the worker and the state. */
export function resetPython() {
  worker?.terminate()
  worker = null
  booting = null
  url = null
  set({ status: 'idle' })
}
