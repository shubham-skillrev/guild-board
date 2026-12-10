/**
 * A small syntax highlighter for the code on meeting slides (predict, fill,
 * the Boss Round): JavaScript/TypeScript, and shell sessions (lines that
 * start with `$ `). Not a parser: a tokenizer good enough for the dozen lines
 * a slide holds, with no dependency, so phones don't load an editor to show
 * a snippet. Unknown text comes back as 'plain', never dropped: joining the
 * tokens gives back the code exactly.
 *
 * Pure: runs under `node --test`.
 */

export type TokenKind = 'plain' | 'kw' | 'str' | 'num' | 'com' | 'fn' | 'prop' | 'punct' | 'prompt' | 'cmd' | 'flag' | 'lit'
export interface Token { text: string; kind: TokenKind }

const KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do', 'of', 'in', 'new', 'class', 'extends',
  'import', 'from', 'export', 'default', 'async', 'await', 'try', 'catch', 'finally', 'throw', 'typeof', 'instanceof',
  'switch', 'case', 'break', 'continue', 'yield', 'delete', 'void', 'this', 'super', 'type', 'interface', 'as',
])
const LITERALS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity'])

/** A shell session: every non-empty line is a `$ ` command (or its output under one). */
export function isShell(code: string): boolean {
  const lines = code.split('\n').filter(l => l.trim())
  return lines.length > 0 && lines[0].trimStart().startsWith('$ ')
}

export function highlight(code: string): Token[] {
  return isShell(code) ? shell(code) : js(code)
}

function push(out: Token[], text: string, kind: TokenKind) {
  if (!text) return
  const last = out[out.length - 1]
  if (last && last.kind === kind) last.text += text
  else out.push({ text, kind })
}

function js(code: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < code.length) {
    const c = code[i]
    const rest = code.slice(i)
    let m: RegExpMatchArray | null
    if ((m = rest.match(/^\/\/[^\n]*/)) || (m = rest.match(/^\/\*[\s\S]*?(\*\/|$)/))) { push(out, m[0], 'com'); i += m[0].length; continue }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1
      while (j < code.length && code[j] !== c && !(c !== '`' && code[j] === '\n')) j += code[j] === '\\' ? 2 : 1
      push(out, code.slice(i, Math.min(j + 1, code.length)), 'str'); i = Math.min(j + 1, code.length); continue
    }
    if ((m = rest.match(/^(0x[\da-f]+|\d[\d_]*(\.\d+)?(e[+-]?\d+)?n?)/i)) && !/[\w$]/.test(code[i - 1] ?? '')) { push(out, m[0], 'num'); i += m[0].length; continue }
    if ((m = rest.match(/^[A-Za-z_$][\w$]*/))) {
      const w = m[0]
      const prev = code.slice(0, i).trimEnd()
      const after = code.slice(i + w.length)
      const kind: TokenKind = KEYWORDS.has(w) ? 'kw' : LITERALS.has(w) ? 'lit' : /^\s*\(/.test(after) ? 'fn' : prev.endsWith('.') ? 'prop' : 'plain'
      push(out, w, kind); i += w.length; continue
    }
    if (/[{}()[\];,.:?!=<>+\-*/%&|^~]/.test(c)) { push(out, c, 'punct'); i++; continue }
    push(out, c, 'plain'); i++
  }
  return out
}

