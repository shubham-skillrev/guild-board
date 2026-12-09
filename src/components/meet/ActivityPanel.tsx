'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Bug, ChartBar, CloudSun, Code, Eye, ListNumbers, Play, PuzzlePiece, Target } from '@phosphor-icons/react/dist/ssr'
import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { cn } from '@/lib/utils/cn'
import { pollRevealed, type PublicActivity, type RoomKind } from '@/lib/meet/activity'
import { bossProblem, bossVerdict } from '@/lib/meet/boss'
import { activityKeyFor, type MeetingState, type Segment } from '@/lib/meeting'
import { PollResultTiles, WordCloud } from '@/components/meet/Results'
import { CountdownRing, useCountdown } from '@/components/meet/CountdownRing'
import { EXTEND_S } from '@/lib/meet/timer'
import { isQuiz } from '@/lib/meet/bossStages'
import { StageQuestion, StageReveal } from '@/components/meet/BossStages'
import { HiddenWords } from '@/components/meet/RoomExtras'
import { prefersReducedMotion } from '@/lib/a11y/motionPreference'
import { AnswerMeter } from '@/components/meet/AnswerMeter'
import { VerdictBanner } from '@/components/meet/PhoneFun'
import { PointsLine } from '@/components/meet/Scoreboard'
import type { MyScore } from '@/lib/meet/scoring'
import { pollVerdictFor, quizVerdictFor } from '@/lib/meet/phoneFun'
import { bugConfig, fillPublic, gradeGuess, guessConfig, predictPublic, QUIZ_LABELS } from '@/lib/meet/bossStages'
import { orderPublic } from '@/components/meet/BossStages'
import { revealPct } from '@/lib/meet/results'

export const KIND_NAME: Record<RoomKind, string> = { poll: 'Poll', cloud: 'Word cloud', boss: 'Boss Round', predict: 'Predict the output', fill: 'Fill the blank', ...QUIZ_LABELS }
const KIND_ICON: Record<RoomKind, PhosphorIcon> = { poll: ChartBar, cloud: CloudSun, boss: Code, predict: Eye, fill: PuzzlePiece, bug: Bug, guess: Target, order: ListNumbers }
/** The presenter's close button, by kind. */
export const CLOSE_LABEL: Record<RoomKind, string> = { poll: 'Close voting', cloud: 'Close the cloud', boss: 'Close the round', predict: 'Close answers', fill: 'Close answers', bug: 'Close answers', guess: 'Close answers', order: 'Close answers' }
const EASE = 'ease-[cubic-bezier(0.23,1,0.32,1)]'

type Call = (action: string, payload?: Record<string, unknown>, done?: string) => Promise<unknown>

/** The presenter's word-cloud moderation (migration 051): tap a word to hide it, bring hidden ones back. */
export interface Moderation {
  hidden: string[]
  hide: (word: string) => void
  unhide: (word: string) => void
  busy?: boolean
}

/** The cloud, with the presenter's moderation when there is one. */
function ScreenCloud({ activity, moderation }: { activity: PublicActivity; moderation?: Moderation | null }) {
  return (
    <>
      <WordCloud activity={activity} onPick={moderation?.hide} />
      {moderation && <HiddenWords words={moderation.hidden} onUnhide={moderation.unhide} busy={moderation.busy} />}
    </>
  )
}

/** The slide's activity, if it has one (any status): an activity slide's own, a results slide's `of`. */
export function segmentActivity(state: MeetingState, segment: Segment): PublicActivity | null {
  const a = state.room?.activity
  return a && a.segmentId === activityKeyFor(state.meeting.agenda, segment.id) ? a : null
}

/**
 * An activity's results on a phone (or a laptop in the room), once it has
 * opened: the same renderers as the shared screen (components/meet/Results.tsx).
 * Poll: the voting tiles with their % and fill, the winner ringed once
 * closed, and this person's own vote marked "you picked" (`mine`). Cloud:
 * the same pastel cloud, smaller. Boss: the pass rate and Kers' verdict.
 */
