'use client'

import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils/cn'
import type { PublicActivity } from '@/lib/meet/activity'
import { bugConfig, codeLines, fillPublic, tappable, formatGuess, guessBins, guessConfig, guessStats, predictPublic, splitBlanks } from '@/lib/meet/bossStages'
import { PollResultTiles } from '@/components/meet/Results'
import { CoinBurst, PixelCoin } from '@/components/meet/Arcade'
import { revealPct } from '@/lib/meet/results'
import { OptionKey, tileFor } from '@/components/meet/tiles'
import { highlightCode, highlightPseudo, longestLine, looksLikeCode, type Token, type TokenKind } from '@/lib/meet/highlight'

/**
 * The Boss Round's quiz stages (lib/meet/bossStages.ts), drawn the same on
 * the shared screen and every phone, smaller there:
 *
 *   CodeBlock      the stage's code, monospace, on the code surface
 *   BlankCode      fill-the-blank code with its gaps: empty, a phone's own
 *                  picks, or (closed) the right tokens
 *   StageQuestion  the screen while it runs: the code and the tiles (predict)
 *                  or the gaps and the chips (fill). No counts, no answer
 *   StageReveal    after it: the right tile ringed (predict) or the gaps
 *                  filled in (fill). Anonymous. A phone: only the answer,
 *                  compact (PhoneReveal)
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

/** A fill-the-blank chip on a phone: a key, so it reads as something to tap. */
export const CHIP = 'meet-keycap inline-flex items-center justify-center rounded-[12px] border-2 border-ink/15 border-b-[4px] bg-paper font-mono text-ink'
/** The same chips on the shared screen: flat (the screen doesn't press). */
const CHIP_FLAT = 'inline-flex items-center justify-center rounded-[8px] border border-border-strong bg-paper font-mono text-ink'

/**
 * Tokens (lib/meet/highlight.ts) as coloured runs. Each run of non-space
 * characters is kept whole, so a line too long for its box wraps at a space,
 * never after the hyphen in `--soft`.
 */
function Spans({ tokens }: { tokens: Token[] }) {
  return (
    <>
      {tokens.map((t, i) => (
        <span key={i} className={t.kind === 'plain' ? undefined : TOKEN_CLASS[t.kind]}>
          {t.text.split(/(\s+)/).map((part, j) => (part && !/\s/.test(part) && part.includes('-') ? <span key={j} className="whitespace-nowrap">{part}</span> : part))}
        </span>
      ))}
    </>
  )
}

/**
 * A snippet, coloured: the house pseudocode (docs/pseudocode.md: keywords
 * and numbers only, comments and sentences plain), or a shell session.
 */
export function Highlighted({ code }: { code: string }) {
  return <Spans tokens={highlightCode(code)} />
}

/** Fill-the-blank code, coloured as a whole (a gap mid-line keeps its line's sense), cut at its gaps. */
function blankParts(code: string): Token[][] {
  const GAP = '\u0000'
  const groups: Token[][] = [[]]
  for (const t of highlightPseudo(splitBlanks(code).join(GAP))) {
    t.text.split(GAP).forEach((text, i) => {
      if (i > 0) groups.push([])
      if (text) groups[groups.length - 1].push({ text, kind: t.kind })
    })
  }
  return groups
}

/**
 * Font size and padding per size. The size fits the longest line to the box
 * (container query units: the box's width over the line's characters at a
 * monospace advance of 0.61em), between a readable floor and a ceiling;
 * below the floor the lines wrap rather than scroll out of view.
 */
const FIT = {
  // The screen's ceiling follows its height too, so a projector's 720 px fits the code without a scroll.
  screen: { min: 15, max: 'min(28px, 3.3vh)', pad: 28, cls: 'px-7 py-[clamp(14px,2.6vh,24px)]' },
  phone: { min: 12, max: '14px', pad: 14, cls: 'px-4 py-3' },
} as const

