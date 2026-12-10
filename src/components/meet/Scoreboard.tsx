'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils/cn'
import { BADGE_LABEL, ordinal, podiumText, pointsLine, pointsText, type MyScore, type PublicStanding, type RoomScores } from '@/lib/meet/scoring'
import { CoinBurst, CoinRow, CountUp, PixelCoin, PixelConfetti } from '@/components/meet/Arcade'
import { cueBlip } from '@/components/meet/chiptune'
import { PixelKers } from '@/components/meet/PixelKers'
import type { KersMood } from '@/components/meet/PresenterKers'
import { useReducedMotion } from '@/components/kers/useKersLife'

/**
 * XP on the shared screen and the phone (lib/meet/scoring.ts; the data is
 * still `points`): names and totals only, never what anyone answered.
 * Off-stage and unnamed people never appear on the big screen (the server
 * leaves them out); each phone gets its own rank. One accent per view: the
 * leader's saffron. Ranks and XP are HUD text (`hud`, the meeting theme's face).
 */

/** What a scoreboard slide draws: points on or off, and the room's rows (null: none yet). */
export interface StageScores {
  on: boolean
  scores: RoomScores | null
}

export function PassedBadge({ size = 'screen' }: { size?: 'screen' | 'phone' }) {
  // Quiet text, not a pill: it qualifies the name beside it.
  return <span className={cn('shrink-0 whitespace-nowrap font-mono text-matcha-text', size === 'screen' ? 'text-[clamp(15px,1vw,18px)]' : 'text-[14px]')}>{BADGE_LABEL.passed}</span>
}

/** `arcadeLabel`: the arcade look's one small label over the title ("Leaderboard"), in place of the section. */
function Heading({ section, arcadeLabel, title, cue }: { section?: string; arcadeLabel: string; title: string; cue: string | null }) {
  return (
    <div className="animate-fade-up shrink-0">
      {section && <p className="eyebrow meet-classic-only">{section}</p>}
      <p className="meet-label meet-arcade-only text-[14px] text-ink-muted">{arcadeLabel}</p>
      <h1 className="mt-2 text-[clamp(40px,3vw,58px)] font-semibold leading-[1.06] tracking-[-0.035em] text-ink text-balance">{title}</h1>
      {cue && <p className="mt-4 max-w-[52rem] text-[clamp(20px,1.3vw,24px)] leading-[1.4] text-ink-soft text-pretty">{cue}</p>}
    </div>
  )
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="mt-10 text-[clamp(20px,1.3vw,24px)] text-ink-muted">{children}</p>
}

/**
 * The Standings slide: the top 5 so far as a ranked list on hairlines. Each
 * row's bar is its XP as a row of pixel coins (the leader's runs full
 * width); the figure sits right, "XP" said once, on the leader's row. Only
 * the leader's rank is saffron.
 */
