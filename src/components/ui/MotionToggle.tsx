'use client'

import { Sparkle } from '@phosphor-icons/react/dist/ssr'
import { cn } from '@/lib/utils/cn'
import { setReduceMotion, useReduceMotionSetting } from '@/lib/a11y/motionPreference'

/**
 * "Reduce motion", next to the theme toggle. Stops Kers' loops, live pings,
 * page and dialog travel for anyone who wants that without changing their OS
 * setting (WCAG 2.2.2 pause, 2.3.3 animation from interactions). Pressed
 * means motion is reduced; the sparkle is struck through.
 */
export function MotionToggle({ className }: { className?: string }) {
  const reduced = useReduceMotionSetting()

  return (
    <button
      type="button"
      onClick={() => setReduceMotion(!reduced)}
      aria-pressed={reduced}
      aria-label="Reduce motion"
      title={reduced ? 'Reduce motion: on' : 'Reduce motion: off'}
      className={cn(
        'press hit-area relative inline-flex items-center justify-center w-9 h-9 rounded-full border border-border text-ink-soft',
        'hover:text-ink hover:bg-kinu/60 transition-colors',
        'aria-pressed:bg-kinu aria-pressed:text-ink aria-pressed:border-control-border',
        className,
      )}
    >
      <span className="relative inline-flex" aria-hidden>
        <Sparkle className="w-4 h-4" />
        {reduced && <span className="absolute left-1/2 top-1/2 h-[1.5px] w-5 -translate-x-1/2 -translate-y-1/2 -rotate-45 rounded-full bg-current" />}
      </span>
    </button>
  )
}