export function ActivityResults({ activity: a, mine = null, mineValue = null, score = null }: { activity: PublicActivity; mine?: number | null; mineValue?: Record<string, unknown> | null; score?: MyScore['last'] }) {
  const name = KIND_NAME[a.kind]
  const votes = (a.counts ?? []).reduce((n, c) => n + c, 0)
  const { passed = 0, trying = 0, pct = 0 } = a.tally ?? {}
  const summary =
    a.kind === 'poll' ? `${votes} ${votes === 1 ? 'vote' : 'votes'}`
    : a.kind === 'cloud' ? `${a.answered} ${a.answered === 1 ? 'person' : 'people'} · ${a.total} ${a.total === 1 ? 'word' : 'words'}`
    : isQuiz(a.kind) ? `${a.answered} answered`
    : `${passed} of ${trying} passed`
  // Your own verdict, once it's closed: with the crowd or not (polls), right or not (quizzes).
  const verdict = a.status !== 'closed' ? null
    : a.kind === 'poll' ? pollVerdictFor(mine, a.counts ?? [])
    : isQuiz(a.kind) ? quizVerdictFor(rightFor(a, mineValue), revealPct(a.counts, a.kind === 'predict' ? predictPublic(a.config).answer : null, (a.tally ?? {}).pct ?? 0), a.answered)
    : null
  return (
    <section aria-label={`${name} results`}>
      {verdict && <VerdictBanner verdict={verdict} points={score?.points} className="mb-5" />}
      {!verdict && score && a.status === 'closed' && <PointsLine last={score} className="mb-5" />}
      <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
        <Icon icon={KIND_ICON[a.kind]} size="sm" />
        <span>{a.status === 'open' ? 'So far' : 'Results'} · <span className="tabular">{summary}</span></span>
      </p>
      <div className="mt-3">
        {a.kind === 'poll' && <PollResultTiles activity={a} size="phone" mine={mine} />}
        {a.kind === 'cloud' && <WordCloud activity={a} size="phone" />}
        {isQuiz(a.kind) && (a.status === 'closed' ? <StageReveal activity={a} size="phone" mine={mineValue} /> : <p className="text-footnote text-ink-muted">The answer shows when time’s up.</p>)}
        {a.kind === 'boss' && (
          <div className="flex items-center gap-4">
            <p className="num shrink-0 text-[26px] font-semibold tracking-[-0.03em] text-matcha-text">{trying ? `${pct}%` : '–'}</p>
            <p className="rounded-2xl rounded-bl-md border border-border bg-sumi px-3.5 py-2 text-[13px] leading-snug text-ink text-pretty">
              <span className="sr-only">Kers’ verdict: </span>{bossVerdict(pct, trying)}
            </p>
          </div>
        )}
      </div>
    </section>
  )
}

/** Whether this person's answer to a closed quiz was right; null when they didn't answer. */
function rightFor(a: PublicActivity, mine: Record<string, unknown> | null): boolean | null {
  if (!mine) return null
  if (a.kind === 'predict') {
    const { answer } = predictPublic(a.config)
    return typeof mine.option === 'number' && answer !== null ? mine.option === answer : null
  }
  if (a.kind === 'bug') {
    const { answer } = bugConfig(a.config)
    return typeof mine.line === 'number' && answer !== null ? mine.line === answer : null
  }
  if (a.kind === 'guess') {
    const { answer } = guessConfig(a.config)
    return typeof mine.value === 'number' && answer !== null ? gradeGuess(mine.value, answer) : null
  }
  if (a.kind === 'order') {
    const { lines } = orderPublic(a.config)
    const sent = Array.isArray(mine.lines) ? (mine.lines as unknown[]).map(String) : null
    return sent && lines ? sent.length === lines.length && lines.every((l, i) => l === sent[i]) : null
  }
  if (a.kind === 'fill') {
    const f = fillPublic(a.config)
    const tokens = Array.isArray(mine.tokens) ? (mine.tokens as unknown[]).map(String) : null
    if (!tokens || !f.answers) return null
    return f.answers.length === tokens.length && f.answers.every((x, i) => x === tokens[i])
  }
  return null
}