export function Standings({ data, title, cue, section }: { data: StageScores; title: string; cue: string | null; section?: string }) {
  const top = data.scores?.top ?? []
  const most = Math.max(1, ...top.map(r => r.points))
  return (
    <section aria-label="Standings" className="my-auto flex w-full flex-col py-4">
      <Heading section={section} arcadeLabel="Leaderboard" title={title || 'Standings so far'} cue={null} />
      {!data.on ? (
        <Quiet>XP is off for this meeting.</Quiet>
      ) : !top.length ? (
        <Quiet>No XP yet.</Quiet>
      ) : (
        <>
          {/* "XP" once, over the figures' column. */}
          <p aria-hidden className={cn(ROW_GRID, 'mt-[clamp(16px,3vh,32px)] h-8 text-[14px] text-ink-muted')}>
            <span className="col-start-4 text-right">XP</span>
          </p>
          <ol className="max-w-[76rem] border-t border-border">
            {top.map((r, i) => (
              <li
                key={`${r.rank}:${r.name}`}
                className={cn(ROW_GRID, 'animate-fade-up min-h-[clamp(56px,8vh,80px)] border-b border-border')}
                style={{ animationDelay: `${i * 60}ms` }}
              >
                <span className={cn('hud inline-block min-w-[2.2em] text-[clamp(28px,2vw,40px)] leading-none', i === 0 ? 'text-saffron-text' : 'text-ink-muted')}>{ordinal(r.rank)}</span>
                <span className="flex min-w-0 items-baseline gap-4">
                  <span className="min-w-0 truncate text-[clamp(22px,1.6vw,30px)] font-medium text-ink">{r.name}</span>
                  {r.passed && <PassedBadge />}
                </span>
                <span className="flex min-w-0 items-center">
                  <CoinRow share={r.points / most} coin={20} delay={200 + i * 60} className="meet-arcade-only" />
                  <span aria-hidden className="meet-classic-only block h-3 w-full overflow-hidden rounded-full bg-ink/[0.08]">
                    <span className={cn('block h-full rounded-full', i === 0 ? 'bg-ink' : 'bg-ink/55')} style={{ width: `${Math.max(4, (r.points / most) * 100)}%` }} />
                  </span>
                </span>
                <span className="hud min-w-[3.2em] text-right text-[clamp(28px,2vw,40px)] leading-none text-ink tabular-nums">
                  {r.points.toLocaleString('en-US')}
                  <span className="sr-only"> XP</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-[clamp(18px,min(1.3vw,2.9vh),24px)] text-ink-soft">{cue || 'Your rank is on your phone.'}</p>
        </>
      )}
    </section>
  )
}

/** The leaderboard's columns: rank, name, the coins, the figure. */
const ROW_GRID = 'grid max-w-[76rem] grid-cols-[auto_minmax(8rem,20rem)_minmax(0,1fr)_auto] items-center gap-x-8'

/** Each rank's block height (1st, 2nd, 3rd): room for its numeral, name, XP and mark on a 720px-high screen. */
const RANK_H = ['min(42vh,400px)', 'min(33vh,310px)', 'min(25vh,236px)'] as const
const SURFACE = ['bg-kinu', 'bg-sumi', 'bg-paper'] as const
const rankIdx = (r: PublicStanding) => Math.min(r.rank, 3) - 1
/**
 * The reveal (ms from the slide opening): the lowest rank's blocks rise
 * first, each rank a beat after the last, a held breath before 1st. A block
 * takes RISE_MS (globals.css .meet-rise, .meet-pod-rise); Kers' leap onto
 * 1st takes LEAP_MS (.meet-pod-leap-*). About 3 s in all.
 */
const FIRST_RISE = 150
const RISE_GAP = 650
const HELD_BREATH = 350
const RISE_MS = 520
const LEAP_MS = 480
/** How long Kers cheers before he settles into his idle life. */
const CHEER_MS = 1600
/** The host's size: big enough to read from the back, small enough to fit 720px. */
const HOST = 104

/** When each rank's blocks start to rise, and when 1st has landed. */
function revealPlan(ranks: number[]) {
  const order = [...new Set(ranks)].sort((a, b) => b - a)
  const at = new Map<number, number>()
  order.forEach((rank, i) => at.set(rank, FIRST_RISE + i * RISE_GAP + (rank === 1 && i > 0 ? HELD_BREATH : 0)))
  const landed = (at.get(1) ?? FIRST_RISE) + RISE_MS
  return { at, landed, done: landed + LEAP_MS + 600 }
}

type HostPhase = 'wait' | 'cheer' | 'rest'
const HOST_MOOD: Record<HostPhase, KersMood> = {
  wait: { expression: 'nosy', colour: 'smug', motion: 'idle', special: null },
  cheer: { expression: 'proud', colour: 'proud', motion: 'hop', special: 'happy' },
  rest: { expression: 'smug', colour: 'proud', motion: 'idle', special: null },
}

/**
 * The Podium slide: the top 3, 2-1-3, as three steps on a floor line, the
 * rank's numeral, name and XP on each. Announced as one line of text.
 *
 * Arcade: the end-of-round screen. Pixel-built blocks (stepped corners, a
 * rack-panel texture in neutral steps, a hard shade on the right and bottom,
 * 1st with the saffron top band) rise out of the floor 3rd, 2nd, then a
 * breath, then 1st, each with a blip from the presenter's laptop
 * (chiptune.ts cueBlip) and its XP counting up. Pixel Kers hosts: he waits
 * on the floor, rides the 2nd block up, leaps onto 1st as it lands and
 * cheers, then lives his idle life there. One coin shower and one pop of
 * pixel confetti over 1st. Ties share a rank: same height, rising together.
 *
 * Classic: the calm version (soft steps, a small burst; the screen's corner
 * Kers stays). "Skip" (or reduced motion) shows the end state at once. On
 * the live shared screen (`skipButton` false) the room never sees a Skip:
 * the presenter's Enter or → skips the reveal (PresenterScreen clicks the
 * hidden button, `data-key="skip"`).
 */
export function Podium({ data, title, cue, section, skipButton = true }: { data: StageScores; title: string; cue: string | null; section?: string; skipButton?: boolean }) {
  const top = data.scores?.top ?? []
  const showing = data.on && top.length > 0
  const reduced = useReducedMotion()
  const [skip, setSkip] = useState(false)
  const [done, setDone] = useState(false)
  const [phase, setPhase] = useState<HostPhase>('wait')
  const stage = useRef<HTMLDivElement>(null)
  const rankKey = top.map(r => r.rank).join(',')
  const plan = revealPlan(top.map(r => r.rank))
  const still = skip || reduced

  // Kers' mood: watching, then a cheer as he lands on 1st, then at ease.
  useEffect(() => {
    if (!showing) return
    const { landed, done: end } = revealPlan(rankKey.split(',').map(Number))
    const at = still ? 0 : landed + LEAP_MS
    const ids = [setTimeout(() => setPhase('cheer'), at), setTimeout(() => setPhase('rest'), at + CHEER_MS), setTimeout(() => setDone(true), still ? 0 : end)]
    return () => ids.forEach(clearTimeout)
  }, [showing, still, rankKey])

  // A blip as each rank lands, the fanfare for 1st: the presenter's screen only (the editor's preview isn't its stage).
  useEffect(() => {
    if (!showing || skip || !stage.current?.closest('[data-stage]')) return
    if (reduced) {
      const id = setTimeout(() => cueBlip('fanfare'), 300)
      return () => clearTimeout(id)
    }
    const { at } = revealPlan(rankKey.split(',').map(Number))
    // The fanfare starts as 1st leaves the floor, so its long note lands with it.
    const ids = [...at].map(([rank, t]) => setTimeout(() => cueBlip(rank === 1 ? 'fanfare' : rank === 2 ? 'stepUp' : 'step'), rank === 1 ? t + 150 : t + RISE_MS - 60))
    return () => ids.forEach(clearTimeout)
  }, [showing, skip, reduced, rankKey])

  const cols = [top[1], top[0], top[2]]
  const height = (r?: PublicStanding) => (r ? RANK_H[rankIdx(r)] : '0px')
  // Kers starts on the floor under 2nd (or under 1st, alone) and rides that block up.
  const ride = top[1] ?? top[0]
  const vars = {
    '--pod-gap': '24px',
    '--pod-hc': height(top[0]),
    '--pod-hl': height(ride),
    '--kx': top[1] ? 'calc(-100% - var(--pod-gap))' : '0px',
    '--ky': top[1] ? 'calc(var(--pod-hc) - var(--pod-hl))' : '0px',
  } as React.CSSProperties
  const landed = plan.landed
  return (
    <section aria-label="Podium" className="flex min-h-0 w-full flex-1 flex-col py-2">
      <div className="flex items-start justify-between gap-6">
        <Heading section={section} arcadeLabel="Top contributors" title={title || 'The podium'} cue={cue} />
        {showing && !skip && !done && (skipButton ? (
          <Button variant="ghost" data-key="skip" onClick={() => setSkip(true)} className="hit-area relative shrink-0 motion-reduce:hidden">
            Skip
          </Button>
        ) : (
          // The live screen: no Skip in the room's view, only the presenter's key (PresenterScreen).
          <button type="button" hidden data-key="skip" tabIndex={-1} onClick={() => setSkip(true)} />
        ))}
      </div>
      {!data.on ? (
        <Quiet>XP is off for this meeting.</Quiet>
      ) : !top.length ? (
        <Quiet>No XP yet.</Quiet>
      ) : (
        <>
          <p className="sr-only" role="status">{podiumText(top)}</p>
          {/* Clipped at the floor: the blocks rise out of it, and a block still below it never makes the stage scroll. */}
          <div className="flex min-h-0 flex-1 flex-col justify-end overflow-hidden">
          <div ref={stage} aria-hidden className="mx-auto grid w-full max-w-[68rem] grid-cols-3 items-end gap-x-(--pod-gap)" style={vars}>
            {cols.map((r, col) => {
              if (!r) return <div key={col} className="row-start-1" style={{ gridColumnStart: col + 1 }} />
              const i = rankIdx(r)
              const lead = r.rank === 1
              const rise = plan.at.get(r.rank) ?? 0
              return (
                <div
                  key={`${col}:${r.name}`}
                  className={cn('relative row-start-1 flex min-w-0 flex-col items-center', !skip && 'meet-rise meet-pod-rise')}
                  style={{ gridColumnStart: col + 1, animationDelay: `${rise}ms` }}
                >
                  {col === 1 && !skip && <CoinBurst className="left-1/2 top-0" spread={180} count={14} size={22} delay={landed + 80} />}
                  {col === 1 && !skip && <PixelConfetti className="left-1/2 top-0" delay={landed + LEAP_MS - 40} />}
                  {col === 1 && !skip && <Burst delay={landed + 300} />}
                  <div
                    className={cn(
                      'meet-pod-block flex w-full flex-col items-center gap-[clamp(2px,0.9vh,10px)] overflow-hidden rounded-t-[12px] border border-b-0 border-border-strong px-4 pt-[clamp(12px,2.6vh,26px)] text-center',
                      SURFACE[i],
                      lead && 'is-lead border-t-4 border-t-saffron',
                    )}
                    style={{ height: height(r) }}
                  >
                    <span className={cn('hud leading-none', lead ? 'text-[clamp(56px,4.6vw,92px)] text-saffron-text' : 'text-[clamp(42px,3.2vw,62px)] text-ink-soft')}>{ordinal(r.rank)}</span>
                    <p className={cn('meet-pod-name max-w-full truncate text-ink', lead ? 'text-[clamp(26px,2vw,40px)] font-semibold tracking-[-0.02em]' : 'text-[clamp(20px,1.5vw,28px)] font-medium')}>{r.name}</p>
                    <p className={cn('hud inline-flex items-center gap-2 text-ink-soft', lead ? 'text-[clamp(22px,1.6vw,30px)]' : 'text-[clamp(18px,1.3vw,24px)]')}>
                      <PixelCoin size={lead ? 22 : 18} className="meet-arcade-only" />
                      <span className="meet-arcade-only">{skip ? r.points.toLocaleString('en-US') : <CountUp to={r.points} ms={600} delay={rise + 120} />} XP</span>
                      <span className="meet-classic-only">{pointsText(r.points)}</span>
                    </p>
                    {r.passed && <PassedBadge />}
                  </div>
                </div>
              )
            })}
            {/* The host: stands on the floor, rides `ride` up, leaps onto 1st (a hop in place when alone). */}
            <div className="meet-arcade-only pointer-events-none col-start-2 row-start-1 self-end" style={{ marginBottom: 'var(--pod-hc)' }}>
              <div className={cn(!skip && 'meet-pod-ride')} style={{ animationDelay: `${plan.at.get(ride.rank) ?? 0}ms` }}>
                <div className={cn(!skip && 'meet-pod-leap-x')} style={{ animationDelay: `${landed}ms` }}>
                  <div className={cn('flex justify-center', !skip && 'meet-pod-leap-y')} style={{ animationDelay: `${landed}ms` }}>
                    <PixelKers size={HOST} {...HOST_MOOD[phase]} />
                  </div>
                </div>
              </div>
            </div>
          </div>
          </div>
          <div aria-hidden className="meet-classic-only mx-auto h-px w-full max-w-[72rem] shrink-0 bg-border-strong" />
          <div aria-hidden className="meet-arcade-only meet-pod-floor mx-auto w-full max-w-[72rem] shrink-0" />
        </>
      )}
    </section>
  )
}

/** A small one-off burst over the winner. Decorative; none under reduced motion (globals.css .gb-confetti). */
function Burst({ delay }: { delay: number }) {
  const bits = Array.from({ length: 22 }, (_, i) => {
    const angle = -Math.PI / 2 + (i / 21 - 0.5) * Math.PI * 1.5
    const dist = 110 + (i % 4) * 34
    return { x: Math.round(Math.cos(angle) * dist), y: Math.round(Math.sin(angle) * dist), r: (i * 53) % 360, tone: i % 3, d: delay + (i % 5) * 40 }
  })
  return (
    <span aria-hidden className="meet-classic-only pointer-events-none absolute left-1/2 top-0">
      {bits.map((b, i) => (
        <span
          key={i}
          className={cn('gb-confetti absolute block h-3.5 w-2 rounded-[2px]', b.tone === 0 ? 'bg-saffron-fill' : b.tone === 1 ? 'bg-matcha' : 'bg-ink/60')}
          style={{ '--x': `${b.x}px`, '--y': `${b.y}px`, '--r': `${b.r}deg`, animationDelay: `${b.d}ms` } as React.CSSProperties}
        />
      ))}
    </span>
  )
}

// ─── The phone ─────────────────────────────────────────────────

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "+250 XP": a small tag, beside a phone's verdict once a scored activity closes. `pop`: a right answer (a theme may animate it, .meet-xp-pop). */
export function PointsTag({ points, pop }: { points: number; pop?: boolean }) {
  return (
    <span className={cn('meet-xp hud inline-flex h-7 shrink-0 items-center rounded-full bg-(--meet-xp) px-3 text-[15px] font-semibold leading-none text-(--meet-xp-ink)', pop && 'meet-xp-pop')}>
      <PixelCoin size={16} className="meet-arcade-only" />
      <span>
        +<span className="meet-classic-only">{points}</span>
        <span className="meet-arcade-only"><CountUp to={points} /></span> XP
      </span>
    </span>
  )
}

/** The phone's "Took part +100" when there's no verdict to sit beside (a word cloud, the write stage): one quiet line. */
export function PointsLine({ last, className }: { last: NonNullable<MyScore['last']>; className?: string }) {
  return (
    <p role="status" className={cn('gb-swap-in flex items-center gap-3 text-[16px] text-ink-soft', className)}>
      <span>{cap(pointsLine(last).split(' · ')[1] ?? '')}</span>
      <PointsTag points={last.points} />
    </p>
  )
}

/**
 * A Standings or Podium slide on a phone: its own rank ("You're 6th of 18"),
 * its points, the top rows the screen shows, and "Keep me off the stage".
 */
export function PhoneRank({
  final,
  title,
  data,
  score,
  onOffStage,
  busy,
}: {
  final: boolean
  title: string
  data: StageScores
  score: MyScore | null | undefined
  onOffStage?: (on: boolean) => void
  busy?: boolean
}) {
  const label = title || (final ? 'Final standings' : 'Standings so far')
  if (!data.on) {
    return (
      <div className="pt-8">
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink">{label}</h1>
        <p className="mt-2 text-[16px] text-ink-muted">XP is off for this meeting.</p>
      </div>
    )
  }
  const rank = score?.rank
  const none = !rank || rank.points === 0
  // The podium's names are the stage's reveal: a phone never spoils it.
  const top = final ? [] : data.scores?.top ?? []
  return (
    <div className="pt-6">
      <p className="meet-label text-[14px] text-ink-muted">{label}</p>
      <p className="mt-2 text-[32px] font-semibold leading-tight tracking-[-0.03em] text-ink" role="status">
        {!rank ? 'Counting…' : none ? 'You: no XP yet.' : <>You’re {ordinal(rank.rank)}<span className="text-ink-soft"> of {rank.of}</span><span className="sr-only"> · {pointsText(rank.points)}</span></>}
      </p>
      {rank && none && !final && <p className="mt-1 text-[16px] text-ink-soft">Answer the next one.</p>}
      {rank && !none && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[16px] text-ink-soft">
          <span aria-hidden className="hud inline-flex items-center gap-2 text-[17px] text-ink"><PixelCoin size={16} className="meet-arcade-only" />{pointsText(rank.points)}</span>
          {rank.passed && <PassedBadge size="phone" />}
          {score?.name && <span>· {score.name}</span>}
        </p>
      )}
      {top.length > 0 && (
        <ol className="mt-6 divide-y divide-border border-y border-border" aria-label="On the screen">
          {top.map(r => {
            const you = !!score?.name && r.name === score.name
            return (
              <li key={`${r.rank}:${r.name}`} className={cn('flex h-11 items-center gap-3 text-[16px]', you && 'font-semibold')}>
                <span className="hud w-[3.2ch] shrink-0 text-ink-muted">{ordinal(r.rank)}</span>
                <span className="min-w-0 flex-1 truncate text-ink">
                  {r.name}
                  {you && <span className="font-normal text-ink-muted"> · you</span>}
                </span>
                {r.passed && <PassedBadge size="phone" />}
                <span className="hud shrink-0 text-ink">{pointsText(r.points)}</span>
              </li>
            )
          })}
        </ol>
      )}
      {score && onOffStage && <OffStageSwitch on={score.offStage} busy={busy} onChange={onOffStage} className="mt-6" />}
    </div>
  )
}

/** "Keep me off the stage": still ranked on this phone, never named on the big screen. A real switch; the whole row is the target. */
export function OffStageSwitch({ on, busy, onChange, className }: { on: boolean; busy?: boolean; onChange: (next: boolean) => void; className?: string }) {
  const labelId = useId()
  return (
    <div className={cn('flex min-h-11 items-center gap-3', className)}>
      <p id={labelId} className="min-w-0 flex-1 text-[16px] text-ink">Keep me off the stage</p>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={labelId}
        aria-busy={busy || undefined}
        onClick={() => !busy && onChange(!on)}
        className={cn(
          'hit-area relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-colors duration-200 motion-reduce:transition-none',
          on ? 'border-ink bg-ink' : 'border-control-border bg-sumi',
          busy && 'opacity-60',
        )}
      >
        <span
          aria-hidden
          className={cn('block size-5 rounded-full transition-transform duration-200 motion-reduce:transition-none', on ? 'translate-x-[22px] bg-parchment' : 'translate-x-[2px] bg-ink-soft')}
        />
      </button>
    </div>
  )
}

/**
 * The slide editor's switch for the meeting's points (migration 052): saved
 * the moment it flips, flipped back if the save fails. Shown on a Standings
 * or Podium slide, where it matters.
 */
export function ScoringSwitch({ cycleId, initial, ready }: { cycleId: string; initial: boolean; ready: boolean }) {
  const labelId = useId()
  const [on, setOn] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!ready) return <p className="text-footnote text-ink-muted">XP: apply migration 052.</p>
  const flip = async () => {
    if (busy) return
    const next = !on
    setOn(next)
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/meeting', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set_scoring', cycle_id: cycleId, on: next }) })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Could not save that.')
    } catch (err) {
      setOn(!next)
      setError(err instanceof Error ? err.message : 'Could not save that.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="border-t border-border pt-4">
      <div className="flex min-h-11 items-center gap-3">
        <p id={labelId} className="min-w-0 flex-1 text-[16px] font-medium text-ink">XP in this meeting</p>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={labelId}
          aria-busy={busy || undefined}
          onClick={flip}
          className={cn('hit-area relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-colors duration-200 motion-reduce:transition-none', on ? 'border-ink bg-ink' : 'border-control-border bg-sumi')}
        >
          <span aria-hidden className={cn('block size-5 rounded-full transition-transform duration-200 motion-reduce:transition-none', on ? 'translate-x-[22px] bg-parchment' : 'translate-x-[2px] bg-ink-soft')} />
        </button>
      </div>
      <p className="text-[14px] text-ink-muted">Names and totals only. Answers stay anonymous.</p>
      {error && <p role="alert" className="mt-1 text-footnote text-vermillion-text">{error}</p>}
    </div>
  )
}
