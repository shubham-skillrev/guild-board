'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils/cn'
import type { PublicActivity } from '@/lib/meet/activity'
import { Check } from '@phosphor-icons/react/dist/ssr'
import { Icon } from '@/components/ui/Icon'
import { looksLikeCode } from '@/lib/meet/highlight'
import { cloudRows, fillWidth, PHONE_CLOUD, pollTiles, SCREEN_CLOUD, screenPollColumns, wordToneIndex } from '@/lib/meet/results'
import { OptionKey, OptionShape, tileFor } from '@/components/meet/tiles'
import { CoinBurst } from '@/components/meet/Arcade'

/**
 * Results, drawn the same on the shared screen and on every phone
 * (docs/08-meeting-mode-v2.md, Batch 1). The numbers come from
 * lib/meet/results.ts, which the report image (lib/meet/reportImage.tsx)
 * draws too, so all three agree.
 *
 *   PollResultTiles  the voting tiles: each with its % big, a soft fill to
 *                    that level (none at 0%), the winner ringed in saffron
 *                    once the poll has closed, the phone's own "you picked".
 *                    A phone: always one column, each row shape · text ·
 *                    its % in a fixed column; the right answer a green edge
 *                    and ✓, your own pick a small "YOU" chip, inline
 *   WordCloud        the pastel pills, biggest in the middle row
 */

const EASE = 'ease-(--motion-out)'

/**
 * Soft colour, one hue per cloud word: the guild's own tokens at low alpha
 * (lib/meet/results.ts WORD_TONE_RGB, in the same order). Full class strings
 * (Tailwind scans them).
 */
const PASTELS = [
  { pill: 'bg-indigo-jp/[0.09] border-indigo-jp/20', top: 'bg-indigo-jp/[0.2] border-indigo-jp/45' },
  { pill: 'bg-matcha/[0.09] border-matcha/20', top: 'bg-matcha/[0.2] border-matcha/45' },
  { pill: 'bg-wisteria/[0.09] border-wisteria/20', top: 'bg-wisteria/[0.2] border-wisteria/45' },
  { pill: 'bg-vermillion/[0.07] border-vermillion/20', top: 'bg-vermillion/[0.16] border-vermillion/40' },
] as const

export const wordTone = (word: string) => PASTELS[wordToneIndex(word)]

/**
 * A poll's tiles with their results. `shown` false hides the numbers (the
 * screen's first 8 s); `final` rings the winner (closed). `mine` marks the
 * phone's own vote.
 */
