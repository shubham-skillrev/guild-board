'use client'

import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils/cn'
import { BADGE_LABEL, ordinal, podiumText, pointsLine, pointsText, type MyScore, type RoomScores } from '@/lib/meet/scoring'

/**
 * Points on the shared screen and the phone (lib/meet/scoring.ts): names
 * and totals only, never what anyone answered. Off-stage and unnamed people
 * never appear on the big screen (the server leaves them out); each phone
 * gets its own rank. One accent per view: the leader's saffron.
 */

/** What a scoreboard slide draws: points on or off, and the room's rows (null: none yet). */
export interface StageScores {
  on: boolean
  scores: RoomScores | null
}

export function PassedBadge({ size = 'screen' }: { size?: 'screen' | 'phone' }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center rounded-full border border-matcha/40 bg-matcha/[0.1] font-mono text-matcha-text', size === 'screen' ? 'h-8 px-3 text-[15px]' : 'h-6 px-2 text-[12px]')}>
      {BADGE_LABEL.passed}
    </span>
  )
}

function Heading({ section, title, cue }: { section?: string; title: string; cue: string | null }) {
  return (
    <div className="animate-fade-up shrink-0">
      {section && <p className="eyebrow">{section}</p>}
      <h1 className="mt-3 text-[clamp(40px,3vw,58px)] font-semibold leading-[1.06] tracking-[-0.035em] text-ink text-balance">{title}</h1>
      {cue && <p className="mt-4 max-w-[52rem] text-[clamp(20px,1.3vw,24px)] leading-[1.4] text-ink-soft text-pretty">{cue}</p>}
    </div>
  )
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="mt-10 text-[clamp(20px,1.3vw,24px)] text-ink-muted">{children}</p>
}