function shell(code: string): Token[] {
  const out: Token[] = []
  code.split('\n').forEach((line, n) => {
    if (n > 0) push(out, '\n', 'plain')
    const m = line.match(/^(\s*)\$ (.*)$/)
    if (!m) { push(out, line, 'com'); return } // output lines: quiet
    push(out, m[1], 'plain')
    push(out, '$ ', 'prompt')
    let first = true
    // Words, quoted strings and the spaces between them, kept in order.
    for (const part of m[2].match(/'[^']*'?|"[^"]*"?|\s+|[^\s'"]+/g) ?? []) {
      if (/^\s+$/.test(part)) push(out, part, 'plain')
      else if (/^['"]/.test(part)) push(out, part, 'str')
      else if (first) { push(out, part, 'cmd'); first = false }
      else if (/^--?[\w-]/.test(part)) push(out, part, 'flag')
      else if (/^[|&;>]+$/.test(part)) { push(out, part, 'punct'); first = true }
      else push(out, part, 'plain')
    }
  })
  return out
}

// ─── Pseudocode (the Boss Round's read-only stages) ──────────────────────

/**
 * Pseudocode, the house style of every meeting snippet (docs/pseudocode.md):
 * only its few keywords and numbers take a colour. A comment (`--`, or an
 * older `#` or `//`, to the end of the line) is one quiet run, never
 * coloured inside; so is a line of plain English ("DNS: look up the IP for
 * example.com"), which only reads as code when it starts with a keyword or
 * carries an assignment, a call or an operator. Strings are skipped, so a
 * keyword inside quotes stays plain.
 */
const PSEUDO_KEYWORDS = /^(?:function|for each|if|else|while|repeat|return|and|or|not)\b/
const STARTS_CODE = /^(?:for each|if|else|while|repeat|return|until|function|procedure|def|end)\b/

/** Whether one line of pseudocode is code at all (else it's a sentence, left plain). */
export function pseudoIsCode(line: string): boolean {
  const t = stripComment(line).trim()
  if (!t) return false
  if (STARTS_CODE.test(t)) return true
  // "Server: reply 200 with the HTML", "harness: DB_PASSWORD=…": a label, then words (or a transcript), unless it assigns.
  if (/^[A-Za-z][\w ./-]{0,24}: /.test(t) && !/\s=\s/.test(t)) return false
  return /[=()[\]{}]/.test(t) || /\s[-+*/<>%]=?\s/.test(t)
}

/** The line without its comment (`--`, `#` or `//` at the start or after a space, outside quotes). */
function stripComment(line: string): string {
  const at = commentAt(line)
  return at < 0 ? line : line.slice(0, at)
}

/** Whether a line is only a comment (`-- like this`): shown, never a line to tap. */
export function commentOnly(line: string): boolean {
  const t = line.trimStart()
  return t !== '' && commentAt(t) === 0
}

function commentAt(line: string): number {
  let q: string | null = null
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (q) { if (c === q) q = null; continue }
    if ((c === '"' || c === "'") && line.indexOf(c, i + 1) > i) { q = c; continue }
    if ((c === '#' || ((c === '/' || c === '-') && line[i + 1] === c)) && (i === 0 || /\s/.test(line[i - 1]))) return i
  }
  return -1
}

export function highlightPseudo(code: string): Token[] {
  const out: Token[] = []
  code.split('\n').forEach((line, n) => {
    if (n > 0) push(out, '\n', 'plain')
    const at = commentAt(line)
    const body = at < 0 ? line : line.slice(0, at)
    if (!pseudoIsCode(line)) push(out, body, 'plain')
    else {
      let i = 0
      while (i < body.length) {
        const rest = body.slice(i)
        const prev = body[i - 1] ?? ''
        let m: RegExpMatchArray | null
        if ((body[i] === '"' || body[i] === "'") && body.indexOf(body[i], i + 1) > i) {
          const end = body.indexOf(body[i], i + 1) + 1
          push(out, body.slice(i, end), 'plain'); i = end; continue
        }
        if (!/[\w.$]/.test(prev) && (m = rest.match(PSEUDO_KEYWORDS))) { push(out, m[0], 'kw'); i += m[0].length; continue }
        if (!/[\w.$]/.test(prev) && (m = rest.match(/^\d+(\.\d+)?(?![\w.])/))) { push(out, m[0], 'num'); i += m[0].length; continue }
        if ((m = rest.match(/^[\w$]+/))) { push(out, m[0], 'plain'); i += m[0].length; continue }
        push(out, body[i], 'plain'); i++
      }
    }
    if (at >= 0) push(out, line.slice(at), 'com')
  })
  return out
}

/** A meeting snippet: a shell session as one, anything else as pseudocode (the house style). */
export function highlightCode(code: string): Token[] {
  return isShell(code) ? shell(code) : highlightPseudo(code)
}

/** The longest line, in characters (tabs as two), for fitting the code to its box. */
export function longestLine(code: string): number {
  return Math.max(1, ...code.split('\n').map(l => l.replace(/\t/g, '  ').length))
}

/** Does an answer option read as code (set it in mono), or as a sentence (keep the sans)? */
export function looksLikeCode(option: string): boolean {
  const s = option.trim()
  if (!s) return false
  if (/^-?\d+(\.\d+)?$/.test(s)) return true
  if (/^(true|false|null|undefined|NaN|Infinity)$/.test(s)) return true
  if (/[[\]{}()`;=<>]|=>|\.\w+\(|^['"].*['"]$/.test(s)) return true
  if (/^[A-Z][a-z]+Error\b/.test(s)) return true
  return /^\S+$/.test(s) && /[._$]/.test(s)
}
