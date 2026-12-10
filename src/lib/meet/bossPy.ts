/**
 * The Boss Round's Python (lib/meet/boss.ts): Pyodide, CPython compiled to
 * WebAssembly, run in a Web Worker on the attendee's own device, the same
 * way as the JavaScript worker. Loaded only when someone picks Python, from
 * the official jsDelivr CDN, once per page (lib/meet/bossPyRunner.ts keeps
 * the worker, so later runs don't load it again).
 *
 * Values cross as JSON both ways, so a Python result compares exactly like
 * a JavaScript one (judge/deepEqual): the test's arguments go in through
 * json.loads (arrays become lists, objects dicts, true True, null None) and
 * the result comes out through json.dumps (True → true, None → null, tuples
 * → arrays). A result JSON can't carry (a set, a function, NaN) is
 * 'unclonable', shown by its repr. Replies use the JavaScript worker's
 * shapes (WorkerReply), so the phone shows errors the same way.
 *
 * No runtime imports: the unit tests run PY_SOURCE under the local python3.
 */

/** Pinned: change the version here and nowhere else. */
export const PYODIDE_VERSION = '0.29.5'
export const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`
/** Python must be ready by then, or the phone says so and offers JavaScript. */
export const PY_LOAD_MS = 15_000

/**
 * Runs one test: compiles the attendee's code (a syntax error is reported,
 * not raised), runs it in a fresh namespace, calls their function with the
 * test's arguments and answers one JSON reply. Never raises.
 */
export const PY_SOURCE = `
import json, traceback

def _gb_where(e):
    for f in reversed(traceback.extract_tb(e.__traceback__)):
        if f.filename == '<your code>':
            return ' (line %d)' % f.lineno
    return ''

def _gb_run(code, fn, args_json):
    try:
        compiled = compile(code, '<your code>', 'exec')
    except SyntaxError as e:
        where = ' (line %d)' % e.lineno if e.lineno else ''
        return json.dumps({'kind': 'syntax', 'error': '%s: %s%s' % (type(e).__name__, e.msg, where)})
    ns = {'__name__': '__boss__'}
    try:
        exec(compiled, ns)
        f = ns.get(fn)
        if not callable(f):
            return json.dumps({'kind': 'missing'})
        value = f(*json.loads(args_json))
    except BaseException as e:
        msg = str(e)
        return json.dumps({'kind': 'threw', 'error': type(e).__name__ + (': ' + msg if msg else '') + _gb_where(e)})
    try:
        return json.dumps({'kind': 'value', 'value': value}, allow_nan=False)
    except BaseException:
        try:
            shown = repr(value)
        except BaseException:
            shown = type(value).__name__
        return json.dumps({'kind': 'unclonable', 'shown': shown[:80]})
`

/** What the Python worker says besides a test's reply. */
export type PyStatus =
  /** Pyodide's loader script is in; the runtime is downloading and starting. */
  | { kind: 'progress'; step: 1 }
  | { kind: 'ready' }
  | { kind: 'load-failed'; error: string }

/**
 * The worker, as source for a Blob URL (plain ES5, never transpiled). The
 * first message boots it ({ boot: indexURL }): it loads Pyodide and answers
 * 'progress', then 'ready' or 'load-failed'. Every later message is a test
 * ({ code, fn, args }, as the JavaScript worker takes), answered with one
 * WorkerReply.
 */
export const PY_WORKER_SOURCE = `
var PY = ${JSON.stringify(PY_SOURCE)};
var run = null;
var lastLine = function (err) {
  var lines = String((err && err.message) || err).split('\\n').filter(function (l) { return l.trim(); });
  return lines.length ? lines[lines.length - 1] : 'It crashed.';
};
function boot(indexURL) {
  try {
    importScripts(indexURL + 'pyodide.js');
  } catch (err) {
    self.postMessage({ kind: 'load-failed', error: 'script: ' + lastLine(err) });
    return;
  }
  self.postMessage({ kind: 'progress', step: 1 });
  loadPyodide({ indexURL: indexURL, stdout: function () {}, stderr: function () {} }).then(function (py) {
    py.runPython(PY);
    run = py.globals.get('_gb_run');
    self.postMessage({ kind: 'ready' });
  }, function (err) {
    self.postMessage({ kind: 'load-failed', error: lastLine(err) });
  });
}
self.onmessage = function (e) {
  var d = e.data;
  if (d && d.boot) { boot(d.boot); return; }
  if (!run) { self.postMessage({ kind: 'threw', error: 'Python isn’t ready.' }); return; }
  var out;
  try {
    out = JSON.parse(run(d.code, d.fn, JSON.stringify(d.args)));
  } catch (err) {
    out = { kind: 'threw', error: lastLine(err) };
  }
  self.postMessage(out);
};
`
