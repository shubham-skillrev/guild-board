'use client'

import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils/cn'
import { BADGE_LABEL, ordinal, podiumText, pointsLine, pointsText, type MyScore, type RoomScores } from '@/lib/meet/scoring'
import { CoinBurst, CoinPile, CoinRow, CountUp, PixelCoin } from '@/components/meet/Arcade'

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
                  <span aria-hidden className="meet-classic-only block h-2 rounded-full bg-ink/25" style={{ width: `${Math.max(4, (r.points / most) * 100)}%` }} />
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

/** Per column (2nd, 1st, 3rd): block height, its surface step, its coin pile, when it rises. Third rises first, the winner last. */
const STEPS = [
  { h: 'h-[min(36vh,340px)]', bg: 'bg-sumi', coins: 3, delay: 700 },
  { h: 'h-[min(46vh,430px)]', bg: 'bg-kinu', coins: 6, delay: 1400 },
  { h: 'h-[min(28vh,260px)]', bg: 'bg-paper', coins: 2, delay: 100 },
] as const
/** When the reveal is over (the winner's name has landed). */
const REVEAL_MS = 2800

/**
 * The Podium slide: the top 3, 2-1-3, as three neutral steps (the winner's
 * with a saffron top edge), a small pile of coins on each, the name and XP
 * on the block. Blocks rise third, second, first; coins pop over the winner
 * (the classic look: a small burst). "Skip" (or reduced motion, globals.css)
 * shows it all at once. Announced as one line of text.
 */
export function Podium({ data, title, cue, section }: { data: StageScores; title: string; cue: string | null; section?: string }) {
  const top = data.scores?.top ?? []
  const [skip, setSkip] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setDone(true), REVEAL_MS)
    return () => clearTimeout(id)
  }, [])
  const order = [top[1], top[0], top[2]]
  return (
    <section aria-label="Podium" className="flex min-h-0 w-full flex-1 flex-col py-2">
      <div className="flex items-start justify-between gap-6">
        <Heading section={section} arcadeLabel="Top contributors" title={title || 'The podium'} cue={cue} />
        {data.on && top.length > 0 && !skip && !done && (
          <Button variant="ghost" onClick={() => setSkip(true)} className="hit-area relative shrink-0 motion-reduce:hidden">
            Skip
          </Button>
        )}
      </div>
      {!data.on ? (
        <Quiet>XP is off for this meeting.</Quiet>
      ) : !top.length ? (
        <Quiet>No XP yet.</Quiet>
      ) : (
        <>
          <p className="sr-only" role="status">{podiumText(top)}</p>
          <div aria-hidden className="mx-auto mt-auto grid w-full max-w-[68rem] grid-cols-3 items-end gap-6">
            {order.map((r, col) => {
              const step = STEPS[col]
              const first = col === 1
              const delay = skip ? 0 : step.delay
              if (!r) return <div key={col} />
              return (
                <div key={`${col}:${r.name}`} className={cn('relative flex min-w-0 flex-col items-center', !skip && 'meet-rise')} style={{ animationDelay: `${delay}ms` }}>
                  {first && !skip && <CoinBurst className="left-1/2 top-4" spread={160} count={12} size={20} delay={delay + 500} />}
                  {first && !skip && <Burst delay={delay + 850} />}
                  <CoinPile n={step.coins} size={first ? 24 : 20} className="meet-arcade-only relative z-[1] -mb-1" />
                  <div
                    className={cn(
                      'flex w-full flex-col items-center gap-2 rounded-t-[12px] border border-b-0 border-border-strong px-4 pt-5 text-center',
                      step.h,
                      step.bg,
                      first && 'border-t-4 border-t-saffron',
                    )}
                  >
                    <span className={cn('hud leading-none', first ? 'text-[clamp(56px,4.4vw,84px)] text-saffron-text' : 'text-[clamp(40px,3vw,56px)] text-ink-soft')}>{ordinal(r.rank)}</span>
                    <p className={cn('max-w-full truncate text-ink', first ? 'text-[clamp(26px,2vw,40px)] font-semibold tracking-[-0.02em]' : 'text-[clamp(20px,1.5vw,28px)] font-medium')}>{r.name}</p>
                    <p className={cn('hud inline-flex items-center gap-2 text-ink-soft', first ? 'text-[clamp(22px,1.6vw,30px)]' : 'text-[clamp(18px,1.3vw,24px)]')}><PixelCoin size={first ? 20 : 16} className="meet-arcade-only" />{pointsText(r.points)}</p>
                    {r.passed && <PassedBadge />}
                  </div>
                </div>
              )
            })}
          </div>
          <div aria-hidden className="mx-auto h-px w-full max-w-[72rem] shrink-0 bg-border-strong" />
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
    <span aria-hidden className="meet-classic-only pointer-events-none absolute left-1/2 top-1/2">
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
        {!rank ? 'Counting…' : none ? 'No XP yet.' : <>You’re {ordinal(rank.rank)}<span className="text-ink-soft"> of {rank.of}</span><span className="sr-only"> · {pointsText(rank.points)}</span></>}
      </p>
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
