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
