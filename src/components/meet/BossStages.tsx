'use client'

import { cn } from '@/lib/utils/cn'
import type { PublicActivity } from '@/lib/meet/activity'
import { bugConfig, codeLines, fillPublic, formatGuess, guessBins, guessConfig, guessStats, predictPublic, quizVerdict, splitBlanks } from '@/lib/meet/bossStages'
import { PollResultTiles } from '@/components/meet/Results'
import { revealPct } from '@/lib/meet/results'
import { OptionKey, tileFor } from '@/components/meet/tiles'
import { highlight, longestLine, looksLikeCode, type TokenKind } from '@/lib/meet/highlight'

/**
 * The Boss Round's quiz stages (lib/meet/bossStages.ts), drawn the same on
 * the shared screen and every phone, smaller there:
 *
 *   CodeBlock      the stage's code, monospace, on the code surface
 *   BlankCode      fill-the-blank code with its gaps: empty, a phone's own
 *                  picks, or (closed) the right tokens
 *   StageQuestion  the screen while it runs: the code and the tiles (predict)
 *                  or the gaps and the chips (fill). No counts, no answer
 *   StageReveal    after it: % right, Kers' line, the right tile ringed
 *                  (predict) or the gaps filled in (fill). Anonymous
 *   BugLines       spot the bug: numbered lines, raised (tappable on a
 *                  phone); at the reveal the bug and its fix, diff style
 *   OrderPieces    order the lines: the shuffled lines; at the reveal the
 *                  right order, the decoy struck out
 *   GuessStrip     guess the number: the range; at the reveal a dot per
 *                  guess, the answer and the median marked
 */

type Size = 'screen' | 'phone'

/** Each token's ink: the AAA "-text" shades, so colour never costs contrast on the code surface. */
const TOKEN_CLASS: Record<TokenKind, string> = {
  plain: 'text-ink',
  kw: 'text-wisteria-text',
  str: 'text-matcha-text',
  num: 'text-vermillion-text',
  lit: 'text-vermillion-text',
  com: 'text-ink-muted italic',
  fn: 'text-indigo-text',
  prop: 'text-ink',
  punct: 'text-ink-soft',
  prompt: 'text-ink-muted select-none',
  cmd: 'text-indigo-text font-medium',
  flag: 'text-wisteria-text',
}

/**
 * The code, coloured (lib/meet/highlight.ts). Each run of non-space
 * characters is kept whole, so a line too long for its box wraps at a space,
 * never after the hyphen in `--soft`.
 */
/** A fill-the-blank chip: a raised key, so it reads as something to tap (screen and phone look the same). */
export const CHIP = 'inline-flex items-center justify-center rounded-[14px] border-2 border-ink/15 border-b-[5px] bg-paper font-mono text-ink'

export function Highlighted({ code }: { code: string }) {
  return (
    <>
      {highlight(code).map((t, i) => (
        <span key={i} className={t.kind === 'plain' ? undefined : TOKEN_CLASS[t.kind]}>
          {t.text.split(/(\s+)/).map((part, j) => (part && !/\s/.test(part) && part.includes('-') ? <span key={j} className="whitespace-nowrap">{part}</span> : part))}
        </span>
      ))}
    </>
  )
}

/**
 * Font size and padding per size. The size fits the longest line to the box
 * (container query units: the box's width over the line's characters at a
 * monospace advance of 0.61em), between a readable floor and a ceiling;
 * below the floor the lines wrap rather than scroll out of view.
 */
const FIT = {
  screen: { min: 17, max: 28, pad: 28, cls: 'px-7 py-6' },
  phone: { min: 12, max: 14, pad: 14, cls: 'px-3.5 py-3' },
} as const

export function fitStyle(size: Size, chars: number, max: number = FIT[size].max): React.CSSProperties {
  const f = FIT[size]
  return { fontSize: `clamp(${f.min}px, calc((100cqi - ${f.pad * 2 + 2}px) / ${(chars * 0.61).toFixed(2)}), ${max}px)` }
}

/** Code as a list of rows (spot the bug, order the lines) stays smaller on the screen: up to 12 rows must fit the stage. */
export const ROWS_MAX = 23
export const rowsFit = (size: Size, chars: number) => fitStyle(size, chars, size === 'screen' ? ROWS_MAX : FIT.phone.max)
const ROW = { screen: 'gap-4 px-4 py-1', phone: 'min-h-11 gap-2.5 px-2.5 py-2' } as const
const ROWS_GAP = { screen: 'space-y-1.5', phone: 'space-y-1.5' } as const

