'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils/cn'
import { pollRevealed, type PublicActivity, type RoomKind } from '@/lib/meet/activity'
import { bossProblem, bossVerdict, showValue } from '@/lib/meet/boss'
import { activityKeyFor, type MeetingState, type Segment } from '@/lib/meeting'
import { PollResultTiles, WordCloud } from '@/components/meet/Results'
import { CountdownRing, useCountdown } from '@/components/meet/CountdownRing'
import { EXTEND_S } from '@/lib/meet/timer'
import { isQuiz } from '@/lib/meet/bossStages'
import { fitStyle, Highlighted, RightBadge, StageQuestion, StageReveal } from '@/components/meet/BossStages'
import { HiddenWords } from '@/components/meet/RoomExtras'
import { prefersReducedMotion } from '@/lib/a11y/motionPreference'
import { AnswerMeter } from '@/components/meet/AnswerMeter'
import { Keycap } from '@/components/meet/Keycap'
import { VerdictBanner } from '@/components/meet/PhoneFun'
import { PointsLine } from '@/components/meet/Scoreboard'
import type { MyScore } from '@/lib/meet/scoring'
import { pollVerdictFor, quizVerdictFor } from '@/lib/meet/phoneFun'
import { bugConfig, fillPublic, gradeGuess, guessConfig, predictPublic, QUIZ_LABELS } from '@/lib/meet/bossStages'
import { orderPublic } from '@/components/meet/BossStages'
import { revealPct } from '@/lib/meet/results'
import { learnOf } from '@/lib/meet/learn'
import { LearnIt } from '@/components/meet/LearnLink'