/** The Standings slide: the top 5 so far, the leader in saffron. */
export function Standings({ data, title, cue, section }: { data: StageScores; title: string; cue: string | null; section?: string }) {
  const top = data.scores?.top ?? []
  return (
    <section aria-label="Standings" className="my-auto flex w-full flex-col py-4">
      <Heading section={section} title={title || 'Standings so far'} cue={cue} />
      {!data.on ? (
        <Quiet>Points are off for this meeting.</Quiet>
      ) : !top.length ? (
        <Quiet>No points yet.</Quiet>
      ) : (
        <>
          <ol className="mt-[clamp(20px,4vh,40px)] flex max-w-[64rem] flex-col gap-3">
            {top.map((r, i) => (
              <li
                key={`${r.rank}:${r.name}`}
                className={cn('gb-meme-in flex min-h-[clamp(56px,7.5vh,80px)] items-center gap-6 rounded-(--radius-card) border px-7', i === 0 ? 'border-saffron/50 bg-saffron-light' : 'border-border bg-paper')}
                style={{ animationDelay: `${(top.length - 1 - i) * 120}ms` }}
              >
                <span className={cn('num w-[3.2ch] shrink-0 text-[clamp(26px,1.8vw,34px)] font-semibold tracking-[-0.03em]', i === 0 ? 'text-saffron-text' : 'text-ink-muted')}>{ordinal(r.rank)}</span>
                <span className="min-w-0 truncate text-[clamp(24px,1.7vw,32px)] font-medium text-ink">{r.name}</span>
                {r.passed && <PassedBadge />}
                <span className="num ml-auto shrink-0 text-[clamp(26px,1.8vw,34px)] font-semibold tracking-[-0.03em] text-ink">
                  {r.points.toLocaleString('en-US')}
                  <span className="sr-only"> points</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-[17px] text-ink-muted">Your rank is on your phone.</p>
        </>
      )}
    </section>
  )
}

/** Per column (2nd, 1st, 3rd): block height and when it rises. Third rises first, the winner last. */
const STEPS = [
  { h: 'h-[min(26vh,240px)]', delay: 700 },
  { h: 'h-[min(36vh,330px)]', delay: 1400 },
  { h: 'h-[min(18vh,170px)]', delay: 100 },
] as const
/** When the reveal is over (the winner's name has landed). */
const REVEAL_MS = 2800

/**
 * The Podium slide: the top 3, 2-1-3. Blocks rise third, second, first; each
 * name lands on its block; a small burst over the winner. "Skip" (or reduced
 * motion, globals.css) shows it all at once. Announced as one line of text.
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
        <Heading section={section} title={title || 'The podium'} cue={cue} />
        {data.on && top.length > 0 && !skip && !done && (
          <Button variant="ghost" onClick={() => setSkip(true)} className="hit-area relative shrink-0 motion-reduce:hidden">
            Skip
          </Button>
        )}
      </div>
      {!data.on ? (
        <Quiet>Points are off for this meeting.</Quiet>
      ) : !top.length ? (
        <Quiet>No points yet.</Quiet>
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
                <div key={`${col}:${r.name}`} className="flex min-w-0 flex-col items-center">
                  <div className={cn('relative flex max-w-full flex-col items-center text-center', !skip && 'gb-meme-in')} style={{ animationDelay: `${delay + 600}ms` }}>
                    {first && !skip && <Burst delay={delay + 850} />}
                    <p className={cn('max-w-full truncate text-ink', first ? 'text-[clamp(30px,2.3vw,44px)] font-semibold tracking-[-0.02em]' : 'text-[clamp(22px,1.6vw,30px)] font-medium')}>{r.name}</p>
                    <p className={cn('num mt-1 text-ink-soft', first ? 'text-[clamp(22px,1.6vw,30px)]' : 'text-[clamp(18px,1.3vw,24px)]')}>{pointsText(r.points)}</p>
                    <div className="mt-2 h-8">{r.passed && <PassedBadge />}</div>
                  </div>
                  <div
                    className={cn(
                      'mt-3 flex w-full items-start justify-center rounded-t-[18px] pt-5',
                      step.h,
                      first ? 'bg-saffron-fill text-on-saffron' : 'border border-b-0 border-border-strong bg-kinu text-ink',
                      !skip && 'gb-rise',
                    )}
                    style={{ animationDelay: `${delay}ms` }}
                  >
                    <span className={cn('num font-semibold leading-none tracking-[-0.04em]', first ? 'text-[clamp(64px,5vw,96px)]' : 'text-[clamp(44px,3.4vw,64px)]')}>{ordinal(r.rank)}</span>
                  </div>
                </div>
              )
            })}
          </div>
          <div aria-hidden className="mx-auto h-1 w-full max-w-[72rem] shrink-0 rounded-full bg-border-strong" />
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
    <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2">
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

/** "+250": the points beside a phone's verdict once a scored activity closes. */
export function PointsTag({ points }: { points: number }) {
  return (
    <span className="num shrink-0 text-[24px] font-semibold leading-none tracking-[-0.03em] text-ink">
      +{points}
      <span className="sr-only"> points</span>
    </span>
  )
}

/** The phone's "+100 · took part" when there's no verdict to sit beside (a word cloud, the write stage). */
export function PointsLine({ last, className }: { last: NonNullable<MyScore['last']>; className?: string }) {
  return (
    <p role="status" className={cn('gb-swap-in flex h-12 items-center justify-between gap-3 rounded-[18px] border-2 border-border bg-paper/70 px-4', className)}>
      <span className="text-[16px] font-semibold text-ink">{cap(pointsLine(last).split(' · ')[1] ?? '')}</span>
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
        <p className="mt-2 text-[15px] text-ink-muted">Points are off for this meeting.</p>
      </div>
    )
  }
  const rank = score?.rank
  const none = !rank || rank.points === 0
  // The podium's names are the stage's reveal: a phone never spoils it.
  const top = final ? [] : data.scores?.top ?? []
  return (
    <div className="pt-6">
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">{label}</p>
      <p className="mt-2 text-[32px] font-semibold leading-tight tracking-[-0.03em] text-ink" role="status">
        {!rank ? 'Counting…' : none ? 'No points yet.' : <>You’re {ordinal(rank.rank)}<span className="text-ink-soft"> of {rank.of}</span></>}
      </p>
      {rank && !none && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[15px] text-ink-soft">
          <span className="num text-ink">{pointsText(rank.points)}</span>
          {rank.passed && <PassedBadge size="phone" />}
          {score?.name && <span>· {score.name}</span>}
        </p>
      )}
      {top.length > 0 && (
        <ol className="mt-6 divide-y divide-border border-y border-border" aria-label="On the screen">
          {top.map(r => {
            const you = !!score?.name && r.name === score.name
            return (
              <li key={`${r.rank}:${r.name}`} className={cn('flex h-11 items-center gap-3 text-[15px]', you && 'font-semibold')}>
                <span className="num w-[3.2ch] shrink-0 text-ink-muted">{ordinal(r.rank)}</span>
                <span className="min-w-0 flex-1 truncate text-ink">
                  {r.name}
                  {you && <span className="font-normal text-ink-muted"> · you</span>}
                </span>
                {r.passed && <PassedBadge size="phone" />}
                <span className="num shrink-0 text-ink">{r.points.toLocaleString('en-US')}</span>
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
      <p id={labelId} className="min-w-0 flex-1 text-[15px] text-ink">Keep me off the stage</p>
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
  if (!ready) return <p className="text-footnote text-ink-muted">Points: apply migration 052.</p>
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
        <p id={labelId} className="min-w-0 flex-1 text-footnote font-medium text-ink">Points in this meeting</p>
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
      <p className="text-[12px] text-ink-muted">Names and totals only. Answers stay anonymous.</p>
      {error && <p role="alert" className="mt-1 text-footnote text-vermillion-text">{error}</p>}
    </div>
  )
}
