import { cn } from '@/lib/utils/cn'

/**
 * A key's name as a mini keycap, inside the button it presses ("Close [C]").
 * Decorative: the button itself carries `aria-keyshortcuts`.
 */
export function Keycap({ k, className }: { k: string; className?: string }) {
  return (
    <kbd
      aria-hidden
      className={cn(
        // A shortcut as a small key: an outline and a heavier bottom edge, in the label's own ink.
        'hud inline-flex h-[1.5em] min-w-[1.5em] items-center justify-center rounded-[4px] border border-b-2 border-current px-[0.3em] text-[0.8em] leading-none',
        className,
      )}
    >
      {k}
    </kbd>
  )
}