export function PollResultTiles({
  activity,
  size,
  shown = true,
  final = activity.status === 'closed',
  mine = null,
  correct = null,
  columns,
}: {
  activity: Pick<PublicActivity, 'options' | 'counts' | 'status'>
  size: 'screen' | 'phone'
  shown?: boolean
  final?: boolean
  mine?: number | null
  /** A Boss Round predict stage: the right tile, ringed instead of the most picked. */
  correct?: number | null
  /** Force the column count (the predict reveal stacks its tiles beside the code). */
  columns?: number
}) {
  const screen = size === 'screen'
  const { tiles } = pollTiles(activity.options, activity.counts, mine)
  // A phone is too narrow for two columns of results: always one, full width.
  const cols = screen ? columns ?? screenPollColumns(activity.options) : 1
  // The fills grow in from nothing once, on arrival.
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setArmed(true))
    return () => cancelAnimationFrame(id)
  }, [])
  if (!screen) return <PhoneResultRows tiles={tiles} shown={shown} final={final} correct={correct} armed={armed} />
  return (
    <ul className={cn('grid', screen ? 'gap-[clamp(10px,2vh,16px)]' : 'gap-3')} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {tiles.map(t => {
        const tile = tileFor(t.i)
        const quiz = correct !== null
        const ring = final && shown && (quiz ? t.i === correct : t.lead)
        const strong = quiz ? t.i === correct : t.lead
        return (
          <li
            key={t.i}
            className={cn(
              'relative border transition-[box-shadow,border-color] duration-500',
              screen ? 'rounded-[20px] border-2' : 'rounded-[16px] border-2',
              tile.tile,
              ring && (quiz ? 'meet-right border-matcha ring-2 ring-matcha/35' : 'border-saffron ring-2 ring-saffron'),
            )}
          >
            {/* The share fills the tile from the left, in its own colour. 0%: no fill at all. */}
            {shown && fillWidth(t.pct) > 0 && (
              <span aria-hidden className="absolute inset-0 overflow-hidden rounded-[inherit]">
                <span
                  className={cn('absolute inset-0 origin-left transition-transform duration-[900ms] motion-reduce:transition-none', EASE, tile.fill)}
                  style={{ transform: `scaleX(${armed ? fillWidth(t.pct) / 100 : 0})` }}
                />
              </span>
            )}
            {/* The arcade look: coins pop off the right answer on the shared screen. */}
            {ring && quiz && screen && <CoinBurst className="right-28 top-1/2 z-10" spread={140} count={10} />}
            <span className={cn('relative flex items-center', screen ? cn('gap-5 pl-4 pr-8', cols === 3 ? 'min-h-[clamp(84px,14.5vh,132px)]' : cols === 1 ? 'min-h-[clamp(60px,9.5vh,84px)] py-2' : 'min-h-[clamp(72px,12.5vh,112px)]') : 'min-h-16 gap-3 px-4 py-3')}>
              <OptionKey i={t.i} size={cols === 1 ? 'row' : 'screen'} />
              <span className="min-w-0 flex-1">
                <span className={cn('block font-medium leading-snug text-ink text-balance', screen ? 'text-[clamp(21px,1.35vw,26px)] tracking-[-0.015em]' : 'text-[15px]')}>{t.label}</span>
                {(t.mine || (ring && quiz)) && (
                  <span className="mt-1 block text-[16px] text-ink-muted">
                    {[ring && quiz ? 'Right answer' : '', t.mine ? 'you picked' : ''].filter(Boolean).join(' · ')}
                  </span>
                )}
              </span>
              <span
                className={cn(
                  'num shrink-0 tracking-[-0.03em] transition-opacity duration-500 ease-(--motion-out)',
                  screen ? 'text-[clamp(28px,2vw,40px)]' : 'text-[24px]',
                  shown ? 'opacity-100' : 'opacity-0',
                  strong && shown ? 'font-semibold text-ink' : 'text-ink-soft',
                  ring && quiz && 'meet-right-pct',
                )}
              >
                {t.pct}%
              </span>
            </span>
            {ring && !quiz && <span className="sr-only">Most votes</span>}
          </li>
        )
      })}
    </ul>
  )
}

