'use client'

import { useMemo, useState } from 'react'
import { BOX, BlobFigure, MINT } from '@/components/kers/MiniKers'
import { cn } from '@/lib/utils/cn'
import { meterLine, roomSeats, wakeOrder } from '@/lib/meet/roomMeter'

/** A dozing blob: grey enough to read as asleep on parchment and on black. */
const SLEEPY = '#80808A'
const SEAT_PX = 30

/**
 * "The room wakes up" (lib/meet/roomMeter.ts): a row of sleepy blobs along
 * the bottom of the stage, one per person in the room, and each answer wakes
 * one up with a hop. The count is big beside them, with a line that nudges
 * the stragglers. Counts only: a blob is a seat in a drawing, never anyone,
 * and they wake in a shuffled order. Everyone in, and the whole row does a
 * wave.
 *
 * Decorative to screen readers except the count: the activity's own status
 * line says it's open, and a counter announcing every answer is noise.
 */
export function AnswerMeter({
  answered,
  total,
  seed,
  open,
  unit = 'answered',
  className,
}: {
  answered: number
  total: number
  /** The activity id: the wake order is fixed per activity. */
  seed: string
  open: boolean
  unit?: string
  className?: string
}) {
  const { seats, awake, per } = roomSeats(answered, total)
  const order = useMemo(() => wakeOrder(seats, seed), [seats, seed])
  // Rank of each seat in the wake order: seat i is awake when its rank < awake.
  const rank = useMemo(() => {
    const r = new Array<number>(seats)
    order.forEach((seat, k) => { r[seat] = k })
    return r
  }, [order, seats])
  // Seats awake on first render don't hop; only the ones that wake while we watch.
  const [awakeAtMount] = useState(awake)
  const full = open && total > 0 && answered >= total
  const room = Math.max(total, answered)

  return (
    <div className={cn('flex items-end gap-8', className)}>
      <div className="min-w-0 flex-1">
        <ul aria-hidden className={cn('flex flex-wrap items-end gap-x-1.5 gap-y-2', full && 'gb-full-house')}>
          {Array.from({ length: seats }, (_, i) => {
            const up = rank[i] < awake
            const fresh = up && rank[i] >= awakeAtMount
            return (
              <li
                key={`${i}-${up ? 'up' : 'z'}`}
                className={cn('gb-seat shrink-0', up ? (fresh ? 'gb-seat-wake' : '') : open && 'gb-seat-doze')}
                style={{ width: SEAT_PX, height: SEAT_PX, '--d': `${(i % 7) * 0.37}s`, '--w': `${i * 28}ms` } as React.CSSProperties}
              >
                <svg viewBox={BOX} className="h-full w-full overflow-visible">
                  <BlobFigure face={up ? 'happy' : 'sleepy'} tint={up ? MINT : SLEEPY} shadow={false} />
                </svg>
              </li>
            )
          })}
        </ul>
        <p className="mt-2.5 text-[17px] text-ink-soft">
          {open ? meterLine(answered, total) : `Closed · ${answered} ${unit}`}
          {per > 1 && <span className="text-ink-muted"> · one blob, {per} people</span>}
        </p>
      </div>
      <p className="num shrink-0 leading-none tracking-[-0.04em] text-ink">
        <span className="text-[clamp(44px,3.4vw,64px)] font-semibold">{answered}</span>
        <span className="text-[clamp(22px,1.6vw,30px)] text-ink-muted">/{room}</span>
        <span className="sr-only"> {unit}</span>
      </p>
    </div>
  )
}