export const KIND_NAME: Record<RoomKind, string> = { poll: 'Poll', cloud: 'Word cloud', boss: 'Boss Round', predict: 'Quiz', fill: 'Fill the blank', ...QUIZ_LABELS }
/** The presenter's close button, by kind. */
export const CLOSE_LABEL: Record<RoomKind, string> = { poll: 'Close voting', cloud: 'Close the cloud', boss: 'Close the round', predict: 'Close answers', fill: 'Close answers', bug: 'Close answers', guess: 'Close answers', order: 'Close answers' }
const EASE = 'ease-(--motion-out)'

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
 * opened: one verdict (yours, with the XP), then the one thing that answers
 * it. Poll: the result rows, the winner ringed once closed, your vote marked
 * "YOU" (`mine`). Cloud: the same pastel cloud, smaller. A quiz: only what
 * the answer is (the code was on the question). Boss: the pass rate and
 * Kers' verdict. The counts are said to screen readers, not shown again.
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
  const share = isQuiz(a.kind) ? revealPct(a.counts, a.kind === 'predict' ? predictPublic(a.config).answer : null, pct) : 0
  // Your own verdict, once it's closed: with the crowd or not (polls), right or not (quizzes).
  const verdict = a.status !== 'closed' ? null
    : a.kind === 'poll' ? pollVerdictFor(mine, a.counts ?? [])
    : isQuiz(a.kind) ? quizVerdictFor(rightFor(a, mineValue), share, a.answered)
    : null
  const sub = isQuiz(a.kind) && a.answered ? `${share}% ${a.kind === 'guess' ? 'got within 10%' : 'got it'}` : null
  // "Learn it" (lib/meet/learn.ts), once closed: the link when this phone got it wrong or didn't answer, only the why when right.
  const learn = a.status === 'closed' && (isQuiz(a.kind) || a.kind === 'boss') ? learnOf(a.config) : null
  const got = a.kind === 'boss' ? !!score?.passed || mineValue?.passed === true : (score?.correct ?? rightFor(a, mineValue)) === true
  const learnIt = learn && <LearnIt learn={learn} missed={!got} className={a.kind === 'boss' ? 'mt-4' : 'mb-4'} />
  return (
    <section aria-label={`${name} results`}>
      <p className="sr-only">{a.status === 'open' ? 'So far' : 'Results'}: {summary}</p>
      {verdict && <VerdictBanner verdict={verdict} points={score?.points} graded={isQuiz(a.kind)} sub={sub} className="mb-4" />}
      {!verdict && score && a.status === 'closed' && <PointsLine last={score} className="mb-4" />}
      {a.kind !== 'boss' && learnIt}
      {a.kind === 'poll' && <PollResultTiles activity={a} size="phone" mine={mine} />}
      {a.kind === 'cloud' && <WordCloud activity={a} size="phone" />}
      {isQuiz(a.kind) && (a.status === 'closed' ? <StageReveal activity={a} size="phone" mine={mineValue} scored={false} /> : <p className="text-[16px] text-ink-muted">The answer shows when time’s up.</p>)}
      {a.kind === 'boss' && (
        // Kers' verdict says the pass rate itself ("62% of you…"): not again beside it.
        <div className="flex items-center gap-4">
          <p className="rounded-2xl rounded-bl-md border border-border bg-sumi px-4 py-2 text-[15px] leading-snug text-ink text-pretty">
            <span className="sr-only">Kers’ verdict: </span>{bossVerdict(pct, trying)}
          </p>
        </div>
      )}
      {a.kind === 'boss' && learnIt}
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
 * "Slides"), content first: the question big at the top left, and in the
 * top right corner one small cluster, the countdown ring (lib/meet/timer.ts)
 * with "+30s" and the one saffron "Close voting" (it moves on to the results
 * slide when that's next; → does the same). Under them, the answers as they
 * come in: poll options as coloured tiles with a shape each (the same tiles
 * as on every phone; counts hidden for the first 8 s, so the first votes
 * don't steer the rest), the word cloud, a quiz stage, or the Boss Round's
 * pass rate. At the foot, one slim line: the room waking up, "7 of 20 in",
 * and Kers' quip now and then (AnswerMeter).
 *
 * Arriving on the slide opened it (the server, on goto); leaving closes it.
 * At zero the screen pulls the room (`onExpire`) and the server closes it.
 * "Open" if it hasn't opened; "Show results" once closed, a quiet "Reopen"
 * beside it. Everything here is counts, words and rates: nothing names anyone.
 */
export function ActivityHero({
  activity: a,
  cue,
  eyebrow,
  participants,
  presenting,
  now,
  call,
  busy,
  onClose,
  onResults,
  onExpire,
  moderation,
  quip,
}: {
  activity: PublicActivity
  /** The slide's one line under the question. */
  cue?: string | null
  /** A Boss stage's slide title, small above the question (stageEyebrow). */
  eyebrow?: string | null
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
  /** Kers' line for now (a milestone, the Boss Round's dare), in the answer line. */
  quip?: string | null
}) {
  const t = useTicking(a.status === 'open' && a.kind === 'poll', now)
  const countdown = useCountdown(a, now, onExpire)
  const open = a.status === 'open'
  const ready = a.status === 'ready'
  const problem = a.kind === 'boss' ? bossProblem(a.config) : null
  const verb = a.kind === 'poll' ? 'Voting' : a.kind === 'cloud' ? 'Words' : isQuiz(a.kind) ? 'Answers' : 'The round'
  const unit = a.kind === 'boss' ? 'tried' : a.kind === 'cloud' ? 'sent words' : 'answered'

  return (
    <section aria-label={KIND_NAME[a.kind]} className="flex min-h-0 flex-1 flex-col">
      {/* Only the state is live (open / closed), never the running count:
          a counter announcing every answer drowns out the room. */}
      <p role="status" className="sr-only">{ready ? `${KIND_NAME[a.kind]}, not open yet` : `${verb} ${open ? 'open' : 'closed'}`}</p>
      <div className="flex shrink-0 items-start gap-8">
        <div className="min-w-0 flex-1">
          {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
          <h1 className="max-w-[32ch] text-[clamp(30px,min(2.7vw,5.4vh),52px)] font-semibold leading-[1.1] tracking-[-0.03em] text-ink text-balance">{a.prompt}</h1>
          {problem ? (
            // The write stage: one line of the problem and the room's live state; the tests below say the rest (so no cue).
            <>
              <p className="mt-2 max-w-[70ch] text-[clamp(16px,min(1.1vw,2.4vh),20px)] leading-snug text-ink-soft">{firstSentence(problem.description)}</p>
              {!ready && <BossStatus activity={a} />}
            </>
          ) : cue ? (
            <p className="mt-2 text-[clamp(17px,min(1.15vw,2.7vh),22px)] text-ink-muted">{cue}</p>
          ) : null}
        </div>
        {/* The live corner: the clock and the presenter's two buttons, nothing else. */}
        <div data-tour="controls" className="flex shrink-0 items-center gap-2 pt-1">
          {countdown && <CountdownRing countdown={countdown} size="screen" className="mr-1" />}
          {presenting ? (
            open ? (
              <>
                {countdown && (
                  <Button variant="secondary" data-key="extend" aria-keyshortcuts="T" disabled={!!busy} onClick={() => call('extend_activity', { activity_id: a.id })} aria-label={`Add ${EXTEND_S} seconds`} title={`Add ${EXTEND_S} seconds (T)`} className="gap-2">
                    +{EXTEND_S}s <Keycap k="T" />
                  </Button>
                )}
                <Button data-key="close" aria-keyshortcuts="C" disabled={!!busy} onClick={onClose} title={`${CLOSE_LABEL[a.kind]} (C)`} className="gap-2">
                  {CLOSE_LABEL[a.kind]}
                  {onResults !== undefined && <span className="sr-only">, then show the results</span>}
                  <Keycap k="C" />
                </Button>
              </>
            ) : ready ? (
              <Button disabled={!!busy} onClick={() => call('open_activity', { activity_id: a.id })}>
                {busy === 'open_activity' ? 'Opening…' : isQuiz(a.kind) ? 'Open it' : `Open the ${KIND_NAME[a.kind].toLowerCase()}`}
              </Button>
            ) : (
              <>
                <Button variant="ghost" disabled={!!busy} onClick={() => call('open_activity', { activity_id: a.id })}>Reopen</Button>
                {onResults && <Button onClick={onResults} title="Show results (→)" className="gap-2">Show results <Keycap k="→" /></Button>}
              </>
            )
          ) : (
            ready && <span className="text-footnote text-ink-muted">Not open yet</span>
          )}
        </div>
      </div>
      {/* Only the cloud may shrink to fit (it lays itself out to its box); the rest are sized to the screen's height. */}
      <div className={cn('flex min-h-0 flex-1 flex-col', isQuiz(a.kind) ? 'mt-[clamp(12px,2.4vh,28px)]' : 'mt-[clamp(16px,3.4vh,40px)]')}>
        {a.kind === 'poll' && <ScreenPoll activity={a} at={t ?? 0} />}
        {a.kind === 'cloud' && <ScreenCloud activity={a} moderation={presenting ? moderation : null} />}
        {isQuiz(a.kind) && (a.status === 'closed' ? <StageReveal activity={a} size="screen" /> : <StageQuestion activity={a} />)}
        {a.kind === 'boss' && <BossLive activity={a} participants={participants} />}
      </div>
      {/* The room waking up, one tick per person, and Kers' quip: one slim line. */}
      {!ready && <AnswerMeter className="mt-[clamp(8px,1.8vh,18px)] shrink-0" answered={a.answered} total={participants} seed={a.id} open={open} unit={unit} quip={quip} ticks={a.kind !== 'boss'} />}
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
      {/* Every reveal, essentials only: the question as the title, one main thing, the talking point at the foot.
          (The tiles' and the bug's own badges say how many got it; order, guess and fill put it by the title.) */}
      <div className="flex items-start justify-between gap-10">
        <h1 className="max-w-[36ch] text-[clamp(28px,min(2.5vw,5vh),48px)] font-semibold leading-[1.1] tracking-[-0.03em] text-ink text-balance">{a.prompt || title}</h1>
        {(a.kind === 'order' || a.kind === 'guess' || a.kind === 'fill') && <RightBadge activity={a} className="mt-1 shrink-0" />}
      </div>
      <p className="sr-only">{a.answered} {a.kind === 'boss' ? 'tried' : 'answered'}</p>
      <div className="mt-[clamp(14px,3vh,32px)] flex min-h-0 flex-1 flex-col">
        {a.kind === 'poll' && <div className="max-w-[88rem]"><PollResultTiles activity={a} size="screen" final /></div>}
        {a.kind === 'cloud' && <ScreenCloud activity={a} moderation={moderation} />}
        {isQuiz(a.kind) && <StageReveal activity={a} size="screen" scored={false} />}
        {a.kind === 'boss' && <BossTally activity={a} participants={participants} verdict />}
      </div>
      {cue && <p className="mt-[clamp(10px,2vh,20px)] max-w-[60ch] shrink-0 text-[clamp(18px,min(1.3vw,2.9vh),24px)] leading-snug text-ink-soft text-pretty">{cue}</p>}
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
  const { passed = 0, trying = 0, pct = 0 } = activity.tally ?? {}
  const closed = activity.status === 'closed'
  const blank = !closed && passed === 0
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid max-w-[72rem] grid-cols-2 gap-5">
        <div className="flex flex-col rounded-(--radius-card) border border-border bg-paper px-6 pb-6 pt-5">
          <p className="eyebrow">Passed every test</p>
          {blank ? (
            // "–" until someone passes, in the number's own font and size: not a big 0%, and not a loading bar.
            <p className="num mt-3 text-[clamp(72px,6vw,116px)] leading-[0.92] tracking-[-0.05em] text-ink-soft">
              <span aria-hidden>–</span><span className="sr-only">Nobody has passed yet</span>
            </p>
          ) : (
            <p className="num relative mt-3 text-[clamp(72px,6vw,116px)] leading-[0.92] tracking-[-0.05em] text-ink">
              <Tween value={pct} />%
              {closed && trying > 0 && pct >= 50 && <Confetti />}
            </p>
          )}
          <div className="mt-auto pt-6">
            <div className="h-2 overflow-hidden rounded-full bg-fill">
              <div className={cn('h-full origin-left rounded-full bg-matcha transition-transform duration-[900ms] motion-reduce:transition-none', EASE)} style={{ transform: `scaleX(${blank ? 0 : pct / 100})` }} />
            </div>
          </div>
        </div>
        <BossRoom activity={activity} participants={participants} />
      </div>
      {closed && verdict && (
        <figure className="gb-verdict mt-6 max-w-[46rem]">
          <figcaption className="text-[16px] text-ink-muted">Kers’ verdict</figcaption>
          <blockquote className="mt-2 inline-block rounded-2xl rounded-bl-md border border-border bg-sumi px-5 py-4 text-[clamp(20px,1.4vw,26px)] font-medium leading-snug text-ink text-balance">
            {bossVerdict(pct, trying)}
          </blockquote>
        </figure>
      )}
    </div>
  )
}

/** "Coding": started typing or ran, not passed yet (an old round's tally has none: those still trying). */
function bossCounts(activity: PublicActivity) {
  const { passed = 0, trying = 0, pct = 0, coding, cheers = 0 } = activity.tally ?? {}
  return { passed, trying, pct, cheers, still: coding ?? Math.max(0, trying - passed) }
}

/** The problem's first sentence: the write slide's one line (the tests say the rest). */
const firstSentence = (text: string) => text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text

/**
 * The write stage's live line, under the title: what the room is doing, at a
 * glance from across the room ("▸ Laptops are coding · 3 coding · 1 passed"),
 * the pass rate folded in once someone has passed. Not live to screen
 * readers: a running count would talk over the room.
 */
function BossStatus({ activity }: { activity: PublicActivity }) {
  const { passed, trying, pct, still } = bossCounts(activity)
  const open = activity.status === 'open'
  return (
    <p className="meet-label mt-[clamp(8px,1.6vh,16px)] flex flex-wrap items-baseline gap-x-3 font-mono text-[clamp(16px,min(1.25vw,2.6vh),24px)] leading-tight text-ink">
      <span><span aria-hidden className={cn('mr-2', open ? 'text-matcha-text' : 'text-ink-muted')}>▸</span>{open ? 'Laptops are coding' : 'Round closed'}</span>
      <span aria-hidden className="text-ink-muted">·</span>
      <span className="tabular"><Tween value={still} /> coding</span>
      <span aria-hidden className="text-ink-muted">·</span>
      <span className="tabular text-matcha-text"><Tween value={passed} /> passed{trying > 0 && passed > 0 ? ` (${pct}%)` : ''}</span>
    </p>
  )
}

/**
 * The write stage while it runs: the tests as code (what a laptop must pass,
 * the neutral JavaScript-cased name, arrows aligned), and the room's dots.
 * Sized to the screen's height, like the bug stage's rows, so it fits a
 * 768 px projector with the notes open.
 */
function BossLive({ activity, participants }: { activity: PublicActivity; participants: number }) {
  const problem = bossProblem(activity.config)
  if (!problem) return <BossRoom activity={activity} participants={participants} live />
  // Language-neutral: the input and the expected value only (the description names the function), true/false as in the pseudocode.
  const calls = problem.cases.map(c => c.args.map(v => showValue(v)).join(', '))
  const width = Math.max(...calls.map(c => c.length))
  const code = problem.cases.map((c, i) => `${calls[i].padEnd(width)}  → ${showValue(c.expected)}`).join('\n')
  // Fitted to the widest line: the input, the arrow (wider than a cell where the mono face lacks it) and "false".
  const rows = problem.cases.length
  // ~560 px of the screen go to the chrome, the eyebrow, the title, the status line and the presenter's notes panel below; a row is 1.55 of its font.
  const tall = `min(26px, 3.1vh, max(13px, calc((100dvh - 560px) / ${(rows * 1.55 + 1.6).toFixed(1)})))`
  return (
    <div className="grid max-w-[96rem] grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] items-start gap-5">
      <div className="@container min-w-0">
        <pre aria-label={`${rows} tests`} className="whitespace-pre rounded-(--radius-card) border border-border bg-sumi px-7 py-[clamp(12px,2.2vh,22px)] font-mono leading-[1.55] text-ink [tab-size:2]" style={fitStyle('screen', width + 10, tall)}>
          <code><Highlighted code={code} /></code>
        </pre>
      </div>
      <BossRoom activity={activity} participants={participants} live />
    </div>
  )
}

/** The room as a dot per person (passed, coding, watching), with its legend. Anonymous: counts drawn as dots. */
function BossRoom({ activity, participants, live = false }: { activity: PublicActivity; participants: number; /** The write slide: its status line already counts passed and coding, so the legend only names them. */ live?: boolean }) {
  const { passed, trying, still, cheers } = bossCounts(activity)
  const room = Math.max(participants, trying, passed + still, 1)
  const shown = Math.min(room, 60)
  const passedDots = Math.round((passed / room) * shown)
  const tryingDots = Math.round((Math.min(room, passed + still) / room) * shown)
  return (
    <div className="flex flex-col rounded-(--radius-card) border border-border bg-paper px-6 pb-6 pt-5">
      <p className="eyebrow">The room</p>
      <ul aria-hidden className="mt-4 flex flex-wrap content-start gap-[clamp(5px,0.6vw,8px)]">
        {Array.from({ length: shown }, (_, i) => (
          <li
            key={i}
            className={cn(
              'size-[clamp(12px,min(1.5vw,2.4vh),20px)] rounded-full transition-colors duration-700 ease-(--motion-out)',
              i < passedDots ? 'bg-matcha' : i < tryingDots ? 'border-2 border-ink/45' : 'bg-fill-strong',
            )}
          />
        ))}
      </ul>
      <p className="mt-auto flex flex-wrap gap-x-5 gap-y-1 pt-4 font-mono text-[15px] tabular text-ink-muted">
        <span className="inline-flex items-center gap-2"><span aria-hidden className="size-3 rounded-full bg-matcha" />{!live && <Tween value={passed} />} passed</span>
        <span className="inline-flex items-center gap-2"><span aria-hidden className="size-3 rounded-full border-2 border-ink/45" />{!live && <Tween value={still} />} coding</span>
        <span className="inline-flex items-center gap-2"><span aria-hidden className="size-3 rounded-full bg-fill-strong" /><Tween value={Math.max(0, participants - still - passed)} /> watching</span>
        {cheers > 0 && <span className="inline-flex items-center gap-2"><Tween value={cheers} /> {cheers === 1 ? 'cheer' : 'cheers'}</span>}
      </p>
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
