'use client'

import { cn } from '@/lib/utils/cn'
import { sectionsOf, type Segment } from '@/lib/meeting'

/**
 * Where the meeting is: one thin segment per section, as long as its slides,
 * the current section in saffron, the ones done in muted ink; then "12 / 41"
 * in quiet mono, and a small pip after it while the slide still has pieces
 * to build (lib/meet/builds.ts). The presenter can click a segment to jump
 * to its first slide; each segment's section is its accessible name and
 * tooltip.
 */
export function AgendaProgress({
  agenda,
  index,
  left = 0,
  onPick,
  className,
}: {
  agenda: Segment[]
  index: number
  /** Pieces of this slide still to come (its build): a quiet pip says there's more. */
  left?: number
  /** Jump to a slide (the presenter only). */
  onPick?: (i: number) => void
  className?: string
}) {
  const sections = sectionsOf(agenda)
  return (
    <nav aria-label="Agenda" className={cn('flex items-center gap-4', className)}>
      <ol className="flex min-w-0 flex-1 items-center gap-1">
        {sections.map(sec => {
          const end = sec.start + sec.slides - 1
          const past = index > end
          const here = index >= sec.start && index <= end
          const Tag = onPick ? 'button' : 'span'
          return (
            <li key={sec.start} className="min-w-0" style={{ flexGrow: Math.max(1, sec.slides), flexBasis: 0 }}>
              <Tag
                {...(onPick ? { type: 'button' as const, onClick: () => onPick(sec.start) } : {})}
                aria-current={here ? 'step' : undefined}
                aria-label={`${sec.title}, slides ${sec.start + 1} to ${end + 1}`}
                title={sec.title}
                className={cn('group flex h-6 w-full items-center', onPick && 'hit-area relative cursor-pointer')}
              >
                <span
                  aria-hidden
                  className={cn(
                    'block h-1 w-full rounded-full transition-colors duration-300 ease-(--motion-out)',
                    here ? 'bg-saffron-fill' : past ? 'bg-ink-muted/70' : 'bg-fill-strong',
                    onPick && !here && 'group-hover:bg-ink-soft',
                  )}
                />
              </Tag>
            </li>
          )
        })}
      </ol>
      <p className="flex shrink-0 items-center font-mono text-[14px] tabular-nums text-ink-muted">
        <span className="sr-only">Slide </span>{index + 1} / {agenda.length}
        {/* Always in the row (no shift as it comes and goes); muted ink, never the accent. */}
        <span aria-hidden className={cn('ml-2 size-1.5 rounded-full bg-ink-muted transition-opacity duration-200', left > 0 ? 'opacity-100' : 'opacity-0')} />
        {left > 0 && <span className="sr-only">, more to come on this slide</span>}
      </p>
    </nav>
  )
}
