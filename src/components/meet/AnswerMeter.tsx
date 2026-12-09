'use client'

import { useMemo, useState } from 'react'
import { cn } from '@/lib/utils/cn'
import { roomSeats, wakeOrder } from '@/lib/meet/roomMeter'

/** At most this many ticks on the line; past it, one tick stands for several people. */
const MAX_TICKS = 30

/**
 * "The room wakes up", in one slim line at the foot of an open activity
 * (lib/meet/roomMeter.ts): an energy bar, a segment per person in
 * the room, lit as answers land (each one hops as it lights, in a shuffled
 * order), then the count as HUD text, "7 of 20 in". Everyone in, and the
 * segments do a wave. The bar's look is the meeting theme's (.meet-meter). Kers' quip, when he
 * has one (a milestone, the Boss Round's dare), rides at the end of the
 * same line for a moment.
 *
 * Counts only: a tick is a seat in a drawing, never anyone. Decorative to
 * screen readers except the count: the activity's status line says it's
 * open, and a counter announcing every answer would talk over the room.
 */
export function AnswerMeter({
  answered,
  total,
  seed,
  open,
  unit = 'answered',
  quip,
  ticks = true,
  className,
}: {
  answered: number
  total: number
  /** The activity id: the light order is fixed per activity. */
  seed: string
  open: boolean
  unit?: string
  /** Kers' line for now, if any. */
  quip?: string | null
  /** False: just Kers' line (the Boss Round, whose room is on the stage already). */
  ticks?: boolean
  className?: string
}) {
  const { seats, awake, per } = roomSeats(answered, total, MAX_TICKS)
  const order = useMemo(() => wakeOrder(seats, seed), [seats, seed])
  // Rank of each seat in the light order: seat i is lit when its rank < awake.
  const rank = useMemo(() => {
    const r = new Array<number>(seats)
    order.forEach((seat, k) => { r[seat] = k })
    return r
  }, [order, seats])
  // Ticks lit on first render don't hop; only the ones that light while we watch.
  const [awakeAtMount] = useState(awake)
  const full = open && total > 0 && answered >= total
  const room = Math.max(total, answered)

  return (
    <div className={cn('hud flex h-8 min-w-0 items-center gap-4 text-[15px] text-ink-soft', className)}>
      {ticks && (
        <>
          {seats > 0 && (
            <ul aria-hidden className={cn('meet-meter flex shrink-0 items-end gap-0.5', full && 'gb-full-house')}>
              {Array.from({ length: seats }, (_, i) => {
                const lit = rank[i] < awake
                const fresh = lit && rank[i] >= awakeAtMount
                return (
                  <li
                    key={`${i}-${lit ? 'on' : 'off'}`}
                    className={cn('meet-seat gb-seat block h-4 w-1.5 rounded-[2px]', lit ? cn('is-lit bg-(--meet-lit)', fresh && 'gb-seat-wake') : 'bg-fill-strong')}
                    style={{ '--w': `${i * 24}ms` } as React.CSSProperties}
                  />
                )
              })}
            </ul>
          )}
          <p className="shrink-0 tabular">
            {open ? (
              <>
                <span key={answered} className={cn('inline-block font-semibold text-ink', answered > 0 && 'animate-vote-pop')}>{answered}</span> of {room} in
              </>
            ) : (
              <>Closed · <span className="font-semibold text-ink">{answered}</span> {unit}</>
            )}
            {per > 1 && <span className="text-ink-muted"> · a tick is {per} people</span>}
            <span className="sr-only"> {unit}</span>
          </p>
        </>
      )}
      {quip && (
        <p key={quip} className="animate-fade-up min-w-0 truncate text-ink-muted">
          {ticks && <span aria-hidden>· </span>}
          <span className="font-sans text-[16px] text-ink-soft">Kers: {quip}</span>
        </p>
      )}
    </div>
  )
}