/**
 * An activity slide on the presenter screen (docs/06-meeting-mode.md,
 * "Slides"): the question big, a live state the whole room can read
 * ("Voting open · 12 of 20 answered", ticking), and the answers as they come
 * in: poll options as coloured tiles with a shape each (the same tiles as on
 * every phone; counts hidden for the first 8 s, so the first votes don't
 * steer the rest), the word cloud, or the Boss Round's pass rate.
 *
 * Arriving on the slide opened it (the server, on goto); leaving closes it.
 * While open, the countdown ring (lib/meet/timer.ts) runs beside the state:
 * at zero the screen pulls the room (`onExpire`) and the server closes it.
 * The presenter's one saffron action is always in view: "Close voting" (it
 * moves on to the results slide when that's next; "close now"), with a quiet
 * "+30s" beside it, "Open" if it hasn't opened, "Show results" once closed,
 * with a quiet "Reopen" beside it.
 * Everything here is counts, words and rates: nothing names anyone.
 */
export function ActivityHero({
  activity: a,
  cue,
  participants,
  presenting,
  now,
  call,
  busy,
  onClose,
  onResults,
  onExpire,
  moderation,
}: {
  activity: PublicActivity
  /** The slide's one line under the question. */
  cue?: string | null
  participants: number
  presenting: boolean
  now: () => number
  call: Call
  busy: string | null
  /** Close it: on to the results slide if that's next, else in place. */
  onClose: () => void
  /** Closed: on to its results (null when no results slide follows). */
  onResults?: (() => void) | null
  /** The countdown hit zero: pull the room, so the server closes it. */
  onExpire?: () => void
  /** A word cloud's moderation (the presenter only). */
  moderation?: Moderation | null
}) {
  const t = useTicking(a.status === 'open' && a.kind === 'poll', now)
  const countdown = useCountdown(a, now, onExpire)
  const open = a.status === 'open'
  const ready = a.status === 'ready'
  const problem = a.kind === 'boss' ? bossProblem(a.config) : null
  const verb = a.kind === 'poll' ? 'Voting' : a.kind === 'cloud' ? 'Words' : isQuiz(a.kind) ? 'Answers' : 'The round'
  const unit = a.kind === 'boss' ? 'trying' : 'answered'

  return (
    <section aria-label={KIND_NAME[a.kind]} className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-11 items-center gap-4">
        {countdown && <CountdownRing countdown={countdown} size="screen" />}
        {/* Only the state is live (open / closed), never the running count:
            a counter announcing every answer drowns out the room. */}
        <p
          className={cn(
            'inline-flex h-11 items-center gap-3 rounded-full px-5 font-mono text-[16px] tabular',
            open ? 'bg-matcha/[0.1] text-ink dark:bg-matcha/[0.16]' : 'bg-fill text-ink-soft',
          )}
        >
          {open && (
            <span aria-hidden className="relative flex size-2.5">
              <span className="absolute inset-0 rounded-full bg-matcha opacity-60 motion-safe:animate-ping" />
              <span className="relative size-2.5 rounded-full bg-matcha" />
            </span>
          )}
          <span role="status">{ready ? `${KIND_NAME[a.kind]} · not open yet` : `${verb} ${open ? 'open' : 'closed'}`}</span>
          {!ready && a.kind === 'boss' && (
            <>
              <span aria-hidden className="text-ink-muted">·</span>
              <span>
                <span className="font-semibold text-ink"><Tween value={a.answered} /></span>
                {open ? <> of {participants} {unit}</> : <> {a.kind === 'boss' ? 'tried' : 'answered'}</>}
              </span>
            </>
          )}
        </p>
        {presenting && (
          <div className="ml-auto flex items-center gap-2">
            {open ? (
              <>
              {/* While it's open the slide can't change (lib/meet/slides.ts navBlocked); the close button says how to move on. */}
              {countdown && (
                <Button variant="ghost" disabled={!!busy} onClick={() => call('extend_activity', { activity_id: a.id })} aria-label={`Add ${EXTEND_S} seconds`}>
                  +{EXTEND_S}s
                </Button>
              )}
              <Button size="md" icon={a.kind === 'boss' ? undefined : ArrowRight} disabled={!!busy} onClick={onClose} className="h-12! px-6! text-[17px]!">
                {CLOSE_LABEL[a.kind]}
                {onResults !== undefined && <span className="sr-only">, then show the results</span>}
              </Button>
              </>
            ) : ready ? (
              <Button icon={Play} disabled={!!busy} onClick={() => call('open_activity', { activity_id: a.id })} className="h-12! px-6! text-[17px]!">
                {busy === 'open_activity' ? 'Opening…' : isQuiz(a.kind) ? 'Open it' : `Open the ${KIND_NAME[a.kind].toLowerCase()}`}
              </Button>
            ) : (
              <>
                <Button variant="ghost" disabled={!!busy} onClick={() => call('open_activity', { activity_id: a.id })}>Reopen</Button>
                {onResults && <Button icon={ArrowRight} onClick={onResults} className="h-12! px-6! text-[17px]!">Show results</Button>}
              </>
            )}
          </div>
        )}
      </div>
      <h1 className="mt-7 max-w-[30ch] text-[clamp(36px,2.7vw,52px)] font-semibold leading-[1.1] tracking-[-0.03em] text-ink text-balance">{a.prompt}</h1>
      {problem ? (
        <p className="mt-3 max-w-[70ch] text-[clamp(17px,1vw,19px)] leading-relaxed text-ink-soft">
          {problem.description} <span className="whitespace-nowrap rounded-(--radius-control) bg-fill px-2 py-0.5 font-mono text-[0.9em] text-ink">{problem.signature}</span>
          <span className="text-ink-muted"> · {problem.cases.length} tests</span>
        </p>
      ) : cue ? (
        <p className="mt-3 text-[clamp(18px,1.15vw,22px)] text-ink-muted">{cue}</p>
      ) : null}
      {/* Only the cloud may shrink to fit (it lays itself out to its box); the rest keep their height and the stage scrolls. */}
      <div className={cn('flex flex-1 flex-col', isQuiz(a.kind) ? 'mt-6' : 'mt-10', a.kind === 'cloud' && 'min-h-0')}>
        {a.kind === 'poll' && <ScreenPoll activity={a} at={t ?? 0} />}
        {a.kind === 'cloud' && <ScreenCloud activity={a} moderation={presenting ? moderation : null} />}
        {isQuiz(a.kind) && (a.status === 'closed' ? <StageReveal activity={a} size="screen" /> : <StageQuestion activity={a} />)}
        {a.kind === 'boss' && <BossTally activity={a} participants={participants} verdict={false} />}
      </div>
      {/* The room waking up, one blob per person: the screen's sign of life while answers land. */}
      {!ready && a.kind !== 'boss' && (
        <AnswerMeter className="mt-6 shrink-0" answered={a.answered} total={participants} seed={a.id} open={open} unit={a.kind === 'cloud' ? 'sent words' : 'answered'} />
      )}
    </section>
  )
}