export function fitStyle(size: Size, chars: number, max: string = FIT[size].max): React.CSSProperties {
  const f = FIT[size]
  return { fontSize: `clamp(${f.min}px, calc((100cqi - ${f.pad * 2 + 2}px) / ${(chars * 0.61).toFixed(2)}), ${max})` }
}

/** Code as a list of rows (spot the bug, order the lines) stays smaller on the screen: up to 12 rows must fit the stage. */
export const ROWS_MAX = 'min(23px, 2.75vh)'
export const rowsFit = (size: Size, chars: number) => fitStyle(size, chars, size === 'screen' ? ROWS_MAX : FIT.phone.max)
/**
 * The screen's rows also shrink with the stage's height, so a dozen of them
 * (the fix and the why too, at the reveal) fit above the cue on a 768 px
 * projector: about 380 px go to the chrome, the title and the cue; a row is
 * 1.9 of its font tall with its padding. Never under 13 px.
 */
const rowsTall = (rows: number) => `min(${ROWS_MAX}, max(13px, calc((100dvh - 380px) / ${(Math.max(1, rows) * 1.9).toFixed(1)})))`
const ROW = { screen: 'gap-4 px-4 py-[clamp(2px,0.5vh,4px)]', phone: 'min-h-11 gap-2 px-3 py-2' } as const
const ROWS_GAP = { screen: 'space-y-[clamp(4px,0.8vh,8px)]', phone: 'space-y-2' } as const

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
  const coloured = blankParts(code)
  const phone = size === 'phone'
  const pre = useRef<HTMLPreElement>(null)
  // A phone's code doesn't wrap (it scrolls sideways): keep the gap the next chip fills in view.
  useEffect(() => {
    const box = pre.current
    const gap = active === undefined ? null : box?.querySelector<HTMLElement>(`[data-gap="${active}"]`)
    if (!box || !gap || box.scrollWidth <= box.clientWidth) return
    const left = gap.offsetLeft - 16
    const right = gap.offsetLeft + gap.offsetWidth + 16
    if (left < box.scrollLeft || right > box.scrollLeft + box.clientWidth) box.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
  }, [active])
  // Fit to the longest line as it will show: each gap as wide as what fills it (5ch at least, plus its padding).
  const shown = parts.map((p, i) => p + (i < parts.length - 1 ? 'x'.repeat(Math.max(5, (filled[i] ?? '').length) + 2) : '')).join('')
  return (
    <div className={cn('@container min-w-0', className)}>
    <pre
      ref={pre}
      // A phone: no wrapping (a wrapped line of code reads as two), so below the font's floor it scrolls sideways.
      className={cn(PRE, 'leading-[1.9]', FIT[size].cls, phone && 'relative overflow-x-auto overscroll-x-contain whitespace-pre [overflow-wrap:normal]')}
      style={fitStyle(size, longestLine(shown))}
      tabIndex={phone ? 0 : undefined}
      aria-label={phone ? 'The code' : undefined}
    >
      <code>
        {parts.map((_, i) => {
          const last = i === parts.length - 1
          const t = filled[i]
          const gap = (
            <span
              data-gap={i}
              className={cn(
                'mx-0.5 inline-block min-w-[5ch] rounded-[6px] border-2 px-2 text-center align-baseline leading-[1.35] transition-colors duration-200',
                t ? (right ? 'border-matcha bg-matcha/[0.14] text-ink' : 'border-ink/40 bg-fill text-ink') : 'border-dashed border-ink/40 text-ink-muted',
                active === i && !t && 'gb-gap-pulse border-solid border-ink bg-paper text-ink',
              )}
            >
              {t || (parts.length > 2 ? i + 1 : '?')}
            </span>
          )
          return (
            <span key={i}>
              <Spans tokens={coloured[i] ?? []} />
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
    // No code: a plain four-option quiz, the tiles two by two across the stage.
    if (!code.trim()) {
      return (
        <ul className="grid max-w-[96rem] grid-cols-2 gap-4">
          {a.options.map((o, i) => (
            <li key={i} className={cn('flex min-h-[clamp(72px,14vh,128px)] items-center gap-6 rounded-[16px] border-2 py-3 pl-4 pr-8', tileFor(i).tile)}>
              <OptionKey i={i} size="row" />
              <span className="text-[clamp(26px,2vw,40px)] font-medium leading-snug tracking-[-0.01em] text-ink text-balance">{o}</span>
            </li>
          ))}
        </ul>
      )
    }
    return (
      <div className={cn('grid max-w-[96rem] items-start gap-10', longestLine(code) > 40 ? 'grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]')}>
        <CodeBlock code={code} size="screen" />
        <ul className="grid grid-cols-1 gap-3">
          {a.options.map((o, i) => (
            <li key={i} className={cn('flex min-h-[clamp(52px,8vh,72px)] items-center gap-5 rounded-[16px] border-2 py-2 pl-3 pr-6', tileFor(i).tile)}>
              <OptionKey i={i} size="row" />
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
        <ul aria-label="Chips on every phone" className="mt-[clamp(12px,2.4vh,24px)] flex flex-wrap gap-3">
          {f.chips.map(c => (
            <li key={c} className={cn(CHIP_FLAT, 'h-[clamp(44px,7vh,56px)] px-6', c.trim().length === 1 ? 'min-w-[clamp(56px,4.4vw,72px)] text-[clamp(26px,1.8vw,34px)] font-medium' : 'text-[clamp(19px,1.25vw,24px)]')}>
              {c}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * The share that got it, as a small badge on the right answer (the shared
 * screen's reveal): "61% right". The arcade look gilds it and pops coins.
 */
export function RightBadge({ activity: a, className }: { activity: PublicActivity; className?: string }) {
  const { answered = a.answered, pct: tallied = 0 } = a.tally ?? {}
  const pct = a.kind === 'predict' ? revealPct(a.counts, predictPublic(a.config).answer, tallied) : tallied
  const label = a.kind === 'guess' ? 'within 10%' : a.kind === 'bug' ? 'found it' : 'right'
  return (
    <span className={cn('meet-right-pct hud relative inline-flex h-8 items-center gap-2 whitespace-nowrap text-[clamp(18px,1.3vw,24px)] text-matcha-text', className)}>
      {answered > 0 && pct > 0 && <PixelCoin size={20} className="meet-arcade-only" />}
      {answered ? `${pct}% ${label}` : `Nobody ${a.kind === 'guess' ? 'guessed' : 'answered'}`}
      {answered > 0 && pct > 0 && <CoinBurst className="left-1/2 top-1/2" spread={110} count={8} fan="left" />}
    </span>
  )
}

/**
 * The score: % right and how many of how many. Just the number: the shared
 * screen puts it beside the question (ResultsHero), each phone has its own
 * verdict line, and Kers reacts in his corner.
 */
export function QuizScore({ activity: a, size, className }: { activity: PublicActivity; size: Size; className?: string }) {
  const label = a.kind === 'guess' ? 'within 10%' : 'got it right'
  const { correct = 0, answered = a.answered, pct: tallied = 0 } = a.tally ?? {}
  // Predict: the right tile's own share, so the score and the tile never disagree by a rounding.
  const pct = a.kind === 'predict' ? revealPct(a.counts, predictPublic(a.config).answer, tallied) : tallied
  const screen = size === 'screen'
  return (
    <p className={cn('num shrink-0 tracking-[-0.04em] text-ink', screen ? 'text-[clamp(44px,min(4.4vw,8vh),84px)] leading-[0.95]' : 'text-[26px] font-semibold', className)}>
      {answered ? `${pct}%` : '–'}
      <span className={cn('block font-sans font-normal tracking-normal text-ink-muted', screen ? 'mt-2 text-[16px]' : 'text-[14px]')}>
        {label} · <span className="tabular">{correct} of {answered}</span>
      </span>
    </p>
  )
}

/**
 * A quiz stage once it has closed: the score, then the right answer. A
 * phone gets PhoneReveal, `mine` (what this person picked) marked there.
 */
export function StageReveal({ activity: a, size, mine = null, scored = true }: { activity: PublicActivity; size: Size; mine?: Record<string, unknown> | null; /** False: the score is drawn elsewhere (the screen's title row). */ scored?: boolean }) {
  const screen = size === 'screen'
  if (!screen) return <PhoneReveal activity={a} mine={mine} />
  const score = scored ? <QuizScore activity={a} size={size} /> : null
  if (a.kind === 'bug') return <BugReveal activity={a} mine={mine} />
  if (a.kind === 'order') return <OrderReveal activity={a} size={size} mine={mine} score={score} />
  if (a.kind === 'guess') return <GuessReveal activity={a} size={size} mine={mine} score={score} />
  if (a.kind === 'predict') {
    const { answer } = predictPublic(a.config)
    return (
      <div className="flex min-h-0 flex-col gap-[clamp(12px,2.6vh,32px)]">
        {score}
        {/* Just the tiles, the right one marked (the code was on the question slide). */}
        <div className="max-w-[88rem]"><PollResultTiles activity={a} size={size} correct={answer} /></div>
      </div>
    )
  }
  const f = fillPublic(a.config)
  return (
    <div className="flex min-h-0 flex-col gap-[clamp(12px,3vh,32px)]">
      {score}
      <BlankCode code={f.code} size={size} filled={f.answers ?? []} right className="max-w-[80rem]" />
    </div>
  )
}

/**
 * A quiz's answer on a phone, compact: only what the answer is. They saw
 * the code on the question and the verdict sits above this, so: predict,
 * the result rows (yours marked); bug, the line and its fix; order, the
 * right order; fill, the right words; guess, the strip with the answer and
 * yours.
 */
function PhoneReveal({ activity: a, mine }: { activity: PublicActivity; mine: Record<string, unknown> | null }) {
  const rows = (lines: string[], chars: number, body: React.ReactNode) => (
    <div className="@container min-w-0">
      <ol aria-label="The answer" className={cn('font-mono leading-[1.5] text-ink [tab-size:2]', ROWS_GAP.phone)} style={rowsFit('phone', Math.max(10, chars, ...lines.map(l => l.length)) + 5)}>{body}</ol>
    </div>
  )
  if (a.kind === 'predict') {
    const { answer } = predictPublic(a.config)
    return <PollResultTiles activity={a} size="phone" correct={answer} mine={typeof mine?.option === 'number' ? mine.option : null} />
  }
  if (a.kind === 'bug') {
    const c = bugConfig(a.config)
    const line = c.answer !== null ? codeLines(c.code)[c.answer - 1] ?? '' : ''
    if (c.answer === null) return null
    const indent = line.match(/^\s*/)?.[0] ?? ''
    return rows([line.trim(), c.fix ?? ''], 0, (
      <>
        <li><PieceRow text={line.trim()} size="phone" n={c.answer} tone="bug"><span className="shrink-0 self-center font-sans text-[12px] text-vermillion-text">bug</span></PieceRow></li>
        {c.fix && <li><PieceRow text={(indent + c.fix).trim()} size="phone" n="+" tone="right"><span className="shrink-0 self-center font-sans text-[12px] text-matcha-text">fix</span></PieceRow></li>}
      </>
    ))
  }
  if (a.kind === 'order') {
    const lines = orderPublic(a.config).lines ?? []
    return rows(lines, 0, lines.map((l, i) => <li key={i}><PieceRow text={l} size="phone" n={i + 1} tone="right" /></li>))
  }
  if (a.kind === 'fill') {
    const answers = fillPublic(a.config).answers ?? []
    return (
      <ol aria-label="The right words" className="flex flex-wrap gap-2">
        {answers.map((w, i) => (
          <li key={i} className={cn('inline-flex min-h-11 items-center gap-2 rounded-[12px] border-2 border-matcha/60 bg-matcha/[0.12] px-3 font-mono text-ink', w.trim().length === 1 ? 'min-w-11 justify-center text-[24px] font-medium' : 'text-[16px]')}>
            {answers.length > 1 && <span className="font-sans text-[13px] tabular text-ink-muted">{i + 1}</span>}
            {w}
          </li>
        ))}
      </ol>
    )
  }
  // Guess: the strip says it all; one line with the answer and yours.
  const g = guessConfig(a.config)
  const own = typeof mine?.value === 'number' ? mine.value : null
  const st = guessStats(a.guesses ?? [], g.answer)
  return (
    <div>
      <p className="text-[16px] text-ink-soft">
        Answer <span className="num font-semibold text-ink tabular">{withUnit(g.answer, g.unit)}</span>
        {own !== null && <>{' · '}yours <span className="num text-ink tabular">{withUnit(own, g.unit)}</span></>}
      </p>
      <GuessStrip min={g.min} max={g.max} unit={g.unit} size="phone" guesses={a.guesses ?? []} answer={g.answer} median={st.median} closest={st.closest} mine={own} className="mt-2" />
    </div>
  )
}

// ─── Spot the bug ─────────────────────────────────────────────────────────

/** A code line as a raised key: it reads as something to tap (phones only; the screen's lines don't press). */
const KEY_LINE = 'meet-keycap rounded-[8px] border-2 border-ink/15 border-b-[4px] bg-paper'

/**
 * Numbered code lines. On the shared screen: one code panel, a line-number
 * gutter and hairlines between rows; at the reveal (`answer`) the bug's row
 * takes a red tint and a 4px red gutter mark with its fix right under it in
 * green, each line's share of the taps sits right in mono (`counts`), and
 * the bug's line carries `badge`. On a phone while open, `onPick` makes each
 * line a key to tap (one tap locks it); `picked` marks this phone's own.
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
  badge,
  why,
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
  /** The reveal on the screen: the share that found it, on the bug's line. */
  badge?: React.ReactNode
  /** The reveal on the screen: why, under the fix. */
  why?: string
  className?: string
}) {
  const lines = codeLines(code)
  const screen = size === 'screen'
  const reveal = answer !== null
  const taps = counts ?? []
  const total = taps.reduce((n, c) => n + (c || 0), 0)
  // Room for the gutter (and the reveal's share) beside the longest line.
  const chars = Math.max(longestLine(code), fix ? fix.length : 0) + (screen ? 12 : 5)

  if (screen) {
    const gutter = 'w-[4ch] shrink-0 self-stretch border-r border-border pr-3 text-right tabular-nums'
    const row = 'flex items-start gap-4 pr-4 py-[clamp(2px,0.6vh,6px)]'
    return (
      <div className={cn('@container min-w-0', className)}>
        <ol className="overflow-hidden rounded-(--radius-card) border border-border bg-sumi font-mono leading-[1.5] text-ink [tab-size:2]" style={fitStyle(size, chars, rowsTall(lines.length + (reveal ? (fix ? 1 : 0) + (why ? 1.4 : 0) : 0)))}>
          {lines.map((l, i) => {
            const n = i + 1
            const bug = reveal && n === answer
            const mine = picked === n
            const share = total ? Math.round(((taps[i] ?? 0) / total) * 100) : 0
            return (
              <li key={i} className="border-t border-border first:border-t-0">
                <div className={cn(row, bug && 'bg-vermillion/[0.12] shadow-[inset_4px_0_0_var(--color-vermillion)]')}>
                  <span aria-hidden className={cn(gutter, bug ? 'text-vermillion-text' : 'text-ink-muted')}>{n}</span>
                  {bug && <span className="sr-only">The bug, line {n}: </span>}
                  <code className="min-w-0 flex-1 whitespace-pre-wrap pl-[2ch] [overflow-wrap:anywhere] [text-indent:-2ch]"><Highlighted code={l} /></code>
                  {mine && reveal && <span className="shrink-0 self-center font-sans text-[0.75em] text-ink-soft">you</span>}
                  {bug && badge ? (
                    <span className="relative shrink-0 self-center font-sans">{badge}</span>
                  ) : reveal && share > 0 ? (
                    <span className="w-[4ch] shrink-0 self-center text-right text-[0.8em] tabular-nums text-ink-muted" aria-label={`${share}% tapped it`}>{share}%</span>
                  ) : null}
                </div>
                {bug && fix && (
                  <div className={cn(row, 'border-t border-border bg-matcha/[0.12] shadow-[inset_4px_0_0_var(--color-matcha)]')}>
                    <span aria-hidden className={cn(gutter, 'text-matcha-text')}>+</span>
                    <code className="min-w-0 flex-1 whitespace-pre-wrap pl-[2ch] [overflow-wrap:anywhere] [text-indent:-2ch]"><span className="sr-only">The fix: </span><Highlighted code={(l.match(/^\s*/)?.[0] ?? '') + fix} /></code>
                  </div>
                )}
                {bug && why && <p className="border-t border-border py-2 pl-[6ch] pr-4 font-sans text-[0.8em] leading-snug text-ink-soft text-pretty">{why}</p>}
              </li>
            )
          })}
        </ol>
      </div>
    )
  }

  const row = cn('flex w-full items-start text-left', ROW.phone)
  return (
    <div className={cn('@container min-w-0', className)}>
      <ol className={cn('font-mono leading-[1.5] text-ink [tab-size:2]', ROWS_GAP.phone)} style={rowsFit(size, chars)}>
        {lines.map((l, i) => {
          const n = i + 1
          if (!l.trim()) return <li key={i} aria-hidden className="h-2" />
          const mine = picked === n
          // A comment keeps its number (answers count lines as written) but is never a key: quiet, not pressable.
          const note = !tappable(lines, n)
          const body = (
            <>
              <span aria-hidden className={cn('w-[2ch] shrink-0 text-right tabular-nums', mine ? 'text-ink' : 'text-ink-muted')}>{n}</span>
              <code className="min-w-0 flex-1 whitespace-pre-wrap pl-[2ch] [overflow-wrap:anywhere] [text-indent:-2ch]"><Highlighted code={l} /></code>
            </>
          )
          return (
            <li key={i}>
              {onPick && !note ? (
                <button
                  type="button"
                  onClick={() => onPick(n)}
                  aria-pressed={mine}
                  aria-disabled={locked && !mine ? true : undefined}
                  aria-label={`Line ${n}: ${l.trim()}`}
                  className={cn(row, KEY_LINE, 'transition-[opacity,background-color,border-color] duration-200 ease-(--motion-out)', !locked && 'press-sm', mine && 'gb-lock border-ink/70 border-b-2 bg-fill', locked && !mine && 'opacity-55', locked && 'cursor-default')}
                >
                  {body}
                </button>
              ) : (
                <div className={cn(row, note ? 'min-h-0 border-x-2 border-transparent text-ink-muted' : 'rounded-[8px] border border-border')}>{body}</div>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function BugReveal({ activity: a, mine }: { activity: PublicActivity; mine: Record<string, unknown> | null }) {
  const c = bugConfig(a.config)
  const picked = typeof mine?.line === 'number' ? mine.line : null
  // The shared screen: one thing, the code panel; the share that found it and the why sit on the bug and its fix.
  // min-h-0 and its own scroll: never under the cue, even on a short screen.
  return <div className="min-h-0 max-w-[80rem] overflow-y-auto"><BugLines code={c.code} size="screen" answer={c.answer} fix={c.fix} counts={a.counts} picked={picked} badge={<RightBadge activity={a} />} why={c.why} /></div>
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
export function PieceRow({ text, size, n, tone, children, className }: { text: string; size: Size; n?: number | string; tone?: 'right' | 'bug' | 'decoy' | 'flat' | 'key'; children?: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'flex w-full items-start text-left',
        ROW[size],
        tone === 'right' ? 'rounded-[8px] border border-matcha/50 bg-matcha/[0.12]' : tone === 'bug' ? 'rounded-[8px] border border-vermillion/60 bg-vermillion/[0.12]' : tone === 'decoy' ? 'rounded-[8px] border border-dashed border-ink/25' : tone === 'flat' ? 'rounded-[8px] border border-border-strong' : KEY_LINE,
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
        {pieces.map((p, i) => <li key={i}><PieceRow text={p} size={size} tone={size === 'screen' ? 'flat' : 'key'} /></li>)}
      </ul>
    </div>
  )
}

function OrderReveal({ activity: a, size, mine, score }: { activity: PublicActivity; size: Size; mine: Record<string, unknown> | null; score: React.ReactNode }) {
  const screen = size === 'screen'
  const o = orderPublic(a.config)
  const lines = o.lines ?? []
  const sent = Array.isArray(mine?.lines) ? (mine.lines as unknown[]).map(String) : null
  const right = !!sent && sent.length === lines.length && lines.every((l, i) => l === sent[i])
  return (
    <RevealLayout size={size} score={score} side={sent && <p className="text-footnote text-ink-soft">Your order: {right ? 'right.' : 'not quite.'}</p>}>
      <div className="@container min-w-0">
        <ol className={cn('font-mono leading-[1.5] text-ink [tab-size:2]', ROWS_GAP[size])} style={rowsFit(size, maxChars([...lines, o.decoy ?? '']) + 10)}>
          {lines.map((l, i) => <li key={i}><PieceRow text={l} size={size} n={i + 1} tone="right" /></li>)}
          {o.decoy && (
            <li className={screen ? 'pt-2' : 'pt-1'}>
              <PieceRow text={o.decoy} size={size} n="×" tone="decoy">
                <span className={cn('shrink-0 self-center font-sans text-ink-soft', screen ? 'text-[16px]' : 'text-[12px]')}>decoy</span>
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
  if (!score && !side) return <div className="max-w-[72rem]">{children}</div>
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
  const markLabel = cn('absolute -translate-x-1/2 whitespace-nowrap font-sans', screen ? 'text-[16px]' : 'text-[12px]')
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
      <div className={cn('relative rounded-full bg-fill-strong', screen ? 'mt-2 h-2' : 'mt-2 h-1.5')}>
        {mine !== null && <span aria-hidden className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-paper" style={{ left: at(mine) }} />}
      </div>
      <div className={cn('mt-2 flex justify-between font-mono tabular text-ink-muted', screen ? 'text-[16px]' : 'text-[12px]')} aria-hidden>
        <span>{withUnit(min, unit)}</span>
        <span>{withUnit(max, unit)}</span>
      </div>
    </div>
  )
}

function GuessReveal({ activity: a, size, mine, score }: { activity: PublicActivity; size: Size; mine: Record<string, unknown> | null; score: React.ReactNode }) {
  const screen = size === 'screen'
  const g = guessConfig(a.config)
  const guesses = a.guesses ?? []
  const st = guessStats(guesses, g.answer)
  const own = typeof mine?.value === 'number' ? mine.value : null
  const ownClosest = own !== null && st.closest.includes(own)
  const stat = (label: string, value: string, tone?: 'answer' | 'closest') => (
    <div className={cn('min-w-0 rounded-(--radius-card) border', screen ? 'px-6 py-4' : 'px-3 py-2', tone === 'closest' ? 'border-matcha/30 bg-matcha/[0.08]' : tone === 'answer' ? 'border-saffron-fill/60' : 'border-border')}>
      <p className={cn('text-ink-muted', screen ? 'text-[16px]' : 'text-[12px]')}>{label}</p>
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
    <RevealLayout size={size} score={score}>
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