const PRE = 'whitespace-pre-wrap [overflow-wrap:break-word] rounded-(--radius-card) border border-border bg-sumi font-mono text-ink [tab-size:2]'

export function CodeBlock({ code, size, className }: { code: string; size: Size; className?: string }) {
  return (
    <div className={cn('@container min-w-0', className)}>
      <pre className={cn(PRE, 'leading-[1.6]', FIT[size].cls)} style={fitStyle(size, longestLine(code))}>
        <code><Highlighted code={code} /></code>
      </pre>
    </div>
  )
}

/**
 * Code with its gaps. `filled` is what goes in each (a phone's picks, or the
 * right answers once closed); `onBlank` makes a gap tappable (a phone
 * clearing its pick). `right` marks the gaps as the reveal: the answer's tint.
 */
export function BlankCode({
  code,
  size,
  filled = [],
  right = false,
  onBlank,
  active,
  className,
}: {
  code: string
  size: Size
  filled?: (string | null | undefined)[]
  right?: boolean
  onBlank?: (i: number) => void
  /** The gap the next chip goes into (phones). */
  active?: number
  className?: string
}) {
  const parts = splitBlanks(code)
  // Fit to the longest line as it will show: each gap as wide as what fills it (5ch at least, plus its padding).
  const shown = parts.map((p, i) => p + (i < parts.length - 1 ? 'x'.repeat(Math.max(5, (filled[i] ?? '').length) + 2) : '')).join('')
  return (
    <div className={cn('@container min-w-0', className)}>
    <pre className={cn(PRE, 'leading-[1.9]', FIT[size].cls)} style={fitStyle(size, longestLine(shown))}>
      <code>
        {parts.map((p, i) => {
          const last = i === parts.length - 1
          const t = filled[i]
          const gap = (
            <span
              className={cn(
                'mx-0.5 inline-block min-w-[5ch] rounded-[6px] border-2 px-1.5 text-center align-baseline leading-[1.35] transition-colors duration-200',
                t ? (right ? 'border-matcha bg-matcha/[0.14] text-ink' : 'border-ink/40 bg-fill text-ink') : 'border-dashed border-ink/40 text-ink-muted',
                active === i && !t && 'gb-gap-pulse border-solid border-ink bg-paper text-ink',
              )}
            >
              {t || (parts.length > 2 ? i + 1 : '?')}
            </span>
          )
          return (
            <span key={i}>
              <Highlighted code={p} />
              {!last &&
                (onBlank && t ? (
                  <button type="button" onClick={() => onBlank(i)} aria-label={`Blank ${i + 1}: ${t}. Tap to clear.`} className="press-sm">
                    {gap}
                  </button>
                ) : (
                  <span aria-label={`Blank ${i + 1}${t ? `: ${t}` : ''}`}>{gap}</span>
                ))}
            </span>
          )
        })}
      </code>
    </pre>
    </div>
  )
}