/**
 * A results slide (docs/06-meeting-mode.md, "Slides"): one activity's
 * results, big, with the slide's cue as the question to talk about. A poll
 * is columns that rise one by one after a short drumroll, the winner popping
 * last; a cloud is the full cloud; the Boss Round is the pass rate and Kers'
 * verdict.
 */
export function ResultsHero({ activity: a, title, cue, participants, moderation }: { activity: PublicActivity; title: string; cue: string | null; participants: number; moderation?: Moderation | null }) {
  return (
    <section aria-label={`${KIND_NAME[a.kind]} results`} className="flex min-h-0 flex-1 flex-col">
      <p className="eyebrow flex items-center gap-2.5">
        <Icon icon={KIND_ICON[a.kind]} size="sm" />
        <span>{a.kind === 'boss' ? 'Results' : isQuiz(a.kind) ? `${KIND_NAME[a.kind]} · the answer` : a.prompt}</span>
        <span aria-hidden className="text-ink-muted">·</span>
        <span className="tabular">{a.answered} {a.kind === 'boss' ? 'tried' : 'answered'}</span>
      </p>
      {isQuiz(a.kind) ? (
        <>
          {/* The question everyone just answered, then what to talk about. */}
          <h1 className="mt-3 max-w-[36ch] text-[clamp(34px,2.5vw,48px)] font-semibold leading-[1.1] tracking-[-0.03em] text-ink text-balance">{a.prompt}</h1>
          {cue && (
            <p className="mt-3 flex max-w-[60ch] items-baseline gap-3 text-[clamp(18px,1.2vw,22px)] text-ink-soft">
              <span className="shrink-0 font-mono text-[0.8em] uppercase tracking-[0.12em] text-ink-muted">Talk</span>
              <span>{cue}</span>
            </p>
          )}
        </>
      ) : (
        <h1 className="mt-3 max-w-[36ch] text-[clamp(34px,2.5vw,48px)] font-semibold leading-[1.1] tracking-[-0.03em] text-ink text-balance">{cue || title}</h1>
      )}
      <div className="mt-8 flex min-h-0 flex-1 flex-col">
        {a.kind === 'poll' && <div className="max-w-[88rem]"><PollResultTiles activity={a} size="screen" final /></div>}
        {a.kind === 'cloud' && <ScreenCloud activity={a} moderation={moderation} />}
        {isQuiz(a.kind) && <StageReveal activity={a} size="screen" />}
        {a.kind === 'boss' && <BossTally activity={a} participants={participants} verdict />}
      </div>
    </section>
  )
}

