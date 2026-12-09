'use client'

import { cn } from '@/lib/utils/cn'
import type { PublicActivity } from '@/lib/meet/activity'
import { fillPublic, predictPublic, quizVerdict, splitBlanks } from '@/lib/meet/bossStages'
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

function fitStyle(size: Size, chars: number): React.CSSProperties {
  const f = FIT[size]
  return { fontSize: `clamp(${f.min}px, calc((100cqi - ${f.pad * 2 + 2}px) / ${(chars * 0.61).toFixed(2)}), ${f.max}px)` }
}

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
export function QuizScore({ activity: a, size, pct: shown }: { activity: PublicActivity; size: Size; /** The right tile's own share, so the score and the tile never disagree by a rounding. */ pct?: number }) {
  const { correct = 0, answered = a.answered, pct: tallied = 0 } = a.tally ?? {}
  const pct = shown ?? tallied
  const screen = size === 'screen'
  return (
    <div className={cn('flex items-center', screen ? 'gap-8' : 'gap-4')}>
      <p className={cn('num shrink-0 tracking-[-0.04em] text-ink', screen ? 'text-[clamp(64px,5vw,96px)] leading-[0.95]' : 'text-[26px] font-semibold')}>
        {answered ? `${pct}%` : '–'}
        <span className={cn('block font-mono font-normal uppercase tracking-[0.14em] text-ink-muted', screen ? 'mt-2 text-[13px]' : 'text-[12px]')}>
          got it right · <span className="tabular">{correct} of {answered}</span>
        </span>
      </p>
      <p className={cn('rounded-2xl rounded-bl-md border border-border bg-sumi leading-snug text-ink text-pretty', screen ? 'px-5 py-3.5 text-[clamp(19px,1.3vw,24px)] font-medium' : 'px-3.5 py-2 text-[13px]')}>
        <span className="sr-only">Kers: </span>
        {quizVerdict(pct, answered)}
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