/** A quiz stage running, on the shared screen: the code, and the tiles or the chips. Nothing that gives the answer away. */
export function StageQuestion({ activity: a }: { activity: PublicActivity }) {
  if (a.kind === 'bug') return <BugLines code={bugConfig(a.config).code} size="screen" className="max-w-[64rem]" />
  if (a.kind === 'order') return <OrderPieces pieces={orderPublic(a.config).pieces} size="screen" className="max-w-[64rem]" />
  if (a.kind === 'guess') {
    const g = guessConfig(a.config)
    return <GuessStrip min={g.min} max={g.max} unit={g.unit} size="screen" className="max-w-[88rem]" />
  }
  if (a.kind === 'predict') {
    const { code } = predictPublic(a.config)
    return (
      <div className={cn('grid max-w-[96rem] items-start gap-10', longestLine(code) > 40 ? 'grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]')}>
        <CodeBlock code={code} size="screen" />
        <ul className="grid grid-cols-1 gap-2.5">
          {a.options.map((o, i) => (
            <li key={i} className={cn('flex min-h-[72px] items-center gap-5 rounded-[22px] border-2 py-2 pl-3 pr-6', tileFor(i).tile)}>
              <OptionKey i={i} className="size-12 rounded-[14px]" />
              <span className={cn('text-[clamp(20px,1.3vw,26px)] leading-snug text-ink text-balance', looksLikeCode(o) ? 'font-mono' : 'font-medium tracking-[-0.01em]')}>{o}</span>
            </li>
          ))}
        </ul>
      </div>
    )
  }
  const f = fillPublic(a.config)
  return (
    <div className="max-w-[80rem]">
      <BlankCode code={f.code} size="screen" />
      {f.chips.length > 0 && (
        <ul aria-label="Chips on every phone" className="mt-6 flex flex-wrap gap-3">
          {f.chips.map(c => (
            <li key={c} className={cn(CHIP, 'h-14 px-6 text-[clamp(19px,1.25vw,24px)]')}>
              {c}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The score: % right, how many of how many, and Kers' line. */
export function QuizScore({ activity: a, size, pct: shown, stacked }: { activity: PublicActivity; size: Size; /** The right tile's own share, so the score and the tile never disagree by a rounding. */ pct?: number; /** Kers' line under the number (a narrow column). */ stacked?: boolean }) {
  const label = a.kind === 'guess' ? 'within 10%' : 'got it right'
  const { correct = 0, answered = a.answered, pct: tallied = 0 } = a.tally ?? {}
  const pct = shown ?? tallied
  const screen = size === 'screen'
  return (
    <div className={cn('flex', stacked ? 'flex-col items-start gap-5' : 'items-center', !stacked && (screen ? 'gap-8' : 'gap-4'))}>
      <p className={cn('num shrink-0 tracking-[-0.04em] text-ink', screen ? 'text-[clamp(64px,5vw,96px)] leading-[0.95]' : 'text-[26px] font-semibold')}>
        {answered ? `${pct}%` : '–'}
        <span className={cn('block font-mono font-normal uppercase tracking-[0.14em] text-ink-muted', screen ? 'mt-2 text-[13px]' : 'text-[12px]')}>
          {label} · <span className="tabular">{correct} of {answered}</span>
        </span>
      </p>
      <p className={cn('rounded-2xl rounded-bl-md border border-border bg-sumi leading-snug text-ink text-pretty', screen ? 'px-5 py-3.5 text-[clamp(19px,1.3vw,24px)] font-medium' : 'px-3.5 py-2 text-[13px]')}>
        <span className="sr-only">Kers: </span>
        {quizVerdict(pct, answered, a.kind)}
      </p>
    </div>
  )
}

/**
 * A quiz stage once it has closed: the score, then the right answer. On a
 * phone, `mine` is what this person picked (predict: the tile; fill: their
 * tokens), marked "you picked" / right or not.
 */
export function StageReveal({ activity: a, size, mine = null }: { activity: PublicActivity; size: Size; mine?: Record<string, unknown> | null }) {
  const screen = size === 'screen'
  if (a.kind === 'bug') return <BugReveal activity={a} size={size} mine={mine} />
  if (a.kind === 'order') return <OrderReveal activity={a} size={size} mine={mine} />
  if (a.kind === 'guess') return <GuessReveal activity={a} size={size} mine={mine} />
  if (a.kind === 'predict') {
    const { code, answer } = predictPublic(a.config)
    const picked = typeof mine?.option === 'number' ? mine.option : null
    const share = revealPct(a.counts, answer, (a.tally ?? {}).pct ?? 0)
    // Short code sits beside the tiles; a long line gets the full width, tiles 2×2 under it.
    const wide = longestLine(code) > 40
    return (
      <div className={cn('flex min-h-0 flex-col', screen ? (wide ? 'gap-6' : 'gap-8') : 'gap-4')}>
        <QuizScore activity={a} size={size} pct={share} />
        <div className={cn(screen ? (wide ? 'flex max-w-[96rem] flex-col gap-5' : 'grid max-w-[96rem] grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-8') : 'space-y-3')}>
          <CodeBlock code={code} size={size} />
          <PollResultTiles activity={a} size={size} correct={answer} mine={picked} columns={screen ? (wide ? 2 : 1) : undefined} />
        </div>
      </div>
    )
  }
  const f = fillPublic(a.config)
  const tokens = Array.isArray(mine?.tokens) ? (mine.tokens as unknown[]).map(String) : null
  const right = !!tokens && !!f.answers && f.answers.length === tokens.length && f.answers.every((x, i) => x === tokens[i])
  return (
    <div className={cn('flex min-h-0 flex-col', screen ? 'gap-8' : 'gap-4')}>
      <QuizScore activity={a} size={size} />
      <BlankCode code={f.code} size={size} filled={f.answers ?? []} right className={screen ? 'max-w-[80rem]' : undefined} />
      {tokens && (
        <p className="text-footnote text-ink-soft">
          You filled <span className="font-mono text-ink">{tokens.join(', ')}</span>: {right ? 'right.' : 'not quite.'}
        </p>
      )}
    </div>
  )
}

// ─── Spot the bug ─────────────────────────────────────────────────────────

/** A code line as a raised key: it reads as something to tap (screen and phone look the same). */
const KEY_LINE = 'rounded-[10px] border-2 border-ink/15 border-b-[4px] bg-paper'

/**
 * Numbered code lines. On a phone while open, `onPick` makes each line with
 * something on it a button (one tap locks it). At the reveal (`answer`), the
 * buggy line and its fix right under it, diff style; `counts` (the screen)
 * says how many tapped each line; `picked` marks this phone's own tap.
 */
export function BugLines({
  code,
  size,
  picked = null,
  onPick,
  locked = false,
  answer = null,
  fix,
  counts,
  className,
}: {
  code: string
  size: Size
  picked?: number | null
  onPick?: (line: number) => void
  locked?: boolean
  answer?: number | null
  fix?: string
  counts?: number[] | null
  className?: string
}) {
  const lines = codeLines(code)
  const screen = size === 'screen'
  const reveal = answer !== null
  // Room for the gutter (and the reveal's count) beside the longest line.
  const chars = Math.max(longestLine(code), fix ? fix.length : 0) + (screen ? 7 : 5)
  const row = cn('flex w-full items-start text-left', ROW[size])
  return (
    <div className={cn('@container min-w-0', className)}>
      <ol className={cn('font-mono leading-[1.5] text-ink [tab-size:2]', ROWS_GAP[size])} style={rowsFit(size, chars)}>
        {lines.map((l, i) => {
          const n = i + 1
          const blank = !l.trim()
          const bug = reveal && n === answer
          const mine = picked === n
          const taps = counts?.[i] ?? 0
          const body = (
            <>
              <span aria-hidden className={cn('shrink-0 text-right tabular', screen ? 'w-[2ch]' : 'w-[2ch]', bug ? 'font-semibold text-vermillion-text' : mine ? 'font-semibold text-ink' : 'text-ink-muted')}>{n}</span>
              <code className="min-w-0 flex-1 whitespace-pre-wrap pl-[2ch] [overflow-wrap:anywhere] [text-indent:-2ch]"><Highlighted code={l} /></code>
              {(mine || bug) && (
                <span className={cn('shrink-0 self-center font-sans font-medium uppercase tracking-[0.12em]', screen ? 'text-[13px]' : 'text-[11px]', bug ? 'text-vermillion-text' : 'text-ink-soft')}>
                  {[bug ? 'bug' : '', mine && reveal ? 'you' : ''].filter(Boolean).join(' · ')}
                </span>
              )}
              {screen && reveal && taps > 0 && <span className="shrink-0 self-center font-sans text-[15px] tabular text-ink-muted" aria-label={`${taps} tapped it`}>×{taps}</span>}
            </>
          )
          if (blank) return <li key={i} aria-hidden className={screen ? 'h-3' : 'h-2'} />
          const raised = !reveal
          return (
            <li key={i}>
              {onPick ? (
                <button
                  type="button"
                  onClick={() => onPick(n)}
                  aria-pressed={mine}
                  aria-disabled={locked && !mine ? true : undefined}
                  aria-label={`Line ${n}: ${l.trim()}`}
                  className={cn(row, KEY_LINE, 'transition-[opacity,background-color,border-color] duration-200', !locked && 'press-sm', mine && 'gb-lock border-ink/70 border-b-2 bg-fill', locked && !mine && 'opacity-55', locked && 'cursor-default')}
                >
                  {body}
                </button>
              ) : (
                <div
                  className={cn(
                    row,
                    raised ? KEY_LINE : 'rounded-[10px] border-2 border-transparent',
                    bug && 'border-vermillion/60 bg-vermillion/[0.1]',
                    !bug && mine && 'border-ink/30',
                  )}
                >
                  {bug && <span className="sr-only">The bug, line {n}: </span>}
                  {body}
                </div>
              )}
              {bug && fix && (
                <div className={cn(row, 'mt-1.5 rounded-[10px] border-2 border-matcha/60 bg-matcha/[0.12]')}>
                  <span aria-hidden className={cn('shrink-0 text-right font-semibold text-matcha-text', 'w-[2ch]')}>+</span>
                  <code className="min-w-0 flex-1 whitespace-pre-wrap pl-[2ch] [overflow-wrap:anywhere] [text-indent:-2ch]"><span className="sr-only">The fix: </span><Highlighted code={(l.match(/^\s*/)?.[0] ?? '') + fix} /></code>
                  <span className={cn('shrink-0 self-center font-sans font-medium uppercase tracking-[0.12em] text-matcha-text', screen ? 'text-[13px]' : 'text-[11px]')}>fix</span>
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function BugReveal({ activity: a, size, mine }: { activity: PublicActivity; size: Size; mine: Record<string, unknown> | null }) {
  const screen = size === 'screen'
  const c = bugConfig(a.config)
  const picked = typeof mine?.line === 'number' ? mine.line : null
  const lines = <BugLines code={c.code} size={size} answer={c.answer} fix={c.fix} counts={screen ? a.counts : null} picked={picked} />
  const why = c.why && <p className={cn('max-w-[60ch] text-ink-soft text-pretty', screen ? 'text-[clamp(19px,1.25vw,24px)]' : 'text-footnote')}>{c.why}</p>
  return <RevealLayout size={size} score={<QuizScore activity={a} size={size} stacked={screen} />} side={why}>{lines}</RevealLayout>
}

// ─── Order the lines ──────────────────────────────────────────────────────

/** What a phone and the screen read from an order stage's public config. */
export function orderPublic(raw: unknown): { pieces: string[]; count: number; lines: string[] | null; decoy: string | null } {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  const pieces = strs(r.pieces)
  return { pieces, count: Math.max(0, Math.min(pieces.length, Number(r.count) || 0)), lines: Array.isArray(r.lines) ? strs(r.lines) : null, decoy: typeof r.decoy === 'string' && r.decoy.trim() ? r.decoy : null }
}

/** A line of code as a raised key (the order stage's pieces), or flat. */
export function PieceRow({ text, size, n, tone, children, className }: { text: string; size: Size; n?: number | string; tone?: 'right' | 'decoy' | 'flat' | 'key'; children?: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'flex w-full items-start text-left',
        ROW[size],
        tone === 'right' ? 'rounded-[10px] border-2 border-matcha/50 bg-matcha/[0.1]' : tone === 'decoy' ? 'rounded-[10px] border-2 border-dashed border-ink/25' : tone === 'flat' ? 'rounded-[10px] border-2 border-ink/15' : KEY_LINE,
        className,
      )}
    >
      {n !== undefined && <span aria-hidden className="w-[2ch] shrink-0 text-right tabular text-ink-muted">{n}</span>}
      {/* A wrapped line hangs under its own text, so indentation still reads. */}
      <code className={cn('min-w-0 flex-1 whitespace-pre-wrap pl-[2ch] [overflow-wrap:anywhere] [text-indent:-2ch]', tone === 'decoy' && 'text-ink-soft line-through decoration-2')}>
        {tone === 'decoy' ? text : <Highlighted code={text} />}
      </code>
      {children}
    </span>
  )
}

const maxChars = (lines: string[]) => Math.max(10, ...lines.map(l => l.length))

/** The shuffled lines, as every phone has them (the screen, while it runs). */
export function OrderPieces({ pieces, size, className }: { pieces: string[]; size: Size; className?: string }) {
  return (
    <div className={cn('@container min-w-0', className)}>
      <ul className={cn('font-mono leading-[1.5] text-ink [tab-size:2]', ROWS_GAP[size])} style={rowsFit(size, maxChars(pieces) + 4)}>
        {pieces.map((p, i) => <li key={i}><PieceRow text={p} size={size} /></li>)}
      </ul>
    </div>
  )
}

function OrderReveal({ activity: a, size, mine }: { activity: PublicActivity; size: Size; mine: Record<string, unknown> | null }) {
  const screen = size === 'screen'
  const o = orderPublic(a.config)
  const lines = o.lines ?? []
  const sent = Array.isArray(mine?.lines) ? (mine.lines as unknown[]).map(String) : null
  const right = !!sent && sent.length === lines.length && lines.every((l, i) => l === sent[i])
  return (
    <RevealLayout size={size} score={<QuizScore activity={a} size={size} stacked={screen} />} side={sent && <p className="text-footnote text-ink-soft">Your order: {right ? 'right.' : 'not quite.'}</p>}>
      <div className="@container min-w-0">
        <ol className={cn('font-mono leading-[1.5] text-ink [tab-size:2]', ROWS_GAP[size])} style={rowsFit(size, maxChars([...lines, o.decoy ?? '']) + 10)}>
          {lines.map((l, i) => <li key={i}><PieceRow text={l} size={size} n={i + 1} tone="right" /></li>)}
          {o.decoy && (
            <li className={screen ? 'pt-2' : 'pt-1'}>
              <PieceRow text={o.decoy} size={size} n="×" tone="decoy">
                <span className={cn('shrink-0 self-center font-sans font-medium uppercase tracking-[0.12em] text-ink-soft', screen ? 'text-[13px]' : 'text-[11px]')}>decoy</span>
              </PieceRow>
            </li>
          )}
        </ol>
      </div>
    </RevealLayout>
  )
}

/** A rows reveal: on the screen the score and a note beside the code (so a dozen rows fit), on a phone stacked. */
function RevealLayout({ size, score, side, children }: { size: Size; score: React.ReactNode; side?: React.ReactNode; children: React.ReactNode }) {
  if (size === 'phone') {
    return (
      <div className="flex min-h-0 flex-col gap-4">
        {score}
        {children}
        {side}
      </div>
    )
  }
  return (
    <div className="grid max-w-[104rem] grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] items-start gap-12">
      {children}
      <div className="flex flex-col gap-6">
        {score}
        {side}
      </div>
    </div>
  )
}

// ─── Guess the number ─────────────────────────────────────────────────────

const withUnit = (v: number | null | undefined, unit: string) => `${formatGuess(v)}${unit && v !== null && v !== undefined ? ` ${unit}` : ''}`

/**
 * The range as a strip, the ends labelled. At the reveal: a dot per guess,
 * stacked where they fell, the closest ones filled; the answer marked in
 * the view's accent, the median as a dashed line, and (a phone) its own.
 */
export function GuessStrip({
  min,
  max,
  unit,
  size,
  guesses,
  answer = null,
  median = null,
  closest = [],
  mine = null,
  className,
}: {
  min: number
  max: number
  unit: string
  size: Size
  guesses?: number[] | null
  answer?: number | null
  median?: number | null
  closest?: number[]
  mine?: number | null
  className?: string
}) {
  const screen = size === 'screen'
  const bins = screen ? 32 : 24
  const counts = guesses ? guessBins(guesses, min, max, bins) : null
  const span = max - min
  const at = (v: number) => `${Math.max(0, Math.min(100, ((v - min) / span) * 100))}%`
  // How many of each column's dots are a closest guess (they sit at the bottom, filled).
  const hot = guesses ? guessBins(guesses.filter(v => closest.includes(v)), min, max, bins) : []
  const tallest = Math.max(1, ...(counts ?? [0]))
  // No guesses yet (it's running): just the line and its ends.
  const h = !counts ? 0 : screen ? 120 : 84
  // Never wider than a column (32 across the screen, 24 on a phone), so neighbours don't overlap.
  const dot = Math.max(screen ? 6 : 4, Math.min(screen ? 15 : 10, Math.floor(h / tallest) - 2))
  const markLabel = cn('absolute -translate-x-1/2 whitespace-nowrap font-mono uppercase tracking-[0.12em]', screen ? 'text-[13px]' : 'text-[10px]')
  return (
    <div className={cn('relative', screen ? 'pt-8' : 'pt-6', median !== null && (screen ? 'pb-6' : 'pb-5'), className)} role="img" aria-label={guesses ? `${guesses.length} guesses from ${withUnit(min, unit)} to ${withUnit(max, unit)}${answer !== null ? `; the answer, ${withUnit(answer, unit)}` : ''}${median !== null ? `; the median, ${withUnit(median, unit)}` : ''}` : `Guess from ${withUnit(min, unit)} to ${withUnit(max, unit)}`}>
      <div className="relative" style={{ height: h }}>
        {counts && (
          <div className="absolute inset-0 grid items-end" style={{ gridTemplateColumns: `repeat(${bins}, minmax(0, 1fr))` }}>
            {counts.map((n, i) => (
              <div key={i} className="flex flex-col-reverse items-center gap-[2px]">
                {Array.from({ length: n }, (_, j) => (
                  <span key={j} className={cn('block rounded-full', j < (hot[i] ?? 0) ? 'bg-matcha' : 'bg-ink/35 dark:bg-ink/45')} style={{ width: dot, height: dot }} />
                ))}
              </div>
            ))}
          </div>
        )}
        {median !== null && (
          // Labelled under the line, so it never sits on the answer's label when they're close.
          <span aria-hidden className={cn('absolute -top-1 border-l-2 border-dashed border-ink/50', screen ? '-bottom-3' : '-bottom-2.5')} style={{ left: at(median) }}>
            <span className={cn(markLabel, 'text-ink-soft', screen ? '-bottom-12' : '-bottom-9')}>median</span>
          </span>
        )}
        {answer !== null && (
          <span aria-hidden className="absolute -top-1 bottom-0 w-[3px] -translate-x-1/2 rounded-full bg-saffron-fill" style={{ left: at(answer) }}>
            <span className={cn(markLabel, 'left-1/2 font-semibold text-ink', screen ? '-top-7' : '-top-5')}>answer</span>
          </span>
        )}
      </div>
      <div className={cn('relative rounded-full bg-fill-strong', screen ? 'mt-2 h-2' : 'mt-1.5 h-1.5')}>
        {mine !== null && <span aria-hidden className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-paper" style={{ left: at(mine) }} />}
      </div>
      <div className={cn('mt-2 flex justify-between font-mono tabular text-ink-muted', screen ? 'text-[16px]' : 'text-[12px]')} aria-hidden>
        <span>{withUnit(min, unit)}</span>
        <span>{withUnit(max, unit)}</span>
      </div>
    </div>
  )
}

function GuessReveal({ activity: a, size, mine }: { activity: PublicActivity; size: Size; mine: Record<string, unknown> | null }) {
  const screen = size === 'screen'
  const g = guessConfig(a.config)
  const guesses = a.guesses ?? []
  const st = guessStats(guesses, g.answer)
  const own = typeof mine?.value === 'number' ? mine.value : null
  const ownClosest = own !== null && st.closest.includes(own)
  const stat = (label: string, value: string, tone?: 'answer' | 'closest') => (
    <div className={cn('min-w-0 rounded-(--radius-card) border', screen ? 'px-6 py-4' : 'px-3 py-2', tone === 'closest' ? 'border-matcha/30 bg-matcha/[0.08]' : tone === 'answer' ? 'border-saffron-fill/60' : 'border-border')}>
      <p className={cn('font-mono uppercase tracking-[0.12em] text-ink-muted', screen ? 'text-[13px]' : 'text-[10px]')}>{label}</p>
      <p className={cn('num truncate tracking-[-0.03em] text-ink', screen ? 'mt-1 text-[clamp(36px,2.6vw,52px)] leading-none' : 'text-[19px] font-semibold')}>{value}</p>
    </div>
  )
  const closestText = st.closest.length ? `${st.closest.map(v => formatGuess(v)).join(' & ')}${st.closestN > 1 && st.closest.length === 1 ? ` ×${st.closestN}` : ''}` : '–'
  const stats = (
    <div className={cn('grid grid-cols-3', screen ? 'gap-5' : 'gap-2')}>
      {stat('Answer', withUnit(g.answer, screen ? g.unit : ''), 'answer')}
      {stat('Median', formatGuess(st.median))}
      {stat('Closest', closestText, 'closest')}
    </div>
  )
  const strip = <GuessStrip min={g.min} max={g.max} unit={g.unit} size={size} guesses={guesses} answer={g.answer} median={st.median} closest={st.closest} mine={own} />
  return (
    <RevealLayout size={size} score={<QuizScore activity={a} size={size} stacked={screen} />}>
      <div className={cn('flex min-w-0 flex-col', screen ? 'gap-6' : 'gap-4')}>
        {stats}
        {strip}
        {own !== null && (
        <p className="text-footnote text-ink-soft">
          You guessed <span className="font-medium text-ink tabular">{withUnit(own, g.unit)}</span>
          {g.answer !== null && <>, off by <span className="tabular">{withUnit(Math.abs(own - g.answer), g.unit)}</span></>}.{ownClosest && <span className="font-medium text-matcha-text"> Closest in the room.</span>}
        </p>
        )}
      </div>
    </RevealLayout>
  )
}