// ─── Poll: the voting tiles, counts hidden for the first 8 s ───

function ScreenPoll({ activity, at }: { activity: PublicActivity; at: number }) {
  const shown = pollRevealed(activity, at)
  return (
    <div className="max-w-[88rem]">
      <PollResultTiles activity={activity} size="screen" shown={shown} />
    </div>
  )
}

// ─── Boss Round ───

/**
 * The pass rate ("–" until someone passes), and the room as a dot per
 * person: passed, still trying, or watching. Anonymous: the dots are just
 * counts drawn as dots. No clock: Kers' verdict shows once it's closed.
 */
function BossTally({ activity, participants, verdict }: { activity: PublicActivity; participants: number; verdict: boolean }) {
  const { passed = 0, trying = 0, pct = 0, coding, cheers = 0 } = activity.tally ?? {}
  const closed = activity.status === 'closed'
  // "Coding": started typing or ran, not passed yet (an old round's tally has none: those still trying).
  const still = coding ?? Math.max(0, trying - passed)
  const blank = !closed && passed === 0
  const room = Math.max(participants, trying, passed + still, 1)
  const shown = Math.min(room, 60)
  const passedDots = Math.round((passed / room) * shown)
  const tryingDots = Math.round((Math.min(room, passed + still) / room) * shown)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid max-w-[72rem] grid-cols-2 gap-5">
        <div className="flex flex-col rounded-(--radius-card) border border-matcha/20 bg-matcha/[0.06] px-6 pb-6 pt-5 dark:bg-matcha/[0.1]">
          <p className="eyebrow">Passed every test</p>
          {blank ? (
            // "–" until someone passes: a quiet dash at the number's height, not a big 0%.
            <p role="img" aria-label="Nobody has passed yet" className="mt-3 flex h-[clamp(72px,5.4vw,104px)] items-center">
              <span className="block h-2 w-24 rounded-full bg-ink-muted/30" />
            </p>
          ) : (
            <p className="num relative mt-3 text-[clamp(72px,6vw,116px)] leading-[0.92] tracking-[-0.05em] text-ink">
              <Tween value={pct} />%
              {closed && trying > 0 && pct >= 50 && <Confetti />}
            </p>
          )}
          <div className="mt-auto pt-6">
            <div className="h-2.5 overflow-hidden rounded-full bg-fill">
              <div className={cn('h-full rounded-full bg-matcha transition-[width] duration-[900ms] motion-reduce:transition-none', EASE)} style={{ width: `${blank ? 0 : pct}%` }} />
            </div>
          </div>
        </div>
        <div className="flex flex-col rounded-(--radius-card) border border-indigo-jp/15 bg-indigo-jp/[0.05] px-6 pb-6 pt-5 dark:bg-indigo-jp/[0.09]">
          <p className="eyebrow">The room</p>
          <ul aria-hidden className="mt-4 flex flex-wrap content-start gap-2">
            {Array.from({ length: shown }, (_, i) => (
              <li
                key={i}
                className={cn(
                  'size-5 rounded-full transition-colors duration-700',
                  i < passedDots ? 'bg-matcha' : i < tryingDots ? 'border-2 border-ink/45' : 'bg-fill-strong',
                )}
              />
            ))}
          </ul>
          <p className="mt-auto flex flex-wrap gap-x-5 gap-y-1 pt-4 font-mono text-[15px] tabular text-ink-muted">
            <span className="inline-flex items-center gap-2"><span aria-hidden className="size-3 rounded-full bg-matcha" /><Tween value={passed} /> passed</span>
            <span className="inline-flex items-center gap-2"><span aria-hidden className="size-3 rounded-full border-2 border-ink/45" /><Tween value={still} /> coding</span>
            <span className="inline-flex items-center gap-2"><span aria-hidden className="size-3 rounded-full bg-fill-strong" /><Tween value={Math.max(0, participants - still - passed)} /> watching</span>
            {cheers > 0 && <span className="inline-flex items-center gap-2"><Tween value={cheers} /> {cheers === 1 ? 'cheer' : 'cheers'}</span>}
          </p>
        </div>
      </div>
      {closed && verdict && (
        <figure className="gb-verdict mt-6 max-w-[46rem]">
          <figcaption className="eyebrow">Kers’ verdict</figcaption>
          <blockquote className="mt-2 inline-block rounded-2xl rounded-bl-md border border-border bg-sumi px-5 py-3.5 text-[clamp(20px,1.4vw,26px)] font-medium leading-snug text-ink text-balance">
            {bossVerdict(pct, trying)}
          </blockquote>
        </figure>
      )}
    </div>
  )
}