/** A phone's results: one row per option, the % in its own column, never under the text. */
function PhoneResultRows({ tiles, shown, final, correct, armed }: { tiles: ReturnType<typeof pollTiles>['tiles']; shown: boolean; final: boolean; correct: number | null; armed: boolean }) {
  const quiz = correct !== null
  return (
    <ul className="grid gap-2">
      {tiles.map(t => {
        const tile = tileFor(t.i)
        const right = quiz && final && t.i === correct
        const lead = !quiz && final && shown && t.lead
        return (
          <li key={t.i} className={cn('relative rounded-[12px] border-2', tile.tile, right && 'meet-right border-matcha ring-2 ring-matcha/35', lead && 'border-saffron ring-2 ring-saffron')}>
            {shown && fillWidth(t.pct) > 0 && (
              <span aria-hidden className="absolute inset-0 overflow-hidden rounded-[inherit]">
                <span className={cn('absolute inset-0 origin-left transition-transform duration-[900ms] motion-reduce:transition-none', EASE, tile.fill)} style={{ transform: `scaleX(${armed ? fillWidth(t.pct) / 100 : 0})` }} />
              </span>
            )}
            <span className="relative flex min-h-14 items-center gap-3 py-2 pl-3 pr-3">
              <OptionShape i={t.i} size={20} className="meet-classic-only" />
              <OptionKey i={t.i} size="phone" className="meet-arcade-only" />
              <span className="min-w-0 flex-1 text-[16px] font-medium leading-snug text-ink [overflow-wrap:anywhere]">
                <span className={cn(quiz && looksLikeCode(t.label) && 'font-mono text-[15px]')}>{t.label}</span>
                {t.mine && <span className="meet-label ml-2 inline-flex h-5 items-center rounded-[4px] border border-border-strong px-1 align-[2px] text-[12px] leading-none text-ink-soft">you</span>}
                {right && <span className="sr-only">, the right answer</span>}
                {lead && <span className="sr-only">, most votes</span>}
              </span>
              <span className={cn('flex w-16 shrink-0 items-center justify-end gap-1 transition-opacity duration-500 ease-(--motion-out)', shown ? 'opacity-100' : 'opacity-0')}>
                {right && <Icon icon={Check} size="sm" weight="bold" className="text-matcha-text" />}
                <span className={cn('num tabular text-[18px] tracking-[-0.02em]', right ? 'meet-right-pct font-semibold text-ink' : lead ? 'font-semibold text-ink' : 'text-ink-soft')}>{t.pct}%</span>
              </span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * The word cloud: rows laid out by lib/meet/results.ts cloudRows, the
 * biggest word in the middle, each word in its own pastel. The same on the
 * screen and on a phone, just smaller there.
 */
export function WordCloud({ activity, size = 'screen', onPick }: { activity: Pick<PublicActivity, 'words'>; size?: 'screen' | 'phone'; /** The presenter's moderation: tapping a word hides it. */ onPick?: (word: string) => void }) {
  const words = activity.words ?? []
  const screen = size === 'screen'
  const sizes = screen ? SCREEN_CLOUD : PHONE_CLOUD
  const box = useRef<HTMLDivElement>(null)
  const [dim, setDim] = useState(screen ? { w: 1600, h: 480 } : { w: 360, h: 0 })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setDim({ w: e.contentRect.width, h: screen ? e.contentRect.height : 0 }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [screen])

  if (!words.length) {
    return (
      <div ref={box} className={cn('flex items-center justify-center', screen ? 'min-h-0 flex-1' : 'py-6')}>
        <p className={cn('text-ink-muted', screen ? 'text-[20px]' : 'text-footnote')}>{screen ? 'Waiting for the first word… someone always types “coffee”.' : 'No words this time.'}</p>
      </div>
    )
  }
  const { rows, scale } = cloudRows(words, dim.w, dim.h, sizes)
  const leader = words[0]
  // One list, rows split by full-width breaks: a word that changes row moves
  // rather than re-mounting, so only a new word plays its landing.
  return (
    <div ref={box} className={cn('flex flex-col justify-center', screen ? 'min-h-0 flex-1 overflow-hidden' : 'w-full')}>
      <ul aria-label={screen ? 'Words so far' : 'Words'} className={cn('flex flex-wrap items-center justify-center', screen ? 'gap-3' : 'gap-2')}>
        {rows.flatMap((row, r) => [
          ...(r > 0 ? [<li key={`row-${r}`} aria-hidden className="h-0 basis-full" />] : []),
          ...row.map(({ w, size: px }) => {
            const weight = (px - sizes.min) / (sizes.max - sizes.min)
            const top = w.word === leader.word && leader.n > 1
            const tone = wordTone(w.word)
            return (
              <li
                key={w.word}
                className={cn(
                  'meet-word gb-word-land whitespace-nowrap rounded-full border px-[0.6em] py-[0.14em] leading-[1.15] tracking-[-0.02em] transition-[background-color,color,border-color] duration-700 motion-reduce:transition-none',
                  EASE,
                  top
                    ? cn(tone.top, 'meet-word-top font-semibold text-ink')
                    : weight > 0.45
                      ? cn(tone.pill, 'font-semibold text-ink')
                      : weight > 0.15
                        ? cn(tone.pill, 'font-medium text-ink')
                        : cn(tone.pill, 'text-ink-soft'),
                )}
                style={{ fontSize: `${Math.round(px * scale)}px` }}
              >
                {onPick ? (
                  <button type="button" onClick={() => onPick(w.word)} title="Hide this word" className="cursor-pointer decoration-ink-muted/70 decoration-2 hover:line-through focus-visible:line-through">
                    {w.word}
                    <span className="sr-only">{w.n > 1 ? ` (${w.n})` : ''}, hide it</span>
                  </button>
                ) : (
                  <>
                    {w.word}
                    {w.n > 1 && <span className="sr-only"> ({w.n})</span>}
                  </>
                )}
              </li>
            )
          }),
        ])}
      </ul>
    </div>
  )
}
