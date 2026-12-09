'use client'

import { useMemo } from 'react'
import { MeetKers } from '@/components/meet/PixelKers'
import { OptionShape } from '@/components/meet/tiles'
import type { Countdown } from '@/components/meet/CountdownRing'
import { cn } from '@/lib/utils/cn'
import { PointsTag } from '@/components/meet/Scoreboard'
import { CoinBurst } from '@/components/meet/Arcade'
import { hurryLine, withOthersLine, type Verdict } from '@/lib/meet/phoneFun'

/**
 * The phone's fun (lib/meet/phoneFun.ts): a burst when you lock in, one
 * line with the room beside you, a nudge in the last ten seconds, and a
 * verdict just for you when it closes. The room still only ever sees counts.
 */

/** A tiny tap you can feel, where the phone supports it. Never under reduced motion. */
export function buzz(ms = 12) {
  try {
    if (document.documentElement.classList.contains('reduce-motion')) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    navigator.vibrate?.(ms)
  } catch {}
}

/** The option's shape, bursting out of the tile you tapped. Decorative; gone under reduced motion. */
export function LockBurst({ i }: { i: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: 10 }, (_, k) => {
        const angle = (k / 10) * Math.PI * 2 + (k % 2) * 0.3
        const dist = 46 + (k % 3) * 18
        return { x: Math.round(Math.cos(angle) * dist), y: Math.round(Math.sin(angle) * dist * 0.8), r: (k * 67) % 360, s: 10 + (k % 3) * 3, d: (k % 4) * 25 }
      }),
    [],
  )
  return (
    <span aria-hidden className="pointer-events-none absolute left-9 top-1/2 z-10">
      {bits.map((b, k) => (
        <span
          key={k}
          className="gb-lock-bit absolute block"
          style={{ '--x': `${b.x}px`, '--y': `${b.y}px`, '--r': `${b.r}deg`, animationDelay: `${b.d}ms` } as React.CSSProperties}
        >
          <OptionShape i={i} size={b.s} />
        </span>
      ))}
    </span>
  )
}

/**
 * Once you've locked in: one line, and Kers hops. "Locked in." (or the
 * poll's cheekier take) and the room beside you, "You + 13 others so far."
 * Said once, politely.
 */
export function LockedIn({ text, answered, total, className }: { text: string; answered: number; total: number; className?: string }) {
  return (
    <div className={cn('flex min-h-12 items-center gap-3', className)} aria-live="polite">
      <MeetKers size={36} colour="meeting" expression="excited" motion="hop" special="happy" />
      <p className="min-w-0 text-[16px] font-medium leading-snug text-ink">
        {text} <span className="font-normal text-ink-muted">{withOthersLine(Math.max(1, answered), total)}</span>
      </p>
    </div>
  )
}

/** The last ten seconds, before you've answered: a nudge in warm ink. Null otherwise. */
export function Hurry({ countdown, fallback }: { countdown: Countdown | null; fallback: React.ReactNode }) {
  const line = countdown ? hurryLine(countdown.left) : null
  if (!line) return <>{fallback}</>
  return <p className="text-[16px] font-semibold text-vermillion-text">{line}</p>
}

/**
 * What happened to your answer, once it's closed: the phone's one verdict
 * (no separate score block under it). Kers takes it the way you would (a hop
 * and confetti for right, drama for wrong). A quiz (`graded`) in the arcade
 * look says it like a test run, "PASSED" or "FAILED", with the room's share
 * small under it (`sub`, "61% got it") and the coin and XP beside it (coins
 * burst on a right answer; still under reduced motion). A poll has no right
 * answer, so its line stays words in both looks.
 */
export function VerdictBanner({ verdict, points, graded = false, sub = null, className }: { verdict: Verdict; /** XP on: what this activity earned ("+250 XP"). */ points?: number | null; /** A quiz: right or wrong (a poll's "with the crowd" is neither). */ graded?: boolean; /** The arcade look's small second line: the room's share. */ sub?: string | null; className?: string }) {
  const right = verdict.tone === 'right'
  const wrong = verdict.tone === 'wrong'
  const word = graded && (right || wrong)
  return (
    <div
      role="status"
      className={cn(
        'meet-card meet-verdict gb-swap-in relative flex items-center gap-3 overflow-visible rounded-[16px] border-2 px-4 py-3',
        right ? 'border-matcha/40 bg-matcha/[0.1] dark:bg-matcha/[0.16]' : wrong ? 'border-vermillion/35 bg-vermillion/[0.07] dark:bg-vermillion/[0.12]' : 'border-border bg-paper/70',
        className,
      )}
    >
      <MeetKers size={44} colour={right ? 'proud' : wrong ? 'dramatic' : 'meeting'} expression={right ? 'proud' : wrong ? 'dramatic' : 'bored'} motion={right ? 'hop' : 'idle'} special={right ? 'happy' : null} />
      <div className="min-w-0 flex-1">
        <p className={cn('text-[16px] font-semibold leading-snug text-ink text-pretty', word && 'meet-classic-only')}>{verdict.line}</p>
        {word && (
          <>
            <p className={cn('meet-arcade-only hud text-[32px] leading-none', right ? 'text-matcha-text' : 'text-vermillion-text')}>{right ? 'PASSED' : 'FAILED'}</p>
            {sub && <p className="meet-arcade-only mt-1 text-[14px] leading-snug text-ink-soft">{sub}</p>}
          </>
        )}
      </div>
      {typeof points === 'number' && (
        <span className="relative shrink-0">
          <PointsTag points={points} pop={right} />
          {right && <CoinBurst className="left-1/2 top-1/2" spread={90} count={9} size={16} />}
        </span>
      )}
      {right && <PhoneConfetti />}
    </div>
  )
}

function PhoneConfetti() {
  const bits = Array.from({ length: 14 }, (_, i) => {
    const angle = -Math.PI / 2 + ((i / 13) - 0.5) * Math.PI * 1.4
    const dist = 60 + (i % 4) * 20
    return { x: Math.round(Math.cos(angle) * dist), y: Math.round(Math.sin(angle) * dist), r: (i * 53) % 360, tone: i % 3, delay: (i % 5) * 30 }
  })
  return (
    <span aria-hidden className="meet-classic-only pointer-events-none absolute left-9 top-1/2">
      {bits.map((b, i) => (
        <span
          key={i}
          className={cn('gb-confetti absolute block h-2.5 w-1.5 rounded-[2px]', b.tone === 0 ? 'bg-[#3FCB98]' : b.tone === 1 ? 'bg-ink/70' : 'bg-[#D9A21B]')}
          style={{ '--x': `${b.x}px`, '--y': `${b.y}px`, '--r': `${b.r}deg`, animationDelay: `${b.delay}ms` } as React.CSSProperties}
        />
      ))}
    </span>
  )
}