/** A small, one-off burst over the verdict's number. Decorative; none under reduced motion (globals.css). */
function Confetti() {
  const bits = Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2 + (i % 3) * 0.2
    const dist = 120 + (i % 4) * 36
    return {
      x: Math.round(Math.cos(angle) * dist),
      y: Math.round(Math.sin(angle) * dist * 0.7 - 40),
      r: (i * 47) % 360,
      tone: i % 3,
      delay: (i % 5) * 30,
    }
  })
  return (
    <span aria-hidden className="pointer-events-none absolute left-1/3 top-1/2">
      {bits.map((b, i) => (
        <span
          key={i}
          className={cn('gb-confetti absolute block h-3 w-1.5 rounded-[2px]', b.tone === 0 ? 'bg-ink' : b.tone === 1 ? 'bg-[#3FCB98]' : 'bg-ink/40')}
          style={{ '--x': `${b.x}px`, '--y': `${b.y}px`, '--r': `${b.r}deg`, animationDelay: `${b.delay}ms` } as React.CSSProperties}
        />
      ))}
    </span>
  )
}

// ─── Motion helpers ───

/** A number that eases to its new value (≈600 ms), or jumps under reduced motion. */
function Tween({ value }: { value: number }) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    const start = from.current
    if (start === value) return
    const reduce = prefersReducedMotion()
    if (reduce) {
      from.current = value
      const id = setTimeout(() => setShown(value), 0)
      return () => clearTimeout(id)
    }
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 600)
      const eased = 1 - Math.pow(1 - p, 4)
      const v = Math.round(start + (value - start) * eased)
      from.current = v
      setShown(v)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <span className="tabular">{shown}</span>
}

/** The server's time, ticking twice a second while `on` (the poll's 8 s reveal). */
function useTicking(on: boolean, now: () => number): number | null {
  const [t, setT] = useState<number | null>(null)
  useEffect(() => {
    const first = setTimeout(() => setT(now()), 0)
    if (!on) return () => clearTimeout(first)
    const id = setInterval(() => setT(now()), 500)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [on, now])
  return t
}
