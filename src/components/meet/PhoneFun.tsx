'use client'

import { useEffect, useMemo, useState } from 'react'
import { Kers } from '@/components/kers/Kers'
import { BOX, BlobFigure, MINT } from '@/components/kers/MiniKers'
import { OptionShape } from '@/components/meet/tiles'
import type { Countdown } from '@/components/meet/CountdownRing'
import { cn } from '@/lib/utils/cn'
import { PointsTag } from '@/components/meet/Scoreboard'
import { roomSeats, wakeOrder } from '@/lib/meet/roomMeter'
import { addAnswered, hurryLine, tallyKey, tallyLine, withOthersLine, type Verdict } from '@/lib/meet/phoneFun'

/**
 * The phone's fun (lib/meet/phoneFun.ts): a burst when you lock in, the room
 * waking up beside your answer, a private tally of how many you've answered
 * today, a nudge in the last ten seconds, and a verdict just for you when it
 * closes. The room still only ever sees counts.
 */

/** A tiny tap you can feel, where the phone supports it. Never under reduced motion. */
export function buzz(ms = 12) {
  try {
    if (document.documentElement.classList.contains('reduce-motion')) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    navigator.vibrate?.(ms)
  } catch {}
}

/**
 * How many activities this person has answered today, counting `id` once
 * `answered` turns true. Kept on this device only (localStorage).
 */
export function useAnswerTally(id: string, answered: boolean): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!answered) return
    const key = tallyKey(new Date())
    let count = 1
    try {
      const list = addAnswered(JSON.parse(localStorage.getItem(key) ?? '[]'), id)
      localStorage.setItem(key, JSON.stringify(list))
      count = list.length
    } catch {}
    const t = setTimeout(() => setN(count), 0)
    return () => clearTimeout(t)
  }, [id, answered])
  return n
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

const SEAT = 16
const SLEEPY = '#80808A'

/**
 * Under a locked-in answer: the room as a row of little blobs waking up,
 * "You + 13 others so far", and this person's own tally for the day.
 */
export function RoomPulse({ id, answered, total, className }: { id: string; answered: number; total: number; className?: string }) {
  const tally = useAnswerTally(id, true)
  const { seats, awake } = roomSeats(answered, total, 16)
  const order = useMemo(() => wakeOrder(seats, id), [seats, id])
  const up = useMemo(() => new Set(order.slice(0, awake)), [order, awake])
  return (
    <div className={cn('rounded-[16px] border border-border bg-paper/70 px-3.5 py-3', className)}>
      {seats > 0 && (
        <ul aria-hidden className="flex flex-wrap gap-1">
          {Array.from({ length: seats }, (_, i) => (
            <li key={`${i}-${up.has(i) ? 'u' : 'z'}`} className={cn('gb-seat shrink-0', up.has(i) && 'gb-seat-wake')} style={{ width: SEAT, height: SEAT }}>
              <svg viewBox={BOX} className="h-full w-full overflow-visible">
                <BlobFigure face={up.has(i) ? 'happy' : 'sleepy'} tint={up.has(i) ? MINT : SLEEPY} shadow={false} />
              </svg>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[14px] font-medium text-ink">{withOthersLine(Math.max(1, answered), total)}</p>
      {tally > 0 && <p className="mt-0.5 text-footnote text-ink-muted">{tallyLine(tally)}</p>}
    </div>
  )
}

/** The last ten seconds, before you've answered: a nudge in warm ink. Null otherwise. */
export function Hurry({ countdown, fallback }: { countdown: Countdown | null; fallback: React.ReactNode }) {
  const line = countdown ? hurryLine(countdown.left) : null
  if (!line) return <>{fallback}</>
  return <p className="text-[15px] font-semibold text-vermillion-text motion-safe:animate-pulse">{line}</p>
}

/**
 * What happened to your answer, once it's closed: Kers takes it the way you
 * would (a hop and confetti for right, drama for wrong).
 */
export function VerdictBanner({ verdict, points, className }: { verdict: Verdict; /** Points on: what this activity earned ("+250"). */ points?: number | null; className?: string }) {
  const right = verdict.tone === 'right'
  const wrong = verdict.tone === 'wrong'
  return (
    <div
      role="status"
      className={cn(
        'gb-swap-in relative flex items-center gap-3 overflow-visible rounded-[18px] border-2 px-3.5 py-3',
        right ? 'border-matcha/40 bg-matcha/[0.1] dark:bg-matcha/[0.16]' : wrong ? 'border-vermillion/35 bg-vermillion/[0.07] dark:bg-vermillion/[0.12]' : 'border-border bg-paper/70',
        className,
      )}
    >
      <Kers size={48} colour={right ? 'proud' : wrong ? 'dramatic' : 'meeting'} expression={right ? 'proud' : wrong ? 'dramatic' : 'bored'} motion={right ? 'hop' : 'idle'} special={right ? 'happy' : null} />
      <p className="min-w-0 flex-1 text-[16px] font-semibold leading-snug text-ink text-pretty">{verdict.line}</p>
      {typeof points === 'number' && <PointsTag points={points} />}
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
    <span aria-hidden className="pointer-events-none absolute left-9 top-1/2">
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
